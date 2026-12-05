package com.moondrive.launcher.system

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothA2dp
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothClass
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothHeadset
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import androidx.core.content.ContextCompat
import com.moondrive.launcher.bridge.BridgeResult
import com.moondrive.launcher.bridge.NativeEventDispatcher
import com.moondrive.launcher.bridge.SystemEventLog
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.ConcurrentHashMap

/**
 * Контроллер реального состояния Bluetooth-устройств и профилей A2DP / HFP (Headset) / BLE.
 * Поддерживает подключение/отключение через BluetoothProfile proxy и асинхронное
 * подтверждение результата через BroadcastReceiver (moondrive:operation + moondrive:hardware).
 */
class BluetoothProfileController(
    context: Context,
    private val permissionManager: PermissionManager,
    private val eventDispatcher: NativeEventDispatcher,
    private val systemEventLog: SystemEventLog,
    private val activeObdAddressProvider: () -> String?,
    private val onStateChanged: () -> Unit,
) {
    private val appContext = context.applicationContext
    private val mainHandler = Handler(Looper.getMainLooper())

    private val bluetoothManager: BluetoothManager?
        get() = appContext.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager

    private val adapter: BluetoothAdapter?
        get() = bluetoothManager?.adapter

    @Volatile
    private var a2dpProxy: BluetoothA2dp? = null

    @Volatile
    private var headsetProxy: BluetoothHeadset? = null

    @Volatile
    private var receiversRegistered = false

    private val aclConnectedAddresses = ConcurrentHashMap.newKeySet<String>()

    private data class PendingProfileOp(
        val requestId: String,
        val targetConnect: Boolean,
        val deviceAddress: String,
        val deviceName: String,
        val timeoutRunnable: Runnable,
    )

    private val pendingOps = ConcurrentHashMap<String, PendingProfileOp>()

    private val profileListener = object : BluetoothProfile.ServiceListener {
        override fun onServiceConnected(profile: Int, proxy: BluetoothProfile) {
            when (profile) {
                BluetoothProfile.A2DP -> a2dpProxy = proxy as? BluetoothA2dp
                BluetoothProfile.HEADSET -> headsetProxy = proxy as? BluetoothHeadset
            }
            onStateChanged()
        }

        override fun onServiceDisconnected(profile: Int) {
            when (profile) {
                BluetoothProfile.A2DP -> a2dpProxy = null
                BluetoothProfile.HEADSET -> headsetProxy = null
            }
            onStateChanged()
        }
    }

    private val btBroadcastReceiver = object : BroadcastReceiver() {
        override fun onReceive(ctx: Context?, intent: Intent?) {
            if (intent == null) return
            val action = intent.action ?: return
            @Suppress("DEPRECATION")
            val device: BluetoothDevice? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE, BluetoothDevice::class.java)
            } else {
                intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE)
            }
            val address = device?.address?.uppercase()

            when (action) {
                BluetoothA2dp.ACTION_CONNECTION_STATE_CHANGED,
                BluetoothHeadset.ACTION_CONNECTION_STATE_CHANGED -> {
                    val state = intent.getIntExtra(
                        BluetoothProfile.EXTRA_STATE,
                        BluetoothProfile.STATE_DISCONNECTED,
                    )
                    if (address != null) {
                        if (state == BluetoothProfile.STATE_CONNECTED) {
                            aclConnectedAddresses.add(address)
                            completePendingOperation(address, connectedNow = true)
                        } else if (state == BluetoothProfile.STATE_DISCONNECTED) {
                            // Remove ACL cache only if neither profile remains connected
                            if (!isAddressProfileConnected(address)) {
                                aclConnectedAddresses.remove(address)
                            }
                            completePendingOperation(address, connectedNow = false)
                        }
                    }
                    onStateChanged()
                }
                BluetoothDevice.ACTION_ACL_CONNECTED -> {
                    if (address != null) {
                        aclConnectedAddresses.add(address)
                    }
                    onStateChanged()
                }
                BluetoothDevice.ACTION_ACL_DISCONNECTED -> {
                    if (address != null) {
                        aclConnectedAddresses.remove(address)
                        completePendingOperation(address, connectedNow = false)
                    }
                    onStateChanged()
                }
                BluetoothDevice.ACTION_BOND_STATE_CHANGED -> {
                    onStateChanged()
                }
            }
        }
    }

    fun start() {
        val btAdapter = adapter ?: return
        if (!receiversRegistered) {
            val filter = IntentFilter().apply {
                addAction(BluetoothA2dp.ACTION_CONNECTION_STATE_CHANGED)
                addAction(BluetoothHeadset.ACTION_CONNECTION_STATE_CHANGED)
                addAction(BluetoothDevice.ACTION_ACL_CONNECTED)
                addAction(BluetoothDevice.ACTION_ACL_DISCONNECTED)
                addAction(BluetoothDevice.ACTION_BOND_STATE_CHANGED)
            }
            ContextCompat.registerReceiver(
                appContext,
                btBroadcastReceiver,
                filter,
                ContextCompat.RECEIVER_EXPORTED,
            )
            receiversRegistered = true
        }
        try {
            btAdapter.getProfileProxy(appContext, profileListener, BluetoothProfile.A2DP)
            btAdapter.getProfileProxy(appContext, profileListener, BluetoothProfile.HEADSET)
        } catch (_: SecurityException) {
            // Permission may not be granted yet
        }
    }

    fun release() {
        pendingOps.values.forEach { mainHandler.removeCallbacks(it.timeoutRunnable) }
        pendingOps.clear()

        if (receiversRegistered) {
            try {
                appContext.unregisterReceiver(btBroadcastReceiver)
            } catch (_: IllegalArgumentException) {
                // Already unregistered
            }
            receiversRegistered = false
        }

        val btAdapter = adapter
        a2dpProxy?.let { proxy ->
            try {
                btAdapter?.closeProfileProxy(BluetoothProfile.A2DP, proxy)
            } catch (_: Exception) {
            }
            a2dpProxy = null
        }
        headsetProxy?.let { proxy ->
            try {
                btAdapter?.closeProfileProxy(BluetoothProfile.HEADSET, proxy)
            } catch (_: Exception) {
            }
            headsetProxy = null
        }
    }

    @SuppressLint("MissingPermission")
    fun getBluetoothDevicesArray(): JSONArray {
        val array = JSONArray()
        if (!hasConnectPermission()) return array
        val btAdapter = adapter ?: return array

        val a2dpConnected = safeConnectedAddresses(a2dpProxy)
        val hfpConnected = safeConnectedAddresses(headsetProxy)
        val gattConnected = safeGattConnectedAddresses()
        val activeObdAddr = activeObdAddressProvider()?.uppercase()

        val bonded = try {
            btAdapter.bondedDevices ?: emptySet()
        } catch (_: SecurityException) {
            emptySet()
        }

        for (device in bonded) {
            val rawAddress = device.address ?: continue
            val address = rawAddress.uppercase()
            val name = try {
                device.name ?: address
            } catch (_: SecurityException) {
                address
            }

            val profileTags = mutableListOf<String>()
            if (a2dpConnected.contains(address)) profileTags.add("A2DP")
            if (hfpConnected.contains(address)) profileTags.add("HFP")
            if (gattConnected.contains(address)) profileTags.add("BLE")
            if (activeObdAddr == address) profileTags.add("OBD-II")

            val isConnected = profileTags.isNotEmpty() || aclConnectedAddresses.contains(address)
            val type = classifyDeviceType(name, device)

            array.put(
                JSONObject().apply {
                    put("id", rawAddress)
                    put("address", rawAddress)
                    put("name", name)
                    put("type", type)
                    put("paired", true)
                    put("connected", isConnected)
                    put("origin", "android")
                    put(
                        "profiles",
                        if (profileTags.isNotEmpty()) {
                            profileTags.joinToString(" · ")
                        } else {
                            defaultProfileLabel(type)
                        },
                    )
                },
            )
        }
        return array
    }

    fun connectDevice(addressOrId: String?, requestId: String? = null): JSONObject {
        return changeDeviceConnection(addressOrId, connect = true, requestId = requestId)
    }

    fun disconnectDevice(addressOrId: String?, requestId: String? = null): JSONObject {
        return changeDeviceConnection(addressOrId, connect = false, requestId = requestId)
    }

    @SuppressLint("MissingPermission")
    private fun changeDeviceConnection(
        addressOrId: String?,
        connect: Boolean,
        requestId: String?,
    ): JSONObject {
        val opName = if (connect) "connectBluetoothDevice" else "disconnectBluetoothDevice"
        if (!hasConnectPermission()) {
            val res = BridgeResult.rejected(
                operation = opName,
                reason = "Нет разрешения BLUETOOTH_CONNECT для управления подключениями",
                code = "BLUETOOTH_PERMISSION_DENIED",
                requestId = requestId,
            )
            systemEventLog.recordFromResult("hardware", res)
            return res
        }

        val btAdapter = adapter
        if (btAdapter == null || !btAdapter.isEnabled) {
            val res = BridgeResult.unavailable(
                operation = opName,
                reason = "Bluetooth-адаптер выключен или недоступен",
                code = "BLUETOOTH_DISABLED",
                requestId = requestId,
            )
            systemEventLog.recordFromResult("hardware", res)
            return res
        }

        val targetKey = addressOrId?.trim().orEmpty()
        if (targetKey.isEmpty()) {
            return BridgeResult.rejected(
                operation = opName,
                reason = "Не указан MAC-адрес Bluetooth-устройства",
                code = "INVALID_BT_ADDRESS",
                requestId = requestId,
            )
        }

        val targetDevice = findDevice(btAdapter, targetKey)
        if (targetDevice == null) {
            val res = BridgeResult.unavailable(
                operation = opName,
                reason = "Устройство $targetKey не найдено среди спаренных в Android",
                code = "BT_DEVICE_NOT_BONDED",
                requestId = requestId,
            )
            systemEventLog.recordFromResult("hardware", res)
            return res
        }

        val address = targetDevice.address.uppercase()
        val devName = try {
            targetDevice.name ?: address
        } catch (_: SecurityException) {
            address
        }

        // Check if already in requested state
        val alreadyConnected = isAddressProfileConnected(address)
        if (connect && alreadyConnected) {
            return BridgeResult.success(
                operation = opName,
                message = "$devName уже подключено по Bluetooth",
                code = "ALREADY_CONNECTED",
                extra = mapOf("address" to targetDevice.address, "name" to devName, "connected" to true),
                requestId = requestId,
            )
        }
        if (!connect && !alreadyConnected && !aclConnectedAddresses.contains(address)) {
            return BridgeResult.success(
                operation = opName,
                message = "$devName уже отключено",
                code = "ALREADY_DISCONNECTED",
                extra = mapOf("address" to targetDevice.address, "name" to devName, "connected" to false),
                requestId = requestId,
            )
        }

        if (a2dpProxy == null && headsetProxy == null) {
            start()
            val res = BridgeResult.unavailable(
                operation = opName,
                reason = "Системные профили A2DP/HFP ещё инициализируются — повторите через секунду",
                code = "BT_PROXY_NOT_READY",
                requestId = requestId,
            )
            systemEventLog.recordFromResult("hardware", res)
            return res
        }

        val devType = classifyDeviceType(devName, targetDevice)
        val proxiesToTry: List<Pair<String, BluetoothProfile?>> = when (devType) {
            "phone" -> listOf("HFP" to headsetProxy, "A2DP" to a2dpProxy)
            else -> listOf("A2DP" to a2dpProxy, "HFP" to headsetProxy)
        }

        var invokedCount = 0
        var restrictedFailureReason: String? = null
        val methodName = if (connect) "connect" else "disconnect"

        for ((profileName, proxy) in proxiesToTry) {
            if (proxy == null) continue
            try {
                val method = proxy.javaClass.getMethod(methodName, BluetoothDevice::class.java)
                val ok = method.invoke(proxy, targetDevice) as? Boolean ?: false
                if (ok) {
                    invokedCount++
                    systemEventLog.record(
                        level = SystemEventLog.LEVEL_INFO,
                        category = "bluetooth",
                        code = if (connect) "BT_PROFILE_CONNECTING" else "BT_PROFILE_DISCONNECTING",
                        operation = "$opName:$profileName",
                        status = BridgeResult.STATUS_SUCCESS,
                        message = "${if (connect) "Подключение" else "Отключение"} профиля $profileName для $devName запущено",
                    )
                }
            } catch (ex: SecurityException) {
                restrictedFailureReason = ex.message
                    ?: "Система требует привилегий для прямого $methodName $profileName"
            } catch (ex: NoSuchMethodException) {
                restrictedFailureReason = "Прошивка скрыла $profileName.$methodName()"
            } catch (ex: Exception) {
                restrictedFailureReason = ex.cause?.message ?: ex.message
            }
        }

        if (invokedCount == 0) {
            val res = if (restrictedFailureReason != null) {
                BridgeResult.unavailable(
                    operation = opName,
                    reason = "Android ограничивает программное ${if (connect) "подключение" else "отключение"} $devName ($restrictedFailureReason). Используйте настройки BT.",
                    code = "BT_PROFILE_RESTRICTED",
                    extra = mapOf("address" to targetDevice.address, "name" to devName),
                    requestId = requestId,
                )
            } else {
                BridgeResult.rejected(
                    operation = opName,
                    reason = "Стек Android Bluetooth отклонил ${if (connect) "подключение" else "отключение"} $devName",
                    code = "BT_PROFILE_REJECTED",
                    extra = mapOf("address" to targetDevice.address, "name" to devName),
                    requestId = requestId,
                )
            }
            systemEventLog.recordFromResult("bluetooth", res)
            return res
        }

        if (!requestId.isNullOrBlank()) {
            schedulePendingOperation(
                requestId = requestId,
                opName = opName,
                connect = connect,
                address = address,
                rawAddress = targetDevice.address,
                devName = devName,
            )
            return BridgeResult.pending(
                operation = opName,
                requestId = requestId,
                message = "Выполняется ${if (connect) "подключение" else "отключение"} $devName...",
                extra = mapOf("address" to targetDevice.address, "name" to devName),
            )
        }

        return BridgeResult.success(
            operation = opName,
            message = "Команда ${if (connect) "подключения" else "отключения"} $devName отправлена в Bluetooth A2DP/HFP",
            extra = mapOf("address" to targetDevice.address, "name" to devName, "requested" to true),
        )
    }

    private fun schedulePendingOperation(
        requestId: String,
        opName: String,
        connect: Boolean,
        address: String,
        rawAddress: String,
        devName: String,
    ) {
        pendingOps.remove(address)?.let { mainHandler.removeCallbacks(it.timeoutRunnable) }
        val timeoutRunnable = Runnable {
            val pending = pendingOps.remove(address) ?: return@Runnable
            val connectedNow = isAddressProfileConnected(address) || aclConnectedAddresses.contains(address)
            val succeeded = if (pending.targetConnect) connectedNow else !connectedNow
            val result = if (succeeded) {
                BridgeResult.success(
                    operation = opName,
                    message = if (pending.targetConnect) {
                        "$devName подключено по Bluetooth"
                    } else {
                        "$devName отключено от Bluetooth"
                    },
                    extra = mapOf("address" to rawAddress, "name" to devName, "connected" to connectedNow),
                    requestId = requestId,
                )
            } else {
                BridgeResult.rejected(
                    operation = opName,
                    reason = if (pending.targetConnect) {
                        "Устройство $devName не ответило на подключение A2DP/HFP"
                    } else {
                        "Не удалось подтвердить отключение $devName"
                    },
                    code = "BT_PROFILE_TIMEOUT",
                    extra = mapOf("address" to rawAddress, "name" to devName, "connected" to connectedNow),
                    requestId = requestId,
                )
            }
            systemEventLog.recordFromResult("bluetooth", result)
            eventDispatcher.dispatchOperationResult(result)
            onStateChanged()
        }
        pendingOps[address] = PendingProfileOp(
            requestId = requestId,
            targetConnect = connect,
            deviceAddress = rawAddress,
            deviceName = devName,
            timeoutRunnable = timeoutRunnable,
        )
        mainHandler.postDelayed(timeoutRunnable, PROFILE_OP_TIMEOUT_MS)
    }

    private fun completePendingOperation(address: String, connectedNow: Boolean) {
        val pending = pendingOps[address] ?: return
        if (pending.targetConnect != connectedNow) return
        pendingOps.remove(address)
        mainHandler.removeCallbacks(pending.timeoutRunnable)
        val opName = if (pending.targetConnect) "connectBluetoothDevice" else "disconnectBluetoothDevice"
        val result = BridgeResult.success(
            operation = opName,
            message = if (connectedNow) {
                "${pending.deviceName} подключено по Bluetooth"
            } else {
                "${pending.deviceName} отключено от Bluetooth"
            },
            extra = mapOf(
                "address" to pending.deviceAddress,
                "name" to pending.deviceName,
                "connected" to connectedNow,
            ),
            requestId = pending.requestId,
        )
        systemEventLog.recordFromResult("bluetooth", result)
        eventDispatcher.dispatchOperationResult(result)
    }

    @SuppressLint("MissingPermission")
    private fun findDevice(adapter: BluetoothAdapter, addressOrId: String): BluetoothDevice? {
        if (!hasConnectPermission()) return null
        val bonded = try {
            adapter.bondedDevices ?: emptySet()
        } catch (_: SecurityException) {
            emptySet()
        }
        val byBond = bonded.firstOrNull {
            it.address.equals(addressOrId, ignoreCase = true)
        }
        if (byBond != null) return byBond
        return if (BluetoothAdapter.checkBluetoothAddress(addressOrId.uppercase())) {
            try {
                adapter.getRemoteDevice(addressOrId.uppercase())
            } catch (_: Exception) {
                null
            }
        } else {
            null
        }
    }

    @SuppressLint("MissingPermission")
    private fun safeConnectedAddresses(proxy: BluetoothProfile?): Set<String> {
        if (proxy == null || !hasConnectPermission()) return emptySet()
        return try {
            proxy.connectedDevices.mapNotNull { it.address?.uppercase() }.toSet()
        } catch (_: SecurityException) {
            emptySet()
        } catch (_: Exception) {
            emptySet()
        }
    }

    @SuppressLint("MissingPermission")
    private fun safeGattConnectedAddresses(): Set<String> {
        if (!hasConnectPermission()) return emptySet()
        val bm = bluetoothManager ?: return emptySet()
        return try {
            bm.getConnectedDevices(BluetoothProfile.GATT)
                .mapNotNull { it.address?.uppercase() }
                .toSet()
        } catch (_: SecurityException) {
            emptySet()
        } catch (_: Exception) {
            emptySet()
        }
    }

    private fun isAddressProfileConnected(address: String): Boolean {
        val upper = address.uppercase()
        return safeConnectedAddresses(a2dpProxy).contains(upper) ||
            safeConnectedAddresses(headsetProxy).contains(upper) ||
            safeGattConnectedAddresses().contains(upper) ||
            activeObdAddressProvider()?.uppercase() == upper
    }

    @SuppressLint("MissingPermission")
    private fun classifyDeviceType(name: String, device: BluetoothDevice): String {
        val lower = name.lowercase()
        if (lower.contains("obd") || lower.contains("elm") || lower.contains("vgate") ||
            lower.contains("carista") || lower.contains("konnwei") || lower.contains("vlink") ||
            lower.contains("ios-vlink")
        ) {
            return "obd"
        }
        val majorClass = try {
            device.bluetoothClass?.majorDeviceClass
        } catch (_: SecurityException) {
            null
        }
        return when (majorClass) {
            BluetoothClass.Device.Major.PHONE -> "phone"
            BluetoothClass.Device.Major.AUDIO_VIDEO -> "audio"
            else -> "audio"
        }
    }

    private fun defaultProfileLabel(type: String): String = when (type) {
        "obd" -> "SPP / BLE OBD-II"
        "phone" -> "HFP · PBAP"
        else -> "A2DP · AVRCP"
    }

    private fun hasConnectPermission(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            ContextCompat.checkSelfPermission(
                appContext,
                Manifest.permission.BLUETOOTH_CONNECT,
            ) == PackageManager.PERMISSION_GRANTED
        } else {
            permissionManager.isGranted(PermissionManager.KEY_BLUETOOTH)
        }
    }

    companion object {
        private const val PROFILE_OP_TIMEOUT_MS = 12_000L
    }
}
