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
import android.os.SystemClock
import androidx.core.content.ContextCompat
import com.moondrive.launcher.bridge.BridgeResult
import com.moondrive.launcher.bridge.NativeEventDispatcher
import com.moondrive.launcher.bridge.SystemEventLog
import org.json.JSONArray
import org.json.JSONObject
import java.util.Collections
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

    @Volatile
    private var isDiscovering = false

    private val aclConnectedAddresses = Collections.newSetFromMap(ConcurrentHashMap<String, Boolean>())
    private val discoveredDevices = ConcurrentHashMap<String, DiscoveredBtDevice>()

    private data class DiscoveredBtDevice(
        val address: String,
        val name: String,
        val rssi: Int,
        val type: String,
        val bondState: Int,
    )

    private data class PendingProfileOp(
        val requestId: String,
        val targetConnect: Boolean,
        val deviceAddress: String,
        val deviceName: String,
        val timeoutRunnable: Runnable,
    )

    private val pendingOps = ConcurrentHashMap<String, PendingProfileOp>()
    private val requestedProfiles = ConcurrentHashMap<Int, Long>()
    @Volatile private var released = false
    private val proxyRetry = Runnable { if (!released) requestMissingProfiles() }

    @SuppressLint("MissingPermission")
    private fun closeProxy(profile: Int, proxy: BluetoothProfile) {
        runCatching { adapter?.closeProfileProxy(profile, proxy) }
    }

    @SuppressLint("MissingPermission")
    private fun requestMissingProfiles() {
        if (released || !hasConnectPermission()) return
        val btAdapter = adapter ?: return
        if (!runCatching { btAdapter.isEnabled }.getOrDefault(false)) return
        val now = SystemClock.elapsedRealtime()
        for (profile in listOf(BluetoothProfile.A2DP, BluetoothProfile.HEADSET)) {
            if ((profile == BluetoothProfile.A2DP && a2dpProxy != null) ||
                (profile == BluetoothProfile.HEADSET && headsetProxy != null)) continue
            val requestAt = requestedProfiles[profile]
            if (requestAt != null && now - requestAt < 15_000L) continue
            requestedProfiles[profile] = now
            val accepted = runCatching { btAdapter.getProfileProxy(appContext, profileListener, profile) }.getOrDefault(false)
            if (!accepted) requestedProfiles.remove(profile)
        }
    }

    private val profileListener = object : BluetoothProfile.ServiceListener {
        override fun onServiceConnected(profile: Int, proxy: BluetoothProfile) {
            requestedProfiles.remove(profile)
            if (released || !receiversRegistered) { closeProxy(profile, proxy); return }
            when (profile) {
                BluetoothProfile.A2DP -> {
                    a2dpProxy?.takeIf { it !== proxy }?.let { closeProxy(profile, it) }
                    a2dpProxy = proxy as? BluetoothA2dp
                }
                BluetoothProfile.HEADSET -> {
                    headsetProxy?.takeIf { it !== proxy }?.let { closeProxy(profile, it) }
                    headsetProxy = proxy as? BluetoothHeadset
                }
            }
            onStateChanged()
        }

        override fun onServiceDisconnected(profile: Int) {
            requestedProfiles.remove(profile)
            if (released) return
            when (profile) {
                BluetoothProfile.A2DP -> a2dpProxy = null
                BluetoothProfile.HEADSET -> headsetProxy = null
            }
            mainHandler.removeCallbacks(proxyRetry)
            mainHandler.postDelayed(proxyRetry, 2_000L)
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
                BluetoothDevice.ACTION_FOUND -> {
                    if (device != null && address != null) {
                        @SuppressLint("MissingPermission")
                        val bondState = try {
                            device.bondState
                        } catch (_: SecurityException) {
                            BluetoothDevice.BOND_NONE
                        }
                        if (bondState != BluetoothDevice.BOND_BONDED) {
                            @SuppressLint("MissingPermission")
                            val rawName = try {
                                device.name
                            } catch (_: SecurityException) {
                                null
                            }
                            val name = rawName?.trim()?.takeIf { it.isNotEmpty() } ?: address
                            val rssi = intent.getShortExtra(BluetoothDevice.EXTRA_RSSI, Short.MIN_VALUE).toInt()
                            discoveredDevices[address] = DiscoveredBtDevice(
                                address = device.address,
                                name = name,
                                rssi = rssi,
                                type = classifyDeviceType(name, device),
                                bondState = bondState,
                            )
                            dispatchScanState()
                        }
                    }
                }
                BluetoothAdapter.ACTION_DISCOVERY_STARTED -> {
                    isDiscovering = true
                    dispatchScanState()
                }
                BluetoothAdapter.ACTION_DISCOVERY_FINISHED -> {
                    isDiscovering = false
                    dispatchScanState()
                }
                BluetoothDevice.ACTION_BOND_STATE_CHANGED -> {
                    val bondState = intent.getIntExtra(BluetoothDevice.EXTRA_BOND_STATE, BluetoothDevice.BOND_NONE)
                    if (address != null) {
                        if (bondState == BluetoothDevice.BOND_BONDED) {
                            discoveredDevices.remove(address)
                            systemEventLog.record(
                                level = SystemEventLog.LEVEL_INFO,
                                category = "bluetooth",
                                code = "BT_BONDED",
                                operation = "pairBluetoothDevice",
                                status = BridgeResult.STATUS_SUCCESS,
                                message = "Сопряжение Bluetooth завершено ($address)",
                            )
                        } else if (bondState == BluetoothDevice.BOND_NONE) {
                            discoveredDevices[address]?.let { existing ->
                                discoveredDevices[address] = existing.copy(bondState = BluetoothDevice.BOND_NONE)
                            }
                        } else if (bondState == BluetoothDevice.BOND_BONDING) {
                            discoveredDevices[address]?.let { existing ->
                                discoveredDevices[address] = existing.copy(bondState = BluetoothDevice.BOND_BONDING)
                            }
                        }
                    }
                    dispatchScanState()
                    onStateChanged()
                }
                BluetoothAdapter.ACTION_STATE_CHANGED -> {
                    val adapterState = intent.getIntExtra(BluetoothAdapter.EXTRA_STATE, BluetoothAdapter.ERROR)
                    if (adapterState == BluetoothAdapter.STATE_OFF || adapterState == BluetoothAdapter.STATE_TURNING_OFF) {
                        isDiscovering = false
                        discoveredDevices.clear()
                        aclConnectedAddresses.clear()
                        requestedProfiles.clear()
                        a2dpProxy?.let { closeProxy(BluetoothProfile.A2DP, it) }; a2dpProxy = null
                        headsetProxy?.let { closeProxy(BluetoothProfile.HEADSET, it) }; headsetProxy = null
                    } else if (adapterState == BluetoothAdapter.STATE_ON) {
                        requestMissingProfiles()
                    }
                    dispatchScanState()
                    onStateChanged()
                }
            }
        }
    }

    fun start() {
        if (adapter == null) return
        if (!receiversRegistered) {
            val filter = IntentFilter().apply {
                addAction(BluetoothA2dp.ACTION_CONNECTION_STATE_CHANGED)
                addAction(BluetoothHeadset.ACTION_CONNECTION_STATE_CHANGED)
                addAction(BluetoothDevice.ACTION_ACL_CONNECTED)
                addAction(BluetoothDevice.ACTION_ACL_DISCONNECTED)
                addAction(BluetoothDevice.ACTION_FOUND)
                addAction(BluetoothDevice.ACTION_BOND_STATE_CHANGED)
                addAction(BluetoothAdapter.ACTION_DISCOVERY_STARTED)
                addAction(BluetoothAdapter.ACTION_DISCOVERY_FINISHED)
                addAction(BluetoothAdapter.ACTION_STATE_CHANGED)
            }
            ContextCompat.registerReceiver(
                appContext,
                btBroadcastReceiver,
                filter,
                ContextCompat.RECEIVER_EXPORTED,
            )
            receiversRegistered = true
        }
        requestMissingProfiles()
    }

    @SuppressLint("MissingPermission")
    fun release() {
        released = true
        mainHandler.removeCallbacks(proxyRetry)
        requestedProfiles.clear()
        pendingOps.values.forEach { mainHandler.removeCallbacks(it.timeoutRunnable) }
        pendingOps.clear()

        if (isDiscovering && hasScanPermission()) {
            try {
                adapter?.cancelDiscovery()
            } catch (_: Exception) {
            }
        }
        isDiscovering = false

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

    fun getProfilesStatusJson(): JSONObject = JSONObject().apply {
        put("a2dpProxyReady", a2dpProxy != null)
        put("headsetProxyReady", headsetProxy != null)
        put("discovering", isDiscovering)
        put("connectPermissionGranted", hasConnectPermission())
        put("scanPermissionGranted", hasScanPermission())
    }

    fun connectDevice(addressOrId: String?, requestId: String? = null): JSONObject {
        return changeDeviceConnection(addressOrId, connect = true, requestId = requestId)
    }

    fun disconnectDevice(addressOrId: String?, requestId: String? = null): JSONObject {
        return changeDeviceConnection(addressOrId, connect = false, requestId = requestId)
    }

    fun getScanStateJson(): JSONObject {
        val btAdapter = adapter
        val arr = JSONArray()
        val sorted = discoveredDevices.values.sortedByDescending {
            if (it.rssi == Short.MIN_VALUE.toInt()) -120 else it.rssi
        }
        for (d in sorted) {
            arr.put(
                JSONObject().apply {
                    put("address", d.address)
                    put("name", d.name)
                    put("rssi", d.rssi)
                    put("type", d.type)
                    put("bonding", d.bondState == BluetoothDevice.BOND_BONDING)
                },
            )
        }
        return JSONObject().apply {
            put("scanning", isDiscovering)
            put("adapterEnabled", btAdapter?.isEnabled == true)
            put("scanPermissionGranted", hasScanPermission())
            put("discovered", arr)
        }
    }

    private fun dispatchScanState() {
        eventDispatcher.dispatch("moondrive:bluetooth_scan", getScanStateJson())
    }

    @SuppressLint("MissingPermission")
    fun startDiscovery(): JSONObject {
        if (!hasScanPermission() || !hasConnectPermission()) {
            val res = BridgeResult.rejected(
                operation = "scanBluetoothDevices",
                reason = "Требуется разрешение на поиск Bluetooth-устройств рядом",
                code = "BLUETOOTH_SCAN_PERMISSION_DENIED",
            )
            systemEventLog.recordFromResult("bluetooth", res)
            return res
        }
        val btAdapter = adapter
        if (btAdapter == null || !btAdapter.isEnabled) {
            val res = BridgeResult.unavailable(
                operation = "scanBluetoothDevices",
                reason = "Включите Bluetooth для поиска устройств рядом",
                code = "BLUETOOTH_DISABLED",
            )
            return res
        }
        return try {
            start()
            if (btAdapter.isDiscovering) {
                btAdapter.cancelDiscovery()
            }
            discoveredDevices.clear()
            val started = btAdapter.startDiscovery()
            isDiscovering = started
            dispatchScanState()
            if (started) {
                BridgeResult.success(
                    operation = "scanBluetoothDevices",
                    message = "Поиск Bluetooth-устройств рядом запущен",
                    extra = mapOf("scanning" to true),
                )
            } else {
                BridgeResult.rejected(
                    operation = "scanBluetoothDevices",
                    reason = "Адаптер Bluetooth не смог запустить поиск",
                    code = "BT_DISCOVERY_REJECTED",
                )
            }
        } catch (ex: SecurityException) {
            BridgeResult.rejected(
                operation = "scanBluetoothDevices",
                reason = ex.message ?: "Нет прав на сканирование Bluetooth",
                code = "BLUETOOTH_SCAN_PERMISSION_DENIED",
            )
        } catch (ex: Exception) {
            BridgeResult.error(
                operation = "scanBluetoothDevices",
                reason = ex.message ?: "Ошибка запуска поиска Bluetooth",
                code = "BT_DISCOVERY_ERROR",
            )
        }
    }

    @SuppressLint("MissingPermission")
    fun stopDiscovery(): JSONObject {
        val btAdapter = adapter ?: return BridgeResult.success("stopBluetoothScan", "Поиск остановлен")
        return try {
            if (hasScanPermission() && btAdapter.isDiscovering) {
                btAdapter.cancelDiscovery()
            }
            isDiscovering = false
            dispatchScanState()
            BridgeResult.success("stopBluetoothScan", "Поиск Bluetooth остановлен", extra = mapOf("scanning" to false))
        } catch (ex: Exception) {
            isDiscovering = false
            dispatchScanState()
            BridgeResult.error("stopBluetoothScan", ex.message ?: "Ошибка остановки поиска", "BT_STOP_ERROR")
        }
    }

    @SuppressLint("MissingPermission")
    fun pairDevice(addressOrId: String?): JSONObject {
        if (!hasConnectPermission()) {
            return BridgeResult.rejected(
                operation = "pairBluetoothDevice",
                reason = "Нет разрешения BLUETOOTH_CONNECT для сопряжения",
                code = "BLUETOOTH_PERMISSION_DENIED",
            )
        }
        val btAdapter = adapter
        if (btAdapter == null || !btAdapter.isEnabled) {
            return BridgeResult.unavailable(
                operation = "pairBluetoothDevice",
                reason = "Bluetooth выключен",
                code = "BLUETOOTH_DISABLED",
            )
        }
        val key = addressOrId?.trim().orEmpty()
        val device = findDevice(btAdapter, key)
            ?: return BridgeResult.rejected(
                operation = "pairBluetoothDevice",
                reason = "Некорректный адрес Bluetooth-устройства",
                code = "INVALID_BT_ADDRESS",
            )
        return try {
            if (hasScanPermission() && btAdapter.isDiscovering) {
                btAdapter.cancelDiscovery()
                isDiscovering = false
            }
            if (device.bondState == BluetoothDevice.BOND_BONDED) {
                return BridgeResult.success(
                    operation = "pairBluetoothDevice",
                    message = "Устройство уже спарено",
                    extra = mapOf("address" to device.address),
                )
            }
            val started = device.createBond()
            dispatchScanState()
            if (started) {
                BridgeResult.success(
                    operation = "pairBluetoothDevice",
                    message = "Отправлен запрос сопряжения — подтвердите код в системном окне",
                    extra = mapOf("address" to device.address, "bonding" to true),
                )
            } else {
                BridgeResult.rejected(
                    operation = "pairBluetoothDevice",
                    reason = "Android отклонил запрос сопряжения с ${device.address}",
                    code = "BT_PAIR_REJECTED",
                )
            }
        } catch (ex: SecurityException) {
            BridgeResult.rejected(
                operation = "pairBluetoothDevice",
                reason = ex.message ?: "Нет прав на сопряжение Bluetooth",
                code = "BLUETOOTH_PERMISSION_DENIED",
            )
        } catch (ex: Exception) {
            BridgeResult.error(
                operation = "pairBluetoothDevice",
                reason = ex.message ?: "Ошибка сопряжения Bluetooth",
                code = "BT_PAIR_ERROR",
            )
        }
    }

    @SuppressLint("MissingPermission")
    fun unpairDevice(addressOrId: String?): JSONObject {
        if (!hasConnectPermission()) {
            return BridgeResult.rejected(
                operation = "unpairBluetoothDevice",
                reason = "Нет разрешения BLUETOOTH_CONNECT",
                code = "BLUETOOTH_PERMISSION_DENIED",
            )
        }
        val btAdapter = adapter ?: return BridgeResult.unavailable(
            operation = "unpairBluetoothDevice",
            reason = "Bluetooth-адаптер недоступен",
            code = "BLUETOOTH_ADAPTER_NULL",
        )
        val device = findDevice(btAdapter, addressOrId?.trim().orEmpty())
            ?: return BridgeResult.unavailable(
                operation = "unpairBluetoothDevice",
                reason = "Устройство не найдено",
                code = "BT_DEVICE_NOT_FOUND",
            )
        return try {
            val method = device.javaClass.getMethod("removeBond")
            val ok = method.invoke(device) as? Boolean ?: false
            if (ok) {
                aclConnectedAddresses.remove(device.address.uppercase())
                onStateChanged()
                BridgeResult.success("unpairBluetoothDevice", "Устройство ${device.name ?: device.address} удалено из пары")
            } else {
                BridgeResult.rejected("unpairBluetoothDevice", "Не удалось разорвать пару", "BT_UNPAIR_REJECTED")
            }
        } catch (ex: Exception) {
            BridgeResult.unavailable(
                operation = "unpairBluetoothDevice",
                reason = "Прошивка ограничивает программное удаление пары — используйте настройки Bluetooth",
                code = "BT_UNPAIR_RESTRICTED",
            )
        }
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
        if (lower.contains("tpms") || lower.contains("ble-tpms") || lower.contains("tire") ||
            lower.startsWith("djk")
        ) {
            return "tpms"
        }
        if (lower.contains("obd") || lower.contains("elm") || lower.contains("vgate") ||
            lower.contains("carista") || lower.contains("konnwei") || lower.contains("vlink") ||
            lower.contains("ios-vlink") || lower.contains("obdlink") || lower.contains("veepeak") ||
            lower.contains("ancel") || lower.contains("thinkdiag") || lower.contains("icar") ||
            lower.contains("lelink") || lower.contains("bafx") || lower.contains("tonwon")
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
        "tpms" -> "BLE TPMS"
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

    private fun hasScanPermission(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            ContextCompat.checkSelfPermission(
                appContext,
                Manifest.permission.BLUETOOTH_SCAN,
            ) == PackageManager.PERMISSION_GRANTED
        } else {
            permissionManager.isGranted(PermissionManager.KEY_LOCATION) ||
                permissionManager.isGranted(PermissionManager.KEY_BLUETOOTH)
        }
    }

    companion object {
        private const val PROFILE_OP_TIMEOUT_MS = 12_000L
    }
}
