package com.moondrive.launcher.obd

import android.Manifest
import android.annotation.SuppressLint
import android.app.PendingIntent
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCallback
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothGattDescriptor
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.bluetooth.BluetoothSocket
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.hardware.usb.UsbConstants
import android.hardware.usb.UsbDevice
import android.hardware.usb.UsbDeviceConnection
import android.hardware.usb.UsbEndpoint
import android.hardware.usb.UsbInterface
import android.hardware.usb.UsbManager
import android.os.Build
import android.os.SystemClock
import androidx.core.content.ContextCompat
import com.moondrive.launcher.bridge.BridgeResult
import com.moondrive.launcher.bridge.NativeEventDispatcher
import com.moondrive.launcher.bridge.SystemEventLog
import com.moondrive.launcher.system.PermissionManager
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.nio.charset.StandardCharsets
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Полноценный нативный менеджер OBD-II (ELM327) для Android:
 * - Bluetooth Classic SPP (RFCOMM UUID 00001101-...);
 * - Bluetooth Low Energy GATT (Vgate/Viecar/Nordic UART/Carista UUID);
 * - USB Host Serial OTG (CDC-ACM, CH340, CP210x, FTDI, PL2303 с запросом UsbManager permission).
 */
class ObdConnectionManager(
    context: Context,
    private val permissionManager: PermissionManager,
    private val eventDispatcher: NativeEventDispatcher,
    private val systemEventLog: SystemEventLog,
    private val onStateChanged: () -> Unit,
) {
    private val appContext = context.applicationContext
    private val ioExecutor = Executors.newSingleThreadExecutor()
    private val pollScheduler: ScheduledExecutorService = Executors.newSingleThreadScheduledExecutor()
    private val ioLock = Any()

    private var pollFuture: ScheduledFuture<*>? = null
    private var transport: ElmTransport? = null
    private var pollCycle = 0

    @Volatile
    private var connected = false

    @Volatile
    private var activeSource = "disconnected"

    @Volatile
    private var activeAddress: String? = null

    @Volatile
    private var adapterName: String? = null

    @Volatile
    private var protocolName: String? = null

    @Volatile
    private var baudRate: Int? = null

    @Volatile
    private var vinCode: String? = null

    @Volatile
    private var lastError: String? = null

    @Volatile
    private var lastTelemetry: JSONObject = JSONObject()

    @Volatile
    private var pendingUsbRequest: PendingUsbConnect? = null

    @Volatile
    private var usbReceiverRegistered = false

    private data class PendingUsbConnect(
        val deviceName: String,
        val requestId: String?,
    )

    private val usbPermissionReceiver = object : BroadcastReceiver() {
        override fun onReceive(ctx: Context?, intent: Intent?) {
            if (intent?.action != ACTION_USB_PERMISSION) return
            val pending = pendingUsbRequest ?: return
            pendingUsbRequest = null

            val granted = intent.getBooleanExtra(UsbManager.EXTRA_PERMISSION_GRANTED, false)
            @Suppress("DEPRECATION")
            val device: UsbDevice? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                intent.getParcelableExtra(UsbManager.EXTRA_DEVICE, UsbDevice::class.java)
            } else {
                intent.getParcelableExtra(UsbManager.EXTRA_DEVICE)
            }

            if (!granted || device == null) {
                val res = BridgeResult.rejected(
                    operation = "connectObd:usb-serial",
                    reason = "Пользователь отклонил доступ к USB OBD-II адаптеру",
                    code = "USB_PERMISSION_DENIED",
                    requestId = pending.requestId,
                )
                lastError = res.optString("reason")
                systemEventLog.recordFromResult("obd", res)
                eventDispatcher.dispatchOperationResult(res)
                emitStatusEvent()
                onStateChanged()
                return
            }

            ioExecutor.execute {
                connectUsbInternal(device, pending.requestId)
            }
        }
    }

    fun start() {
        if (!usbReceiverRegistered) {
            val filter = IntentFilter(ACTION_USB_PERMISSION)
            ContextCompat.registerReceiver(
                appContext,
                usbPermissionReceiver,
                filter,
                ContextCompat.RECEIVER_NOT_EXPORTED,
            )
            usbReceiverRegistered = true
        }
    }

    fun release() {
        disconnectInternal(emitEvent = false)
        if (usbReceiverRegistered) {
            try {
                appContext.unregisterReceiver(usbPermissionReceiver)
            } catch (_: IllegalArgumentException) {
            }
            usbReceiverRegistered = false
        }
        pollScheduler.shutdownNow()
        ioExecutor.shutdownNow()
    }

    fun isConnected(): Boolean = connected

    fun getActiveBluetoothAddress(): String? =
        if (connected && (activeSource == "android-bridge" || activeSource == "obd-ble")) activeAddress else null

    fun getStatusJson(): JSONObject = JSONObject().apply {
        val btGranted = hasBtConnectPermission()
        val hasUsbHost = appContext.packageManager.hasSystemFeature(PackageManager.FEATURE_USB_HOST)
        put("available", btGranted || hasUsbHost)
        put("connected", connected)
        put("source", if (connected) activeSource else "disconnected")
        if (adapterName != null) put("adapterName", adapterName)
        if (protocolName != null) put("protocol", protocolName)
        if (baudRate != null) put("baudRate", baudRate)
        if (vinCode != null) put("vin", vinCode)
        put("dtcCodes", JSONArray())
        if (lastError != null) put("error", lastError)
    }

    fun getLatestTelemetryJson(): JSONObject {
        val copy = JSONObject(lastTelemetry.toString())
        copy.put("connected", connected)
        return copy
    }

    @SuppressLint("MissingPermission")
    fun getAvailableAdaptersJson(): JSONArray {
        val list = JSONArray()

        // 1. Attached USB OTG Serial devices
        val usbManager = appContext.getSystemService(Context.USB_SERVICE) as? UsbManager
        usbManager?.deviceList?.values?.forEach { dev ->
            if (findSerialInterface(dev) != null) {
                val product = dev.productName ?: "USB OBD-II (${"%04X:%04X".format(dev.vendorId, dev.productId)})"
                list.put(
                    JSONObject().apply {
                        put("transport", "usb-serial")
                        put("addressOrPort", dev.deviceName)
                        put("name", product)
                        put("hasPermission", usbManager.hasPermission(dev))
                        put("obdLikely", isObdUsbBridge(dev.vendorId))
                    },
                )
            }
        }

        // 2. Bonded Bluetooth devices (prioritize OBD-like adapters)
        if (hasBtConnectPermission()) {
            val bm = appContext.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
            val bonded = try {
                bm?.adapter?.bondedDevices ?: emptySet()
            } catch (_: SecurityException) {
                emptySet()
            }
            bonded.sortedByDescending { d ->
                val n = try { d.name.orEmpty() } catch (_: SecurityException) { "" }
                if (isObdBtName(n)) 1 else 0
            }.forEach { dev ->
                val name = try { dev.name ?: dev.address } catch (_: SecurityException) { dev.address }
                list.put(
                    JSONObject().apply {
                        put("transport", if (dev.type == BluetoothDevice.DEVICE_TYPE_LE) "ble" else "bt-spp")
                        put("addressOrPort", dev.address)
                        put("name", name)
                        put("hasPermission", true)
                        put("obdLikely", isObdBtName(name))
                    },
                )
            }
        }

        return list
    }

    fun connect(
        rawTransport: String?,
        addressOrPort: String?,
        requestId: String? = null,
    ): JSONObject {
        val transportType = rawTransport?.trim()?.lowercase().orEmpty().ifEmpty { "bt-spp" }
        if (transportType == "can") {
            val res = BridgeResult.unavailable(
                operation = "connectObd:can",
                reason = "Прямой MCU CAN-HAL не обнаружен на этой прошивке — используйте ELM327 (Bluetooth SPP, BLE или USB)",
                code = "CAN_HAL_UNAVAILABLE",
                requestId = requestId,
            )
            systemEventLog.recordFromResult("obd", res)
            return res
        }

        when (transportType) {
            "usb-serial" -> {
                val usbManager = appContext.getSystemService(Context.USB_SERVICE) as? UsbManager
                if (usbManager == null) {
                    val res = BridgeResult.unavailable(
                        operation = "connectObd:usb-serial",
                        reason = "USB Host (OTG) недоступен на этом устройстве",
                        code = "USB_HOST_UNAVAILABLE",
                        requestId = requestId,
                    )
                    systemEventLog.recordFromResult("obd", res)
                    return res
                }
                val device = findUsbTarget(usbManager, addressOrPort)
                if (device == null) {
                    val res = BridgeResult.unavailable(
                        operation = "connectObd:usb-serial",
                        reason = "USB OBD-II (ELM327) адаптер не найден на порту OTG",
                        code = "USB_DEVICE_NOT_FOUND",
                        requestId = requestId,
                    )
                    systemEventLog.recordFromResult("obd", res)
                    return res
                }
                if (!usbManager.hasPermission(device)) {
                    pendingUsbRequest = PendingUsbConnect(device.deviceName, requestId)
                    val explicitIntent = Intent(ACTION_USB_PERMISSION).setPackage(appContext.packageName)
                    val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE
                    } else {
                        PendingIntent.FLAG_UPDATE_CURRENT
                    }
                    val pi = PendingIntent.getBroadcast(appContext, 1001, explicitIntent, flags)
                    usbManager.requestPermission(device, pi)
                    return if (!requestId.isNullOrBlank()) {
                        BridgeResult.pending(
                            operation = "connectObd:usb-serial",
                            requestId = requestId,
                            message = "Запрос разрешения Android на доступ к USB-адаптеру...",
                            extra = mapOf("device" to device.deviceName),
                        )
                    } else {
                        BridgeResult.success(
                            operation = "connectObd:usb-serial",
                            message = "Открыт диалог разрешения USB Host",
                            extra = mapOf("device" to device.deviceName, "awaitingPermission" to true),
                        )
                    }
                }
                ioExecutor.execute { connectUsbInternal(device, requestId) }
                return if (!requestId.isNullOrBlank()) {
                    BridgeResult.pending(
                        operation = "connectObd:usb-serial",
                        requestId = requestId,
                        message = "Подключение к USB ELM327...",
                    )
                } else {
                    BridgeResult.success(
                        operation = "connectObd:usb-serial",
                        message = "Подключение к USB ELM327 запущено",
                    )
                }
            }

            "bt-spp", "ble" -> {
                if (!hasBtConnectPermission()) {
                    val res = BridgeResult.rejected(
                        operation = "connectObd:$transportType",
                        reason = "Нет разрешения Bluetooth (BLUETOOTH_CONNECT) для подключения к ELM327",
                        code = "BLUETOOTH_PERMISSION_DENIED",
                        requestId = requestId,
                    )
                    systemEventLog.recordFromResult("obd", res)
                    return res
                }
                val bm = appContext.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
                val btAdapter = bm?.adapter
                if (btAdapter == null || !btAdapter.isEnabled) {
                    val res = BridgeResult.unavailable(
                        operation = "connectObd:$transportType",
                        reason = "Bluetooth выключен — включите Bluetooth и спарьте ELM327",
                        code = "BLUETOOTH_DISABLED",
                        requestId = requestId,
                    )
                    systemEventLog.recordFromResult("obd", res)
                    return res
                }
                val device = findBluetoothObdTarget(btAdapter, addressOrPort)
                if (device == null) {
                    val res = BridgeResult.unavailable(
                        operation = "connectObd:$transportType",
                        reason = "Спаренный адаптер ELM327 не найден. Сначала выполните сопряжение в настройках Bluetooth Android.",
                        code = "OBD_DEVICE_NOT_FOUND",
                        requestId = requestId,
                    )
                    systemEventLog.recordFromResult("obd", res)
                    return res
                }

                ioExecutor.execute {
                    if (transportType == "ble") {
                        connectBleInternal(device, requestId)
                    } else {
                        connectSppInternal(btAdapter, device, requestId)
                    }
                }

                val label = safeBtName(device)
                return if (!requestId.isNullOrBlank()) {
                    BridgeResult.pending(
                        operation = "connectObd:$transportType",
                        requestId = requestId,
                        message = "Подключение к $label ($transportType)...",
                        extra = mapOf("address" to device.address, "name" to label),
                    )
                } else {
                    BridgeResult.success(
                        operation = "connectObd:$transportType",
                        message = "Подключение к $label ($transportType) запущено",
                        extra = mapOf("address" to device.address, "name" to label),
                    )
                }
            }

            else -> {
                return BridgeResult.rejected(
                    operation = "connectObd",
                    reason = "Неподдерживаемый транспорт OBD-II: $transportType",
                    code = "UNSUPPORTED_OBD_TRANSPORT",
                    requestId = requestId,
                )
            }
        }
    }

    fun disconnect(): JSONObject {
        disconnectInternal(emitEvent = true)
        return BridgeResult.success(
            operation = "disconnectObd",
            message = "Адаптер OBD-II отключён",
        )
    }

    fun sendObdRawSync(command: String?): String {
        val cleanCmd = command?.trim()?.uppercase().orEmpty()
        if (cleanCmd.isEmpty()) return "ERROR"
        val activeTransport = transport
        if (!connected || activeTransport == null) {
            return "NOT_CONNECTED"
        }
        return synchronized(ioLock) {
            try {
                activeTransport.sendCommand(cleanCmd, COMMAND_TIMEOUT_MS)
            } catch (ex: Exception) {
                val msg = ex.message ?: "ERROR"
                lastError = msg
                if (msg.contains("Broken pipe", ignoreCase = true) ||
                    msg.contains("closed", ignoreCase = true) ||
                    msg.contains("IOException", ignoreCase = true)
                ) {
                    disconnectInternal(emitEvent = true)
                }
                "ERROR"
            }
        }
    }

    fun sendObdRawAsync(command: String?, requestId: String?): JSONObject {
        val cleanCmd = command?.trim()?.uppercase().orEmpty()
        if (cleanCmd.isEmpty()) {
            return BridgeResult.rejected(
                operation = "sendObdRaw",
                reason = "Пустая команда OBD-II",
                code = "EMPTY_OBD_CMD",
                requestId = requestId,
            )
        }
        if (!connected || transport == null) {
            return BridgeResult.unavailable(
                operation = "sendObdRaw",
                reason = "Адаптер ELM327 не подключён",
                code = "NOT_CONNECTED",
                requestId = requestId,
            )
        }
        ioExecutor.execute {
            val raw = sendObdRawSync(cleanCmd)
            val failed = raw == "NOT_CONNECTED" || raw == "ERROR" || raw == "TIMEOUT"
            val result = if (failed) {
                BridgeResult.error(
                    operation = "sendObdRaw",
                    reason = "Ошибка выполнения $cleanCmd: $raw",
                    code = raw,
                    extra = mapOf("command" to cleanCmd, "response" to raw),
                    requestId = requestId,
                )
            } else {
                BridgeResult.success(
                    operation = "sendObdRaw",
                    message = "$cleanCmd -> $raw",
                    extra = mapOf("command" to cleanCmd, "response" to raw),
                    requestId = requestId,
                )
            }
            eventDispatcher.dispatchOperationResult(result)
        }
        return BridgeResult.pending(
            operation = "sendObdRaw",
            requestId = requestId,
            message = "Отправка $cleanCmd в ELM327...",
            extra = mapOf("command" to cleanCmd),
        )
    }

    @SuppressLint("MissingPermission")
    private fun connectSppInternal(
        btAdapter: BluetoothAdapter,
        device: BluetoothDevice,
        requestId: String?,
    ) {
        disconnectInternal(emitEvent = false)
        val devName = safeBtName(device)
        try {
            try {
                if (btAdapter.isDiscovering) btAdapter.cancelDiscovery()
            } catch (_: SecurityException) {
            }

            var socket: BluetoothSocket? = null
            try {
                socket = device.createRfcommSocketToServiceRecord(SPP_UUID)
                socket.connect()
            } catch (primaryEx: IOException) {
                try {
                    socket?.close()
                } catch (_: IOException) {
                }
                val fallbackMethod = device.javaClass.getMethod(
                    "createRfcommSocket",
                    Int::class.javaPrimitiveType,
                )
                socket = fallbackMethod.invoke(device, 1) as BluetoothSocket
                socket.connect()
            }

            val sppTransport = RfcommSppTransport(socket)
            finishConnectionSetup(
                newTransport = sppTransport,
                source = "android-bridge",
                address = device.address,
                name = "$devName (BT SPP)",
                baud = null,
                requestId = requestId,
                opName = "connectObd:bt-spp",
            )
        } catch (ex: Exception) {
            val res = BridgeResult.error(
                operation = "connectObd:bt-spp",
                reason = ex.message ?: "Не удалось открыть RFCOMM SPP канал до $devName",
                code = "OBD_SPP_CONNECT_FAILED",
                extra = mapOf("address" to device.address, "name" to devName),
                requestId = requestId,
            )
            lastError = res.optString("reason")
            systemEventLog.recordFromResult("obd", res)
            eventDispatcher.dispatchOperationResult(res)
            emitStatusEvent()
            onStateChanged()
        }
    }

    @SuppressLint("MissingPermission")
    private fun connectBleInternal(device: BluetoothDevice, requestId: String?) {
        disconnectInternal(emitEvent = false)
        val devName = safeBtName(device)
        try {
            val bleTransport = BleElmTransport(appContext, device)
            bleTransport.open(BLE_CONNECT_TIMEOUT_MS)
            finishConnectionSetup(
                newTransport = bleTransport,
                source = "obd-ble",
                address = device.address,
                name = "$devName (BLE)",
                baud = null,
                requestId = requestId,
                opName = "connectObd:ble",
            )
        } catch (ex: Exception) {
            val res = BridgeResult.error(
                operation = "connectObd:ble",
                reason = ex.message ?: "Не удалось подключиться по BLE к $devName",
                code = "OBD_BLE_CONNECT_FAILED",
                extra = mapOf("address" to device.address, "name" to devName),
                requestId = requestId,
            )
            lastError = res.optString("reason")
            systemEventLog.recordFromResult("obd", res)
            eventDispatcher.dispatchOperationResult(res)
            emitStatusEvent()
            onStateChanged()
        }
    }

    private fun connectUsbInternal(device: UsbDevice, requestId: String?) {
        disconnectInternal(emitEvent = false)
        val usbManager = appContext.getSystemService(Context.USB_SERVICE) as? UsbManager
        val devLabel = device.productName ?: "USB ELM327 (${device.deviceName})"
        if (usbManager == null) {
            val res = BridgeResult.unavailable(
                operation = "connectObd:usb-serial",
                reason = "UsbManager недоступен",
                code = "USB_HOST_UNAVAILABLE",
                requestId = requestId,
            )
            systemEventLog.recordFromResult("obd", res)
            eventDispatcher.dispatchOperationResult(res)
            return
        }
        try {
            val usbTransport = UsbSerialElmTransport(usbManager, device, DEFAULT_USB_BAUD)
            usbTransport.open()
            finishConnectionSetup(
                newTransport = usbTransport,
                source = "obd-serial",
                address = device.deviceName,
                name = devLabel,
                baud = DEFAULT_USB_BAUD,
                requestId = requestId,
                opName = "connectObd:usb-serial",
            )
        } catch (ex: Exception) {
            val res = BridgeResult.error(
                operation = "connectObd:usb-serial",
                reason = ex.message ?: "Ошибка подключения к USB OBD-II ($devLabel)",
                code = "OBD_USB_CONNECT_FAILED",
                extra = mapOf("device" to device.deviceName, "name" to devLabel),
                requestId = requestId,
            )
            lastError = res.optString("reason")
            systemEventLog.recordFromResult("obd", res)
            eventDispatcher.dispatchOperationResult(res)
            emitStatusEvent()
            onStateChanged()
        }
    }

    private fun finishConnectionSetup(
        newTransport: ElmTransport,
        source: String,
        address: String,
        name: String,
        baud: Int?,
        requestId: String?,
        opName: String,
    ) {
        synchronized(ioLock) {
            transport = newTransport
            connected = true
            activeSource = source
            activeAddress = address
            adapterName = name
            baudRate = baud
            lastError = null
        }

        // Initialize ELM327 adapter AT commands
        val atz = sendObdRawSync("ATZ")
        sendObdRawSync("ATE0")
        sendObdRawSync("ATL0")
        sendObdRawSync("ATS0")
        sendObdRawSync("ATSP0")
        val atdp = sendObdRawSync("ATDP")
        val cleanProto = atdp.replace(">", "").replace("AUTO,", "").trim()
            .takeIf { it.isNotEmpty() && !it.contains("ERROR") && !it.contains("TIMEOUT") }
            ?: "OBD-II Auto"
        val vinRaw = sendObdRawSync("0902")
        val parsedVin = parseVin(vinRaw)

        protocolName = cleanProto
        vinCode = parsedVin.ifEmpty { null }

        val initSummary = JSONObject().apply {
            put("connected", true)
            put("source", source)
            put("adapterName", name)
            put("protocol", cleanProto)
            if (baud != null) put("baudRate", baud)
            if (parsedVin.isNotEmpty()) put("vin", parsedVin)
            put("tx", "ATZ / ATE0 / ATSP0 / ATDP")
            put("rx", atz.replace(">", "").trim().ifEmpty { "ELM327 OK" })
        }
        eventDispatcher.dispatch("moondrive:obd", initSummary)

        val opResult = BridgeResult.success(
            operation = opName,
            message = "ELM327 подключён: $name ($cleanProto)",
            extra = mapOf(
                "address" to address,
                "name" to name,
                "protocol" to cleanProto,
                "vin" to parsedVin.ifEmpty { null },
            ),
            requestId = requestId,
        )
        systemEventLog.recordFromResult("obd", opResult)
        if (!requestId.isNullOrBlank()) {
            eventDispatcher.dispatchOperationResult(opResult)
        }

        startPollLoop()
        onStateChanged()
    }

    private fun startPollLoop() {
        pollFuture?.cancel(true)
        pollCycle = 0
        pollFuture = pollScheduler.scheduleWithFixedDelay(
            { pollOnce() },
            250L,
            POLL_INTERVAL_MS,
            TimeUnit.MILLISECONDS,
        )
    }

    private fun pollOnce() {
        if (!connected || transport == null) return
        try {
            val pids = JSONObject()
            val telemetry = JSONObject()
            val txParts = mutableListOf<String>()
            val rxParts = mutableListOf<String>()

            fun queryPid(cmd: String, key: String, prefix: String, decoder: (List<Int>) -> Double?) {
                if (!connected) return
                val raw = sendObdRawSync(cmd)
                txParts.add(cmd)
                val bytes = parseHexBytes(raw, prefix)
                if (bytes != null) {
                    val value = decoder(bytes)
                    if (value != null && !value.isNaN() && !value.isInfinite()) {
                        pids.put(key, value)
                        rxParts.add("$key=$value")
                        when (key) {
                            "spd" -> telemetry.put("speedKmh", value.toInt())
                            "rpm" -> telemetry.put("rpm", value.toInt())
                            "tmp" -> telemetry.put("coolantTempC", value.toInt())
                            "out" -> telemetry.put("outsideTempC", value.toInt())
                        }
                    }
                }
            }

            // Fast PIDs every cycle
            queryPid("010D", "spd", "410D") { b -> b.getOrNull(0)?.toDouble() }
            queryPid("010C", "rpm", "410C") { b ->
                if (b.size >= 2) ((b[0] * 256.0 + b[1]) / 4.0) else null
            }
            queryPid("0105", "tmp", "4105") { b -> b.getOrNull(0)?.let { it - 40.0 } }
            queryPid("0111", "thr", "4111") { b -> b.getOrNull(0)?.let { (it * 100.0) / 255.0 } }

            // Voltage via ATRV
            val voltRaw = sendObdRawSync("ATRV")
            txParts.add("ATRV")
            val voltMatch = Regex("(\\d+(?:\\.\\d+)?)\\s*V", RegexOption.IGNORE_CASE).find(voltRaw)
            if (voltMatch != null) {
                val volt = voltMatch.groupValues[1].toDoubleOrNull()
                if (volt != null) {
                    pids.put("volt", volt)
                    telemetry.put("voltage12v", volt)
                    rxParts.add("volt=${volt}V")
                }
            }

            // Slow PIDs every 4th cycle
            if (pollCycle % 4 == 0) {
                queryPid("0104", "load", "4104") { b -> b.getOrNull(0)?.let { (it * 100.0) / 255.0 } }
                queryPid("010F", "iat", "410F") { b -> b.getOrNull(0)?.let { it - 40.0 } }
                queryPid("012F", "fuel", "412F") { b -> b.getOrNull(0)?.let { (it * 100.0) / 255.0 } }
                queryPid("0146", "out", "4146") { b -> b.getOrNull(0)?.let { it - 40.0 } }
                queryPid("0110", "maf", "4110") { b ->
                    if (b.size >= 2) ((b[0] * 256.0 + b[1]) / 100.0) else null
                }
            }
            pollCycle++

            val maf = pids.optDouble("maf", Double.NaN)
            val spd = pids.optDouble("spd", Double.NaN)
            if (!maf.isNaN() && !spd.isNaN() && spd >= 5.0) {
                val cons = (((maf * 3600.0) / (14.7 * 745.0) / spd) * 100.0)
                pids.put("cons", Math.round(cons * 10.0) / 10.0)
            }

            if (telemetry.length() > 0) {
                val merged = JSONObject(lastTelemetry.toString())
                val keys = telemetry.keys()
                while (keys.hasNext()) {
                    val k = keys.next()
                    merged.put(k, telemetry.get(k))
                }
                lastTelemetry = merged
            }

            if (pids.length() > 0 || telemetry.length() > 0) {
                val payload = JSONObject().apply {
                    put("connected", true)
                    put("source", activeSource)
                    if (adapterName != null) put("adapterName", adapterName)
                    if (protocolName != null) put("protocol", protocolName)
                    if (baudRate != null) put("baudRate", baudRate)
                    if (vinCode != null) put("vin", vinCode)
                    put("pids", pids)
                    put("telemetry", telemetry)
                    put("tx", txParts.joinToString(" / "))
                    put("rx", rxParts.joinToString(" · "))
                }
                eventDispatcher.dispatch("moondrive:obd", payload)
            }
        } catch (ex: Exception) {
            lastError = ex.message ?: "Потеряна связь с ELM327"
            systemEventLog.record(
                level = SystemEventLog.LEVEL_WARN,
                category = "obd",
                code = "OBD_POLL_ERROR",
                operation = "pollOnce",
                status = BridgeResult.STATUS_ERROR,
                message = lastError!!,
            )
            disconnectInternal(emitEvent = true)
        }
    }

    private fun disconnectInternal(emitEvent: Boolean) {
        pollFuture?.cancel(true)
        pollFuture = null
        synchronized(ioLock) {
            try {
                transport?.close()
            } catch (_: Exception) {
            }
            transport = null
            connected = false
            activeSource = "disconnected"
            activeAddress = null
            protocolName = null
            baudRate = null
        }
        if (emitEvent) {
            emitStatusEvent()
            onStateChanged()
        }
    }

    private fun emitStatusEvent() {
        val payload = JSONObject().apply {
            put("connected", connected)
            put("source", if (connected) activeSource else "disconnected")
            if (adapterName != null) put("adapterName", adapterName)
            if (lastError != null) put("error", lastError) else put("error", JSONObject.NULL)
        }
        eventDispatcher.dispatch("moondrive:obd", payload)
    }

    @SuppressLint("MissingPermission")
    private fun findBluetoothObdTarget(
        btAdapter: BluetoothAdapter,
        addressOrPort: String?,
    ): BluetoothDevice? {
        val bonded = try {
            btAdapter.bondedDevices ?: emptySet()
        } catch (_: SecurityException) {
            emptySet()
        }
        val key = addressOrPort?.trim().orEmpty()
        if (key.isNotEmpty() && key != "auto") {
            bonded.firstOrNull { it.address.equals(key, ignoreCase = true) }?.let { return it }
            bonded.firstOrNull { safeBtName(it).equals(key, ignoreCase = true) }?.let { return it }
            if (BluetoothAdapter.checkBluetoothAddress(key.uppercase())) {
                return try {
                    btAdapter.getRemoteDevice(key.uppercase())
                } catch (_: Exception) {
                    null
                }
            }
        }
        return bonded.firstOrNull { isObdBtName(safeBtName(it)) } ?: bonded.firstOrNull()
    }

    private fun findUsbTarget(usbManager: UsbManager, addressOrPort: String?): UsbDevice? {
        val devices = usbManager.deviceList.values
        val key = addressOrPort?.trim().orEmpty()
        if (key.isNotEmpty() && key != "auto") {
            devices.firstOrNull { it.deviceName == key }?.let { return it }
        }
        return devices.firstOrNull { findSerialInterface(it) != null && isObdUsbBridge(it.vendorId) }
            ?: devices.firstOrNull { findSerialInterface(it) != null }
    }

    @SuppressLint("MissingPermission")
    private fun safeBtName(device: BluetoothDevice): String {
        return try {
            device.name ?: device.address ?: "OBD-II"
        } catch (_: SecurityException) {
            device.address ?: "OBD-II"
        }
    }

    private fun hasBtConnectPermission(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            ContextCompat.checkSelfPermission(
                appContext,
                Manifest.permission.BLUETOOTH_CONNECT,
            ) == PackageManager.PERMISSION_GRANTED
        } else {
            permissionManager.isGranted(PermissionManager.KEY_BLUETOOTH)
        }
    }

    private fun parseHexBytes(raw: String, prefix: String): List<Int>? {
        val clean = raw.replace(Regex("[\\r\\n> ]+"), "").uppercase()
        if (clean.contains("NODATA") || clean.contains("ERROR") || clean.contains("UNABLE") || clean == "TIMEOUT") {
            return null
        }
        val idx = clean.indexOf(prefix.uppercase())
        if (idx == -1) return null
        val dataHex = clean.substring(idx + prefix.length)
        val result = mutableListOf<Int>()
        var i = 0
        while (i + 1 < dataHex.length) {
            val b = dataHex.substring(i, i + 2).toIntOrNull(16) ?: break
            result.add(b)
            i += 2
        }
        return result
    }

    private fun parseVin(raw: String): String {
        val clean = raw.replace(Regex("[\\r\\n> ]+"), "").uppercase()
        val idx = clean.indexOf("4902")
        if (idx == -1) return ""
        val payload = clean.substring(idx + 6)
        val sb = StringBuilder()
        var i = 0
        while (i + 1 < payload.length) {
            val ch = payload.substring(i, i + 2).toIntOrNull(16) ?: break
            if (ch in 32..126) sb.append(ch.toChar())
            i += 2
        }
        val vin = sb.toString().trim()
        return if (vin.length >= 10) vin.take(17) else ""
    }

    private fun isObdBtName(name: String): Boolean {
        val lower = name.lowercase()
        return lower.contains("obd") || lower.contains("elm") || lower.contains("vgate") ||
            lower.contains("vlink") || lower.contains("konnwei") || lower.contains("carista") ||
            lower.contains("viecar") || lower.contains("lelink") || lower.contains("can")
    }

    private fun isObdUsbBridge(vendorId: Int): Boolean {
        return vendorId == 0x0403 || // FTDI
            vendorId == 0x10C4 || // Silicon Labs CP210x
            vendorId == 0x1A86 || // WCH CH340/CH341
            vendorId == 0x067B || // Prolific PL2303
            vendorId == 0x2341    // CDC ACM / Arduino CAN
    }

    private fun findSerialInterface(device: UsbDevice): Pair<UsbInterface, Pair<UsbEndpoint, UsbEndpoint>>? {
        for (i in 0 until device.interfaceCount) {
            val intf = device.getInterface(i)
            var inEp: UsbEndpoint? = null
            var outEp: UsbEndpoint? = null
            for (e in 0 until intf.endpointCount) {
                val ep = intf.getEndpoint(e)
                if (ep.type == UsbConstants.USB_ENDPOINT_XFER_BULK) {
                    if (ep.direction == UsbConstants.USB_DIR_IN && inEp == null) inEp = ep
                    if (ep.direction == UsbConstants.USB_DIR_OUT && outEp == null) outEp = ep
                }
            }
            if (inEp != null && outEp != null) {
                return intf to (inEp to outEp)
            }
        }
        return null
    }

    private interface ElmTransport {
        fun sendCommand(cmd: String, timeoutMs: Long): String
        fun close()
    }

    private class RfcommSppTransport(
        private val socket: BluetoothSocket,
    ) : ElmTransport {
        private val input: InputStream = socket.inputStream
        private val output: OutputStream = socket.outputStream
        private val closed = AtomicBoolean(false)

        override fun sendCommand(cmd: String, timeoutMs: Long): String {
            if (closed.get() || !socket.isConnected) throw IOException("SPP socket closed")
            // Drain stale bytes if any
            while (input.available() > 0) {
                input.read()
            }
            output.write("$cmd\r".toByteArray(StandardCharsets.US_ASCII))
            output.flush()

            val sb = StringBuilder()
            val deadline = SystemClock.elapsedRealtime() + timeoutMs
            val buf = ByteArray(256)
            while (SystemClock.elapsedRealtime() < deadline) {
                val avail = input.available()
                if (avail > 0) {
                    val count = input.read(buf, 0, minOf(avail, buf.size))
                    if (count == -1) throw IOException("SPP stream EOF")
                    sb.append(String(buf, 0, count, StandardCharsets.US_ASCII))
                    if (sb.indexOf(">") >= 0) break
                } else {
                    Thread.sleep(15)
                }
            }
            return if (sb.isEmpty()) "TIMEOUT" else sb.toString()
        }

        override fun close() {
            if (closed.compareAndSet(false, true)) {
                try {
                    input.close()
                } catch (_: Exception) {
                }
                try {
                    output.close()
                } catch (_: Exception) {
                }
                try {
                    socket.close()
                } catch (_: Exception) {
                }
            }
        }
    }

    @SuppressLint("MissingPermission")
    private inner class BleElmTransport(
        private val context: Context,
        private val device: BluetoothDevice,
    ) : ElmTransport {
        private var gatt: BluetoothGatt? = null
        private var writeChar: BluetoothGattCharacteristic? = null
        private var notifyChar: BluetoothGattCharacteristic? = null
        private val readyLatch = CountDownLatch(1)
        private var initError: String? = null

        private val responseLock = Any()
        private val rxBuffer = StringBuilder()
        private var cmdLatch: CountDownLatch? = null

        private val gattCallback = object : BluetoothGattCallback() {
            override fun onConnectionStateChange(g: BluetoothGatt, status: Int, newState: Int) {
                if (newState == BluetoothProfile.STATE_CONNECTED && status == BluetoothGatt.GATT_SUCCESS) {
                    g.discoverServices()
                } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
                    initError = "BLE отключился (status=$status)"
                    readyLatch.countDown()
                    cmdLatch?.countDown()
                }
            }

            override fun onServicesDiscovered(g: BluetoothGatt, status: Int) {
                if (status != BluetoothGatt.GATT_SUCCESS) {
                    initError = "Ошибка обнаружения BLE сервисов ($status)"
                    readyLatch.countDown()
                    return
                }
                for (svcUuid in BLE_SERVICE_UUIDS) {
                    val svc = g.getService(svcUuid) ?: continue
                    var foundNotify: BluetoothGattCharacteristic? = null
                    var foundWrite: BluetoothGattCharacteristic? = null
                    for (ch in svc.characteristics) {
                        val props = ch.properties
                        if ((props and BluetoothGattCharacteristic.PROPERTY_NOTIFY) != 0 && foundNotify == null) {
                            foundNotify = ch
                        }
                        if (((props and BluetoothGattCharacteristic.PROPERTY_WRITE) != 0 ||
                                (props and BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE) != 0) &&
                            foundWrite == null
                        ) {
                            foundWrite = ch
                        }
                    }
                    if (foundNotify != null && foundWrite != null) {
                        notifyChar = foundNotify
                        writeChar = foundWrite
                        break
                    }
                }
                val nChar = notifyChar
                if (nChar == null || writeChar == null) {
                    initError = "Не найден UART GATT сервис OBD-II на BLE-адаптере"
                    readyLatch.countDown()
                    return
                }
                g.setCharacteristicNotification(nChar, true)
                val cccd = nChar.getDescriptor(CCCD_UUID)
                if (cccd != null) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                        g.writeDescriptor(cccd, BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE)
                    } else {
                        @Suppress("DEPRECATION")
                        cccd.value = BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE
                        @Suppress("DEPRECATION")
                        g.writeDescriptor(cccd)
                    }
                } else {
                    readyLatch.countDown()
                }
            }

            override fun onDescriptorWrite(
                g: BluetoothGatt,
                descriptor: BluetoothGattDescriptor,
                status: Int,
            ) {
                readyLatch.countDown()
            }

            override fun onCharacteristicChanged(
                g: BluetoothGatt,
                characteristic: BluetoothGattCharacteristic,
                value: ByteArray,
            ) {
                appendIncoming(value)
            }

            @Deprecated("Deprecated in API 33")
            override fun onCharacteristicChanged(
                g: BluetoothGatt,
                characteristic: BluetoothGattCharacteristic,
            ) {
                @Suppress("DEPRECATION")
                val bytes = characteristic.value ?: return
                appendIncoming(bytes)
            }

            private fun appendIncoming(bytes: ByteArray) {
                val chunk = String(bytes, StandardCharsets.US_ASCII)
                synchronized(responseLock) {
                    rxBuffer.append(chunk)
                    if (rxBuffer.indexOf(">") >= 0) {
                        cmdLatch?.countDown()
                    }
                }
            }
        }

        fun open(timeoutMs: Long) {
            gatt = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                device.connectGatt(context, false, gattCallback, BluetoothDevice.TRANSPORT_LE)
            } else {
                device.connectGatt(context, false, gattCallback)
            }
            if (!readyLatch.await(timeoutMs, TimeUnit.MILLISECONDS)) {
                close()
                throw IOException("Таймаут подключения BLE GATT")
            }
            if (initError != null || writeChar == null) {
                val err = initError ?: "BLE UART сервис не найден"
                close()
                throw IOException(err)
            }
        }

        override fun sendCommand(cmd: String, timeoutMs: Long): String {
            val g = gatt ?: throw IOException("BLE GATT не открыт")
            val wChar = writeChar ?: throw IOException("BLE write characteristic null")
            val latch = CountDownLatch(1)
            synchronized(responseLock) {
                rxBuffer.setLength(0)
                cmdLatch = latch
            }
            val payload = "$cmd\r".toByteArray(StandardCharsets.US_ASCII)
            val writeType = if ((wChar.properties and BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE) != 0) {
                BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE
            } else {
                BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                g.writeCharacteristic(wChar, payload, writeType)
            } else {
                @Suppress("DEPRECATION")
                wChar.writeType = writeType
                @Suppress("DEPRECATION")
                wChar.value = payload
                @Suppress("DEPRECATION")
                g.writeCharacteristic(wChar)
            }
            latch.await(timeoutMs, TimeUnit.MILLISECONDS)
            synchronized(responseLock) {
                cmdLatch = null
                val out = rxBuffer.toString()
                return if (out.isEmpty()) "TIMEOUT" else out
            }
        }

        override fun close() {
            try {
                gatt?.disconnect()
            } catch (_: Exception) {
            }
            try {
                gatt?.close()
            } catch (_: Exception) {
            }
            gatt = null
        }
    }

    private inner class UsbSerialElmTransport(
        private val usbManager: UsbManager,
        private val device: UsbDevice,
        private val baud: Int,
    ) : ElmTransport {
        private var conn: UsbDeviceConnection? = null
        private var intf: UsbInterface? = null
        private var inEp: UsbEndpoint? = null
        private var outEp: UsbEndpoint? = null

        fun open() {
            val found = findSerialInterface(device)
                ?: throw IOException("USB-устройство не содержит Serial/CDC bulk endpoints")
            val connection = usbManager.openDevice(device)
                ?: throw IOException("Не удалось открыть UsbDeviceConnection")
            val usbIntf = found.first
            if (!connection.claimInterface(usbIntf, true)) {
                connection.close()
                throw IOException("Не удалось захватить USB-интерфейс адаптера")
            }
            conn = connection
            intf = usbIntf
            inEp = found.second.first
            outEp = found.second.second
            configureUsbBridge(connection, device.vendorId, baud)
        }

        private fun configureUsbBridge(c: UsbDeviceConnection, vendorId: Int, baudRate: Int) {
            when (vendorId) {
                0x0403 -> { // FTDI
                    c.controlTransfer(0x40, 0x00, 0x00, 0, null, 0, 500)
                    c.controlTransfer(0x40, 0x03, 0x4138, 0, null, 0, 500) // ~38400
                }
                0x10C4 -> { // CP210x
                    c.controlTransfer(0x41, 0x00, 0x01, 0, null, 0, 500)
                    val baudBytes = byteArrayOf(
                        (baudRate and 0xFF).toByte(),
                        ((baudRate shr 8) and 0xFF).toByte(),
                        ((baudRate shr 16) and 0xFF).toByte(),
                        ((baudRate shr 24) and 0xFF).toByte(),
                    )
                    c.controlTransfer(0x41, 0x1E, 0, 0, baudBytes, baudBytes.size, 500)
                }
                0x1A86 -> { // CH340
                    c.controlTransfer(0x40, 0xA1, 0, 0, null, 0, 500)
                    c.controlTransfer(0x40, 0x9A, 0x1312, 0xCC83, null, 0, 500)
                }
                else -> { // CDC ACM SET_LINE_CODING (38400 8N1)
                    val coding = byteArrayOf(
                        (baudRate and 0xFF).toByte(),
                        ((baudRate shr 8) and 0xFF).toByte(),
                        ((baudRate shr 16) and 0xFF).toByte(),
                        ((baudRate shr 24) and 0xFF).toByte(),
                        0x00, 0x00, 0x08,
                    )
                    c.controlTransfer(0x21, 0x20, 0, 0, coding, coding.size, 500)
                    c.controlTransfer(0x21, 0x22, 0x03, 0, null, 0, 500)
                }
            }
        }

        override fun sendCommand(cmd: String, timeoutMs: Long): String {
            val c = conn ?: throw IOException("USB connection closed")
            val out = outEp ?: throw IOException("USB OUT endpoint null")
            val input = inEp ?: throw IOException("USB IN endpoint null")

            val tx = "$cmd\r".toByteArray(StandardCharsets.US_ASCII)
            val sent = c.bulkTransfer(out, tx, tx.size, 500)
            if (sent < 0) throw IOException("USB write failed")

            val sb = StringBuilder()
            val rx = ByteArray(maxOf(input.maxPacketSize, 64))
            val deadline = SystemClock.elapsedRealtime() + timeoutMs
            while (SystemClock.elapsedRealtime() < deadline) {
                val read = c.bulkTransfer(input, rx, rx.size, 120)
                if (read > 0) {
                    val startIdx = if (device.vendorId == 0x0403 && read >= 2) 2 else 0 // skip FTDI 2-byte status
                    if (read > startIdx) {
                        sb.append(String(rx, startIdx, read - startIdx, StandardCharsets.US_ASCII))
                        if (sb.indexOf(">") >= 0) break
                    }
                }
            }
            return if (sb.isEmpty()) "TIMEOUT" else sb.toString()
        }

        override fun close() {
            try {
                intf?.let { conn?.releaseInterface(it) }
            } catch (_: Exception) {
            }
            try {
                conn?.close()
            } catch (_: Exception) {
            }
            conn = null
            intf = null
        }
    }

    companion object {
        private val SPP_UUID: UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB")
        private val CCCD_UUID: UUID = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb")
        private val BLE_SERVICE_UUIDS = listOf(
            UUID.fromString("0000fff0-0000-1000-8000-00805f9b34fb"),
            UUID.fromString("0000ffe0-0000-1000-8000-00805f9b34fb"),
            UUID.fromString("e7810a71-73ae-499d-8c15-faa9aef0c3f2"),
            UUID.fromString("6e400001-b5a3-f393-e0a9-e50e24dcca9e"),
        )
        private const val ACTION_USB_PERMISSION = "com.moondrive.launcher.USB_OBD_PERMISSION"
        private const val DEFAULT_USB_BAUD = 38400
        private const val COMMAND_TIMEOUT_MS = 1400L
        private const val BLE_CONNECT_TIMEOUT_MS = 10_000L
        private const val POLL_INTERVAL_MS = 650L
    }
}
