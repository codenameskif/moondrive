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
import android.bluetooth.BluetoothStatusCodes
import android.bluetooth.le.BluetoothLeScanner
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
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
import android.os.Handler
import android.os.Looper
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
import java.net.InetSocketAddress
import java.net.Socket
import java.net.SocketTimeoutException
import java.nio.charset.StandardCharsets
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong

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
    private val executorLock = Any()
    private var ioExecutor: ExecutorService? = null
    private var pollScheduler: ScheduledExecutorService? = null
    private val ioLock = Any()

    @Volatile
    private var released = false

    @Volatile
    private var paused = false

    private var pollFuture: ScheduledFuture<*>? = null
    private val pollInFlight = AtomicBoolean(false)
    private val connectionEpoch = AtomicLong(0)
    @Volatile private var transport: ElmTransport? = null
    @Volatile private var pauseClosing = false
    private var pollCycle = 0
    private val linkPacing = ObdLinkPacing()
    @Volatile private var supportedPidPages: Map<Int, Long> = emptyMap()

    @Volatile
    private var prevSpeedKmh: Double? = null

    @Volatile
    private var prevRpm: Double? = null

    @Volatile
    private var latestSpeedKmh: Double? = null

    @Volatile
    private var latestRpm: Double? = null

    @Volatile
    private var latestThrottlePct: Double? = null

    @Volatile
    private var latestCoolantTempC: Double? = null

    @Volatile
    private var latestVoltage12v: Double? = null

    @Volatile
    private var stationarySinceElapsedMs: Long = 0L

    @Volatile
    private var currentPollTier: ObdPollingPolicy.ActivityTier = ObdPollingPolicy.ActivityTier.ACTIVE

    @Volatile
    private var currentPollDelayMs: Long = ObdPollingPolicy.ACTIVE_DELAY_SERIAL_MS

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
    @Volatile private var vinRetryFor: ElmTransport? = null

    @Volatile
    private var lastError: String? = null

    @Volatile
    private var lastTelemetry: JSONObject = JSONObject()

    @Volatile
    private var pendingUsbRequest: PendingUsbConnect? = null

    @Volatile
    private var usbReceiverRegistered = false

    private val mainHandler = Handler(Looper.getMainLooper())
    private val prefs = appContext.getSharedPreferences(PREFS_OBD_NAME, Context.MODE_PRIVATE)
    private val discoveredBleDevices = ConcurrentHashMap<String, DiscoveredBleEntry>()
    private val bleScanning = AtomicBoolean(false)

    @Volatile
    private var lastTargetTransport: String? = prefs.getString(PREF_LAST_TRANSPORT, null)

    @Volatile
    private var lastTargetAddress: String? = prefs.getString(PREF_LAST_ADDRESS, null)

    @Volatile
    private var lastTargetName: String? = prefs.getString(PREF_LAST_NAME, null)

    @Volatile
    private var autoReconnect: Boolean = prefs.getBoolean(PREF_AUTO_RECONNECT, true)

    @Volatile
    private var manualDisconnect: Boolean = prefs.getBoolean(PREF_MANUAL_DISCONNECT, false)

    @Volatile
    private var reconnecting: Boolean = false

    @Volatile
    private var reconnectAttempt: Int = 0

    @Volatile
    private var wasConnectedBeforePause: Boolean = false

    private var reconnectFuture: ScheduledFuture<*>? = null

    @Volatile
    private var bleScanLastError: String? = null

    @Volatile
    private var activeBleScanner: BluetoothLeScanner? = null

    @Volatile
    private var activeBleScanCallback: ScanCallback? = null

    @Volatile
    private var lastBleDispatchAtMs: Long = 0L

    private val bleScanTimeoutRunnable = Runnable {
        stopObdBleScan()
    }

    private data class DiscoveredBleEntry(
        val device: BluetoothDevice,
        val address: String,
        val name: String,
        val rssi: Int,
        val serviceUuids: List<String>,
        val obdLikely: Boolean,
        val bonded: Boolean,
        val deviceType: Int,
        val lastSeenAtMs: Long,
    )

    private data class PendingUsbConnect(
        val deviceName: String,
        val requestId: String?,
        val epoch: Long,
    )

    private class TransportDisconnectedException(
        message: String,
        cause: Throwable? = null,
    ) : IOException(message, cause)

    private sealed class ElmCommandOutcome {
        data class Success(val raw: String) : ElmCommandOutcome()
        data class Timeout(val partialBuffer: String = "") : ElmCommandOutcome()
        data class Disconnected(val reason: String, val code: String = "OBD_DISCONNECTED") : ElmCommandOutcome()
        data class Error(val reason: String, val code: String = "OBD_COMMAND_ERROR") : ElmCommandOutcome()
    }

    private fun ensureExecutorsLocked() {
        val currentIo = ioExecutor
        if (currentIo == null || currentIo.isShutdown || currentIo.isTerminated) {
            ioExecutor = Executors.newSingleThreadExecutor()
        }
        val currentPoll = pollScheduler
        if (currentPoll == null || currentPoll.isShutdown || currentPoll.isTerminated) {
            pollScheduler = Executors.newSingleThreadScheduledExecutor()
        }
    }

    private fun submitIo(task: () -> Unit): Boolean {
        synchronized(executorLock) {
            if (released) return false
            ensureExecutorsLocked()
            val exec = ioExecutor ?: return false
            return try {
                exec.execute {
                    if (!released) task()
                }
                true
            } catch (_: RejectedExecutionException) {
                false
            }
        }
    }

    private val usbPermissionReceiver = object : BroadcastReceiver() {
        override fun onReceive(ctx: Context?, intent: Intent?) {
            if (released || intent?.action != ACTION_USB_PERMISSION) return
            val pending = pendingUsbRequest ?: return
            pendingUsbRequest = null
            if (!currentConnection(pending.epoch)) return

            val granted = intent.getBooleanExtra(UsbManager.EXTRA_PERMISSION_GRANTED, false)
            @Suppress("DEPRECATION")
            val device: UsbDevice? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                intent.getParcelableExtra(UsbManager.EXTRA_DEVICE, UsbDevice::class.java)
            } else {
                intent.getParcelableExtra(UsbManager.EXTRA_DEVICE)
            }

            if (!granted || device == null || device.deviceName != pending.deviceName) {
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

            if (!submitIo { connectUsbInternal(device, pending.requestId, pending.epoch) }) {
                val res = BridgeResult.unavailable(
                    operation = "connectObd:usb-serial",
                    reason = "OBD-II менеджер остановлен",
                    code = "OBD_MANAGER_RELEASED",
                    requestId = pending.requestId,
                )
                systemEventLog.recordFromResult("obd", res)
                eventDispatcher.dispatchOperationResult(res)
            }
        }
    }

    fun start() {
        synchronized(executorLock) {
            released = false
            paused = false
            ensureExecutorsLocked()
        }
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

    // Main-thread lifecycle only. Never keep polling while the Activity is paused.
    private var heldBle: ElmTransport? = null
    private val closeHeldBle = Runnable { finishBlePause() }

    fun finishBlePause() {
        val held = heldBle ?: return
        heldBle = null
        mainHandler.removeCallbacks(closeHeldBle)
        if (paused && transport === held) closePausedTransport()
    }

    fun onHostResume() {
        mainHandler.removeCallbacks(closeHeldBle)
        val held = heldBle
        heldBle = null
        val shouldReconnect: Boolean
        synchronized(executorLock) {
            if (released) return
            paused = false
            ensureExecutorsLocked()
            if (held != null && transport === held && connected && !manualDisconnect) {
                wasConnectedBeforePause = false
                if (!pollInFlight.get() && pollFuture == null) scheduleNextPollLocked(250L)
                return
            }
            shouldReconnect = !pauseClosing && !reconnecting && !connected && autoReconnect && !manualDisconnect &&
                (wasConnectedBeforePause || !lastTargetTransport.isNullOrBlank())
        }
        if (shouldReconnect) {
            if (reconnectAttempt >= MAX_RECONNECT_ATTEMPTS) reconnectAttempt = 0
            wasConnectedBeforePause = false
            scheduleAutoReconnect(immediate = true)
        }
    }

    fun onWakeFromSleep() {
        if (released || paused || pauseClosing || connected || !autoReconnect || manualDisconnect || reconnecting) return
        if (!lastTargetTransport.isNullOrBlank()) {
            reconnectAttempt = 0
            scheduleAutoReconnect(immediate = true)
        }
    }

    fun onHostPause(allowBleGrace: Boolean = false) {
        mainHandler.removeCallbacks(closeHeldBle)
        heldBle = null
        val retain = allowBleGrace && connected && !manualDisconnect && !reconnecting &&
            activeSource == "obd-ble" && protocolName != null && !released && !pauseClosing
        connectionEpoch.incrementAndGet()
        paused = true
        pendingUsbRequest = null
        stopObdBleScanInternal(emitEvent = false)
        val hadSession = connected || transport != null || reconnecting
        if (hadSession) {
            wasConnectedBeforePause = true
        }
        synchronized(executorLock) {
            pollFuture?.cancel(!retain)
            pollFuture = null
            reconnectFuture?.cancel(true)
            reconnectFuture = null
        }
        reconnecting = false
        if (retain && transport != null) {
            heldBle = transport
            if (mainHandler.postDelayed(closeHeldBle, 1800L)) return
            heldBle = null
        }
        closePausedTransport()
    }

    private fun closePausedTransport() {
        val transportToClose = transport
        vinCode = null
        vinRetryFor = null
        connected = false
        activeSource = "disconnected"
        activeAddress = null
        protocolName = null
        baudRate = null
        lastTelemetry = JSONObject()

        // Only close the captured transport, never a subsequently restored session.
        // Delay reconnect while the old transport's blocking read is being cancelled.
        if (transportToClose == null || pauseClosing) return
        pauseClosing = true
        val closeWorker = Thread({
            try {
                runCatching { transportToClose.close() }
                synchronized(ioLock) {
                    if (transport === transportToClose) transport = null
                }
                emitStatusEvent()
                onStateChanged()
            } finally {
                pauseClosing = false
                mainHandler.post { if (!paused && !released) onHostResume() }
            }
        }, "moondrive-obd-pause-close").apply { isDaemon = true }
        try {
            closeWorker.start()
        } catch (_: Exception) {
            pauseClosing = false
            // Do not synchronously wait for the reader on the UI thread.
            submitIo {
                runCatching { transportToClose.close() }
                synchronized(ioLock) { if (transport === transportToClose) transport = null }
            }
        }
    }

    fun release() {
        mainHandler.removeCallbacks(closeHeldBle)
        heldBle = null
        connectionEpoch.incrementAndGet()
        stopObdBleScanInternal(emitEvent = false)
        val ioToStop: ExecutorService?
        val pollToStop: ScheduledExecutorService?
        synchronized(executorLock) {
            released = true
            paused = true
            pollFuture?.cancel(true)
            pollFuture = null
            reconnectFuture?.cancel(true)
            reconnectFuture = null
            ioToStop = ioExecutor
            pollToStop = pollScheduler
            ioExecutor = null
            pollScheduler = null
        }
        reconnecting = false
        pendingUsbRequest = null
        disconnectInternal(emitEvent = false, allowReconnect = false)
        if (usbReceiverRegistered) {
            try {
                appContext.unregisterReceiver(usbPermissionReceiver)
            } catch (_: IllegalArgumentException) {
            }
            usbReceiverRegistered = false
        }
        pollToStop?.shutdownNow()
        ioToStop?.shutdownNow()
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
        put("pollTier", currentPollTier.name.lowercase())
        put("pollIntervalMs", currentPollDelayMs)
        put("reconnecting", reconnecting)
        put("reconnectAttempt", reconnectAttempt)
        put("autoReconnect", autoReconnect)
        if (!lastTargetTransport.isNullOrBlank()) put("lastTransport", lastTargetTransport)
        if (!lastTargetAddress.isNullOrBlank()) put("lastAddress", lastTargetAddress)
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
            if (!com.moondrive.launcher.HardwareHub.reserved(appContext,dev) && findSerialInterface(dev) != null) {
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

        val seenAddresses = HashSet<String>()

        // 2. Discovered BLE devices from recent scanner pass (prioritize OBD-like)
        discoveredBleDevices.values
            .sortedWith(
                compareByDescending<DiscoveredBleEntry> { it.obdLikely }
                    .thenByDescending { it.name.isNotBlank() && !it.name.equals(it.address, ignoreCase = true) }
                    .thenByDescending { it.bonded }
                    .thenByDescending { it.rssi },
            )
            .forEach { entry ->
                val upper = entry.address.uppercase()
                if (seenAddresses.add(upper)) {
                    val tr = if (entry.deviceType == BluetoothDevice.DEVICE_TYPE_CLASSIC) "bt-spp" else "ble"
                    list.put(
                        JSONObject().apply {
                            put("transport", tr)
                            put("addressOrPort", entry.address)
                            put("name", entry.name.ifBlank { entry.address })
                            put("hasPermission", hasBtConnectPermission())
                            put("obdLikely", entry.obdLikely)
                            put("rssi", entry.rssi)
                            put("bonded", entry.bonded)
                        },
                    )
                }
            }

        // 3. Bonded Bluetooth devices (prioritize OBD-like adapters; allow DUAL/UNKNOWN on BLE if OBD-like)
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
                val upper = dev.address.uppercase()
                if (seenAddresses.add(upper)) {
                    val name = try { dev.name ?: dev.address } catch (_: SecurityException) { dev.address }
                    val obdLikely = isObdBtName(name)
                    val isBlePreferred = dev.type == BluetoothDevice.DEVICE_TYPE_LE ||
                        (dev.type == BluetoothDevice.DEVICE_TYPE_DUAL && obdLikely) ||
                        (dev.type == BluetoothDevice.DEVICE_TYPE_UNKNOWN && obdLikely)
                    list.put(
                        JSONObject().apply {
                            put("transport", if (isBlePreferred) "ble" else "bt-spp")
                            put("addressOrPort", dev.address)
                            put("name", name)
                            put("hasPermission", true)
                            put("obdLikely", obdLikely)
                            put("bonded", true)
                        },
                    )
                }
            }
        }

        return list
    }

    @SuppressLint("MissingPermission")
    fun getObdBleScanStateJson(): JSONObject = buildBleScanSnapshotJson()

    @SuppressLint("MissingPermission")
    fun startObdBleScan(): JSONObject {
        if (released) {
            return BridgeResult.unavailable(
                operation = "startObdBleScan",
                reason = "OBD-II менеджер остановлен",
                code = "OBD_MANAGER_RELEASED",
            )
        }
        val hasBleHw = appContext.packageManager.hasSystemFeature(PackageManager.FEATURE_BLUETOOTH_LE)
        if (!hasBleHw) {
            bleScanLastError = "Устройство не поддерживает Bluetooth Low Energy (BLE)"
            dispatchBleScanEvent()
            return BridgeResult.unavailable(
                operation = "startObdBleScan",
                reason = bleScanLastError!!,
                code = "BLE_HARDWARE_UNSUPPORTED",
            )
        }
        if (!hasBtConnectPermission() || !hasBtScanPermission()) {
            bleScanLastError = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                "Нет разрешений Bluetooth (BLUETOOTH_SCAN / BLUETOOTH_CONNECT) для поиска BLE-сканера"
            } else {
                "Нет разрешения на геолокацию/Bluetooth для поиска BLE-устройств"
            }
            dispatchBleScanEvent()
            val res = BridgeResult.rejected(
                operation = "startObdBleScan",
                reason = bleScanLastError!!,
                code = "BLUETOOTH_SCAN_PERMISSION_DENIED",
            )
            systemEventLog.recordFromResult("obd", res)
            return res
        }

        val bm = appContext.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
        val btAdapter = bm?.adapter
        if (btAdapter == null || !btAdapter.isEnabled) {
            bleScanLastError = "Bluetooth выключен — включите Bluetooth на устройстве"
            dispatchBleScanEvent()
            return BridgeResult.unavailable(
                operation = "startObdBleScan",
                reason = bleScanLastError!!,
                code = "BLUETOOTH_DISABLED",
            )
        }
        val scanner = btAdapter.bluetoothLeScanner
        if (scanner == null) {
            bleScanLastError = "BluetoothLeScanner недоступен (проверьте Bluetooth)"
            dispatchBleScanEvent()
            return BridgeResult.unavailable(
                operation = "startObdBleScan",
                reason = bleScanLastError!!,
                code = "BLE_SCANNER_UNAVAILABLE",
            )
        }

        stopObdBleScanInternal(emitEvent = false)
        discoveredBleDevices.clear()
        bleScanLastError = null
        seedBondedAndConnectedBleDevices(bm, btAdapter)

        val callback = object : ScanCallback() {
            override fun onScanResult(callbackType: Int, result: ScanResult) {
                if (released || !bleScanning.get()) return
                handleBleScanResult(result)
            }

            override fun onBatchScanResults(results: MutableList<ScanResult>) {
                if (released || !bleScanning.get()) return
                results.forEach { handleBleScanResult(it) }
            }

            override fun onScanFailed(errorCode: Int) {
                bleScanning.set(false)
                bleScanLastError = "Ошибка BLE-сканирования Android (код $errorCode)"
                systemEventLog.record(
                    level = SystemEventLog.LEVEL_WARN,
                    category = "obd",
                    code = "BLE_SCAN_FAILED",
                    operation = "startObdBleScan",
                    status = BridgeResult.STATUS_ERROR,
                    message = bleScanLastError!!,
                )
                dispatchBleScanEvent()
            }
        }

        val settingsBuilder = ScanSettings.Builder()
            .setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            settingsBuilder.setCallbackType(ScanSettings.CALLBACK_TYPE_ALL_MATCHES)
        }

        return try {
            activeBleScanner = scanner
            activeBleScanCallback = callback
            bleScanning.set(true)
            scanner.startScan(null, settingsBuilder.build(), callback)
            mainHandler.removeCallbacks(bleScanTimeoutRunnable)
            mainHandler.postDelayed(bleScanTimeoutRunnable, BLE_SCAN_DURATION_MS)
            dispatchBleScanEvent(force = true)
            BridgeResult.success(
                operation = "startObdBleScan",
                message = "Поиск BLE-адаптеров ELM327 запущен",
                extra = mapOf("scanning" to true),
            )
        } catch (secEx: SecurityException) {
            bleScanning.set(false)
            activeBleScanCallback = null
            bleScanLastError = secEx.message ?: "Нет разрешения на сканирование BLE"
            dispatchBleScanEvent(force = true)
            BridgeResult.rejected(
                operation = "startObdBleScan",
                reason = bleScanLastError!!,
                code = "BLUETOOTH_SCAN_PERMISSION_DENIED",
            )
        } catch (ex: Exception) {
            bleScanning.set(false)
            activeBleScanCallback = null
            bleScanLastError = ex.message ?: "Не удалось запустить BLE-сканирование"
            dispatchBleScanEvent(force = true)
            BridgeResult.error(
                operation = "startObdBleScan",
                reason = bleScanLastError!!,
                code = "BLE_SCAN_START_ERROR",
            )
        }
    }

    fun stopObdBleScan(): JSONObject {
        stopObdBleScanInternal(emitEvent = true)
        return BridgeResult.success(
            operation = "stopObdBleScan",
            message = "Поиск BLE-адаптеров остановлен",
            extra = mapOf("scanning" to false),
        )
    }

    @SuppressLint("MissingPermission")
    private fun stopObdBleScanInternal(emitEvent: Boolean) {
        mainHandler.removeCallbacks(bleScanTimeoutRunnable)
        val wasScanning = bleScanning.getAndSet(false)
        val scanner = activeBleScanner
        val callback = activeBleScanCallback
        activeBleScanCallback = null
        activeBleScanner = null
        if (scanner != null && callback != null) {
            try {
                if (hasBtScanPermission()) {
                    scanner.stopScan(callback)
                }
            } catch (_: Exception) {
            }
        }
        if (emitEvent && wasScanning) {
            dispatchBleScanEvent(force = true)
        }
    }

    @SuppressLint("MissingPermission")
    private fun seedBondedAndConnectedBleDevices(
        bm: BluetoothManager,
        btAdapter: BluetoothAdapter,
    ) {
        if (!hasBtConnectPermission()) return
        val now = SystemClock.elapsedRealtime()
        try {
            bm.getConnectedDevices(BluetoothProfile.GATT).forEach { dev ->
                val addr = dev.address ?: return@forEach
                val key = addr.uppercase()
                val rawName = try { dev.name.orEmpty().trim() } catch (_: SecurityException) { "" }
                val likely = BleObdProfileSelector.isObdBleLikely(rawName, emptyList())
                val bonded = try { dev.bondState == BluetoothDevice.BOND_BONDED } catch (_: SecurityException) { false }
                discoveredBleDevices[key] = DiscoveredBleEntry(
                    device = dev,
                    address = addr,
                    name = rawName.ifEmpty { addr },
                    rssi = -45,
                    serviceUuids = emptyList(),
                    obdLikely = likely,
                    bonded = bonded,
                    deviceType = dev.type,
                    lastSeenAtMs = now,
                )
            }
        } catch (_: Exception) {
        }

        try {
            btAdapter.bondedDevices?.forEach { dev ->
                val addr = dev.address ?: return@forEach
                val key = addr.uppercase()
                if (discoveredBleDevices.containsKey(key)) return@forEach
                val rawName = try { dev.name.orEmpty().trim() } catch (_: SecurityException) { "" }
                val likely = BleObdProfileSelector.isObdBleLikely(rawName, emptyList())
                val isBleCapable = dev.type == BluetoothDevice.DEVICE_TYPE_LE ||
                    dev.type == BluetoothDevice.DEVICE_TYPE_DUAL ||
                    dev.type == BluetoothDevice.DEVICE_TYPE_UNKNOWN
                if (isBleCapable || likely) {
                    discoveredBleDevices[key] = DiscoveredBleEntry(
                        device = dev,
                        address = addr,
                        name = rawName.ifEmpty { addr },
                        rssi = -60,
                        serviceUuids = emptyList(),
                        obdLikely = likely,
                        bonded = true,
                        deviceType = dev.type,
                        lastSeenAtMs = now,
                    )
                }
            }
        } catch (_: Exception) {
        }
    }

    @SuppressLint("MissingPermission")
    private fun handleBleScanResult(result: ScanResult) {
        val dev = result.device ?: return
        val addr = dev.address ?: return
        val key = addr.uppercase()
        val record = result.scanRecord
        val recordName = record?.deviceName?.trim().orEmpty()
        val cachedName = try { dev.name?.trim().orEmpty() } catch (_: SecurityException) { "" }
        val prev = discoveredBleDevices[key]
        val resolvedName = listOf(recordName, cachedName, prev?.name.orEmpty())
            .firstOrNull { it.isNotBlank() && !it.equals(addr, ignoreCase = true) }
            ?: addr

        val advertisedUuids = record?.serviceUuids
            ?.mapNotNull { it.uuid?.toString()?.lowercase() }
            ?.distinct()
            ?: prev?.serviceUuids
            ?: emptyList()

        val likely = BleObdProfileSelector.isObdBleLikely(resolvedName, advertisedUuids)
        val bonded = try { dev.bondState == BluetoothDevice.BOND_BONDED } catch (_: SecurityException) { prev?.bonded ?: false }
        val devType = try { dev.type } catch (_: SecurityException) { BluetoothDevice.DEVICE_TYPE_LE }

        val isNewOrPromoted = prev == null || (!prev.obdLikely && likely) ||
            (prev.name == prev.address && resolvedName != addr)

        discoveredBleDevices[key] = DiscoveredBleEntry(
            device = dev,
            address = addr,
            name = resolvedName,
            rssi = result.rssi,
            serviceUuids = advertisedUuids,
            obdLikely = likely,
            bonded = bonded,
            deviceType = devType,
            lastSeenAtMs = SystemClock.elapsedRealtime(),
        )

        dispatchBleScanEvent(force = isNewOrPromoted)
    }

    private fun dispatchBleScanEvent(force: Boolean = false) {
        val now = SystemClock.elapsedRealtime()
        if (!force && now - lastBleDispatchAtMs < 350L) return
        lastBleDispatchAtMs = now
        eventDispatcher.dispatch("moondrive:obd_ble_scan", buildBleScanSnapshotJson())
    }

    private fun buildBleScanSnapshotJson(): JSONObject {
        val bm = appContext.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
        val btAdapter = bm?.adapter
        val bleHardware = appContext.packageManager.hasSystemFeature(PackageManager.FEATURE_BLUETOOTH_LE)
        val permissionGranted = hasBtConnectPermission() && hasBtScanPermission()
        val btEnabled = btAdapter?.isEnabled == true

        val devicesArr = JSONArray()
        discoveredBleDevices.values
            .sortedWith(
                compareByDescending<DiscoveredBleEntry> { it.obdLikely }
                    .thenByDescending { it.name.isNotBlank() && !it.name.equals(it.address, ignoreCase = true) }
                    .thenByDescending { it.bonded }
                    .thenByDescending { it.rssi },
            )
            .forEach { entry ->
                val recommendedTransport = if (entry.deviceType == BluetoothDevice.DEVICE_TYPE_CLASSIC) {
                    "bt-spp"
                } else {
                    "ble"
                }
                devicesArr.put(
                    JSONObject().apply {
                        put("address", entry.address)
                        put("name", entry.name)
                        put("rssi", entry.rssi)
                        put("obdLikely", entry.obdLikely)
                        put("bonded", entry.bonded)
                        put("deviceType", entry.deviceType)
                        put("recommendedTransport", recommendedTransport)
                        put("serviceUuids", JSONArray(entry.serviceUuids))
                    },
                )
            }

        return JSONObject().apply {
            put("scanning", bleScanning.get())
            put("devices", devicesArr)
            put("permissionGranted", permissionGranted)
            put("btEnabled", btEnabled)
            put("bleHardware", bleHardware)
            if (bleScanLastError != null) {
                put("error", bleScanLastError)
            } else {
                put("error", JSONObject.NULL)
            }
        }
    }

    fun connect(
        rawTransport: String?,
        addressOrPort: String?,
        requestId: String? = null,
    ): JSONObject {
        manualDisconnect = false
        prefs.edit().putBoolean(PREF_MANUAL_DISCONNECT, false).apply()
        reconnectAttempt = 0
        reconnecting = false
        cancelReconnect()
        return connectWithInternalFlag(rawTransport, addressOrPort, requestId)
    }

    private fun connectWithInternalFlag(
        rawTransport: String?,
        addressOrPort: String?,
        requestId: String? = null,
    ): JSONObject {
        val transportType = rawTransport?.trim()?.lowercase().orEmpty().ifEmpty { "bt-spp" }
        if (released || paused || pauseClosing) {
            val res = BridgeResult.unavailable(
                operation = "connectObd:$transportType",
                reason = "OBD-II менеджер остановлен",
                code = "OBD_MANAGER_RELEASED",
                requestId = requestId,
            )
            systemEventLog.recordFromResult("obd", res)
            return res
        }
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

        val epoch = connectionEpoch.incrementAndGet()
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
                    pendingUsbRequest = PendingUsbConnect(device.deviceName, requestId, epoch)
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
                if (!submitIo { connectUsbInternal(device, requestId, epoch) }) {
                    return BridgeResult.unavailable(
                        operation = "connectObd:usb-serial",
                        reason = "OBD-II менеджер остановлен",
                        code = "OBD_MANAGER_RELEASED",
                        requestId = requestId,
                    )
                }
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
                val device = findBluetoothObdTarget(btAdapter, addressOrPort, preferBle = transportType == "ble")
                if (device == null) {
                    val reason = if (transportType == "ble") {
                        "BLE-адаптер ELM327 не выбран. Откройте поиск BLE-сканера и выберите устройство."
                    } else {
                        "Спаренный адаптер ELM327 не найден. Сначала выполните сопряжение в настройках Bluetooth Android."
                    }
                    val res = BridgeResult.unavailable(
                        operation = "connectObd:$transportType",
                        reason = reason,
                        code = "OBD_DEVICE_NOT_FOUND",
                        requestId = requestId,
                    )
                    systemEventLog.recordFromResult("obd", res)
                    return res
                }

                if (transportType == "ble") {
                    stopObdBleScanInternal(emitEvent = false)
                }

                val submitted = submitIo {
                    if (transportType == "ble") {
                        connectBleInternal(device, requestId, epoch)
                    } else {
                        connectSppInternal(btAdapter, device, requestId, epoch)
                    }
                }
                if (!submitted) {
                    return BridgeResult.unavailable(
                        operation = "connectObd:$transportType",
                        reason = "OBD-II менеджер остановлен",
                        code = "OBD_MANAGER_RELEASED",
                        requestId = requestId,
                    )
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

            "tcp", "wifi" -> {
                val parsedEndpoint = parseTcpHostPort(addressOrPort)
                if (parsedEndpoint == null) {
                    val res = BridgeResult.rejected(
                        operation = "connectObd:tcp",
                        reason = "Некорректный адрес Wi-Fi ELM327. Укажите IP и порт (например 192.168.0.10:35000).",
                        code = "INVALID_OBD_TCP_ADDRESS",
                        requestId = requestId,
                    )
                    systemEventLog.recordFromResult("obd", res)
                    return res
                }
                val (host, port) = parsedEndpoint
                val submitted = submitIo {
                    connectTcpInternal(host, port, requestId, epoch)
                }
                if (!submitted) {
                    return BridgeResult.unavailable(
                        operation = "connectObd:tcp",
                        reason = "OBD-II менеджер остановлен",
                        code = "OBD_MANAGER_RELEASED",
                        requestId = requestId,
                    )
                }
                return if (!requestId.isNullOrBlank()) {
                    BridgeResult.pending(
                        operation = "connectObd:tcp",
                        requestId = requestId,
                        message = "Подключение к Wi-Fi ELM327 ($host:$port)...",
                        extra = mapOf("address" to "$host:$port", "name" to "Wi-Fi ELM327 ($host:$port)"),
                    )
                } else {
                    BridgeResult.success(
                        operation = "connectObd:tcp",
                        message = "Подключение к Wi-Fi ELM327 ($host:$port) запущено",
                        extra = mapOf("address" to "$host:$port", "name" to "Wi-Fi ELM327 ($host:$port)"),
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
        connectionEpoch.incrementAndGet()
        manualDisconnect = true
        prefs.edit().putBoolean(PREF_MANUAL_DISCONNECT, true).apply()
        reconnecting = false
        reconnectAttempt = 0
        wasConnectedBeforePause = false
        cancelReconnect()
        disconnectInternal(emitEvent = true, allowReconnect = false)
        return BridgeResult.success(
            operation = "disconnectObd",
            message = "Адаптер OBD-II отключён",
        )
    }

    fun setAutoReconnect(enabled: Boolean): JSONObject {
        autoReconnect = enabled
        prefs.edit().putBoolean(PREF_AUTO_RECONNECT, enabled).apply()
        if (!enabled) {
            reconnecting = false
            reconnectAttempt = 0
            cancelReconnect()
        } else if (!connected && !manualDisconnect && !lastTargetTransport.isNullOrBlank() && !paused && !released) {
            scheduleAutoReconnect(immediate = true)
        }
        emitStatusEvent()
        onStateChanged()
        return BridgeResult.success(
            operation = "setObdAutoReconnect",
            message = if (enabled) "Авто-реконнект OBD-II включён" else "Авто-реконнект OBD-II отключён",
            extra = mapOf("autoReconnect" to enabled),
        )
    }

    fun triggerAutoReconnect(): JSONObject {
        val targetTr = lastTargetTransport
        if (targetTr.isNullOrBlank()) {
            return BridgeResult.unavailable(
                operation = "triggerObdReconnect",
                reason = "Нет сохранённого OBD-II адаптера",
                code = "NO_SAVED_OBD_ADAPTER",
            )
        }
        manualDisconnect = false
        prefs.edit().putBoolean(PREF_MANUAL_DISCONNECT, false).apply()
        reconnectAttempt = 0
        scheduleAutoReconnect(immediate = true)
        return BridgeResult.success(
            operation = "triggerObdReconnect",
            message = "Запущено переподключение к ${lastTargetName ?: targetTr}",
            extra = mapOf("transport" to targetTr, "address" to (lastTargetAddress ?: "auto")),
        )
    }

    private fun sendCommandOutcome(
        command: String?,
        timeoutMs: Long = COMMAND_TIMEOUT_MS,
    ): ElmCommandOutcome {
        val cleanCmd = command?.trim()?.uppercase().orEmpty()
        if (cleanCmd.isEmpty()) {
            return ElmCommandOutcome.Error("Пустая команда OBD-II", "EMPTY_OBD_CMD")
        }
        val activeTransport = transport
        if (released || !connected || activeTransport == null) {
            return ElmCommandOutcome.Disconnected("Адаптер ELM327 не подключён", "NOT_CONNECTED")
        }

        val outcome = synchronized(ioLock) {
            val current = transport
            if (released || paused || !connected || current == null || current !== activeTransport) {
                ElmCommandOutcome.Disconnected("Адаптер ELM327 не подключён", "NOT_CONNECTED")
            } else {
                try {
                    current.sendCommand(cleanCmd, timeoutMs)
                } catch (ex: TransportDisconnectedException) {
                    ElmCommandOutcome.Disconnected(
                        reason = ex.message ?: "Соединение с адаптером разорвано",
                        code = "OBD_DISCONNECTED",
                    )
                } catch (ex: IOException) {
                    ElmCommandOutcome.Disconnected(
                        reason = ex.message ?: "Ошибка ввода-вывода OBD-II",
                        code = "OBD_IO_DISCONNECTED",
                    )
                } catch (ex: Exception) {
                    ElmCommandOutcome.Error(
                        reason = ex.message ?: "Ошибка выполнения команды OBD-II",
                        code = "OBD_COMMAND_ERROR",
                    )
                }
            }
        }

        if (outcome is ElmCommandOutcome.Disconnected && transport === activeTransport && !paused && !pauseClosing) {
            lastError = outcome.reason
            disconnectInternal(emitEvent = true, allowReconnect = !manualDisconnect, expectedTransport = activeTransport)
        } else if (outcome is ElmCommandOutcome.Error && transport === activeTransport) {
            lastError = outcome.reason
        }
        return outcome
    }

    fun sendObdRawSync(command: String?): String {
        val raw = command?.trim().orEmpty()
        if (raw.isEmpty()) return "ERROR"
        val allowedCmd = ObdCommandPolicy.normalizeAllowed(raw)
        if (allowedCmd == null) {
            systemEventLog.record(
                level = SystemEventLog.LEVEL_WARN,
                category = "obd",
                code = "OBD_COMMAND_NOT_ALLOWED",
                operation = "sendObdRaw",
                status = BridgeResult.STATUS_REJECTED,
                message = "Отклонена недопустимая OBD-II команда",
                details = JSONObject().put("commandPreview", raw.replace(Regex("[\\r\\n]+"), " ").take(24)),
            )
            return "REJECTED"
        }
        return when (val outcome = sendCommandOutcome(allowedCmd)) {
            is ElmCommandOutcome.Success -> outcome.raw
            is ElmCommandOutcome.Timeout -> "TIMEOUT"
            is ElmCommandOutcome.Disconnected -> "NOT_CONNECTED"
            is ElmCommandOutcome.Error -> "ERROR"
        }
    }

    fun sendObdRawAsync(command: String?, requestId: String?): JSONObject {
        val raw = command?.trim().orEmpty()
        if (raw.isEmpty()) {
            return BridgeResult.rejected(
                operation = "sendObdRaw",
                reason = "Пустая команда OBD-II",
                code = "EMPTY_OBD_CMD",
                requestId = requestId,
            )
        }
        val cleanCmd = ObdCommandPolicy.normalizeAllowed(raw)
        if (cleanCmd == null) {
            val rejected = BridgeResult.rejected(
                operation = "sendObdRaw",
                reason = "Команда OBD-II не входит в allowlist разрешённых команд",
                code = "OBD_COMMAND_NOT_ALLOWED",
                extra = mapOf("commandPreview" to raw.replace(Regex("[\\r\\n]+"), " ").take(24)),
                requestId = requestId,
            )
            systemEventLog.recordFromResult("obd", rejected)
            return rejected
        }
        if (released) {
            return BridgeResult.unavailable(
                operation = "sendObdRaw",
                reason = "OBD-II менеджер остановлен",
                code = "OBD_MANAGER_RELEASED",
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
        val submitted = submitIo {
            val result = when (val outcome = sendCommandOutcome(cleanCmd)) {
                is ElmCommandOutcome.Success -> BridgeResult.success(
                    operation = "sendObdRaw",
                    message = "$cleanCmd -> ${outcome.raw}",
                    extra = mapOf("command" to cleanCmd, "response" to outcome.raw),
                    requestId = requestId,
                )
                is ElmCommandOutcome.Timeout -> BridgeResult.error(
                    operation = "sendObdRaw",
                    reason = "Таймаут ответа на $cleanCmd",
                    code = "OBD_TIMEOUT",
                    extra = mapOf("command" to cleanCmd, "partial" to outcome.partialBuffer),
                    requestId = requestId,
                )
                is ElmCommandOutcome.Disconnected -> BridgeResult.unavailable(
                    operation = "sendObdRaw",
                    reason = outcome.reason,
                    code = outcome.code,
                    extra = mapOf("command" to cleanCmd),
                    requestId = requestId,
                )
                is ElmCommandOutcome.Error -> BridgeResult.error(
                    operation = "sendObdRaw",
                    reason = outcome.reason,
                    code = outcome.code,
                    extra = mapOf("command" to cleanCmd),
                    requestId = requestId,
                )
            }
            eventDispatcher.dispatchOperationResult(result)
        }
        if (!submitted) {
            return BridgeResult.unavailable(
                operation = "sendObdRaw",
                reason = "OBD-II менеджер остановлен",
                code = "OBD_MANAGER_RELEASED",
                requestId = requestId,
            )
        }
        return BridgeResult.pending(
            operation = "sendObdRaw",
            requestId = requestId,
            message = "Отправка $cleanCmd в ELM327...",
            extra = mapOf("command" to cleanCmd),
        )
    }

    private fun currentConnection(epoch: Long): Boolean =
        connectionEpoch.get() == epoch && !released && !paused && !pauseClosing && !manualDisconnect

    private fun rejectStaleConnection(operation: String, requestId: String?) {
        if (!requestId.isNullOrBlank()) eventDispatcher.dispatchOperationResult(
            BridgeResult.rejected(operation, "Сеанс подключения завершён", "OBD_SESSION_EXPIRED", requestId = requestId)
        )
    }

    @SuppressLint("MissingPermission")
    private fun connectSppInternal(
        btAdapter: BluetoothAdapter,
        device: BluetoothDevice,
        requestId: String?,
        epoch: Long,
    ) {
        if (!currentConnection(epoch)) { rejectStaleConnection("connectObd:bt-spp", requestId); return }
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
                epoch = epoch,
            )
        } catch (ex: Exception) {
            if (!currentConnection(epoch)) { rejectStaleConnection("connectObd:bt-spp", requestId); return }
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
            if (reconnecting && !connected) scheduleAutoReconnect()
        }
    }

    @SuppressLint("MissingPermission")
    private fun connectBleInternal(device: BluetoothDevice, requestId: String?, epoch: Long) {
        if (!currentConnection(epoch)) { rejectStaleConnection("connectObd:ble", requestId); return }
        disconnectInternal(emitEvent = false)
        stopObdBleScanInternal(emitEvent = false)
        val bm = appContext.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
        try {
            if (bm?.adapter?.isDiscovering == true) bm.adapter?.cancelDiscovery()
        } catch (_: SecurityException) {
        }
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
                epoch = epoch,
            )
        } catch (ex: Exception) {
            if (!currentConnection(epoch)) { rejectStaleConnection("connectObd:ble", requestId); return }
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
            if (reconnecting && !connected) scheduleAutoReconnect()
        }
    }

    private fun parseTcpHostPort(raw: String?): Pair<String, Int>? =
        ObdProtocolParser.parseTcpHostPort(raw)

    private fun connectTcpInternal(host: String, port: Int, requestId: String?, epoch: Long) {
        if (!currentConnection(epoch)) { rejectStaleConnection("connectObd:tcp", requestId); return }
        disconnectInternal(emitEvent = false)
        val endpointLabel = "$host:$port"
        try {
            val socket = Socket()
            socket.tcpNoDelay = true
            socket.soTimeout = COMMAND_TIMEOUT_MS.toInt()
            socket.connect(InetSocketAddress(host, port), TCP_CONNECT_TIMEOUT_MS)

            val tcpTransport = TcpSocketTransport(socket)
            finishConnectionSetup(
                newTransport = tcpTransport,
                source = "obd-wifi",
                address = endpointLabel,
                name = "Wi-Fi ELM327 ($endpointLabel)",
                baud = null,
                requestId = requestId,
                opName = "connectObd:tcp",
                epoch = epoch,
            )
        } catch (ex: Exception) {
            if (!currentConnection(epoch)) { rejectStaleConnection("connectObd:tcp", requestId); return }
            val res = BridgeResult.error(
                operation = "connectObd:tcp",
                reason = ex.message ?: "Не удалось подключиться по Wi-Fi TCP к $endpointLabel",
                code = "OBD_TCP_CONNECT_FAILED",
                extra = mapOf("address" to endpointLabel, "name" to "Wi-Fi ELM327 ($endpointLabel)"),
                requestId = requestId,
            )
            lastError = res.optString("reason")
            systemEventLog.recordFromResult("obd", res)
            eventDispatcher.dispatchOperationResult(res)
            emitStatusEvent()
            onStateChanged()
            if (reconnecting && !connected) scheduleAutoReconnect()
        }
    }

    private fun connectUsbInternal(device: UsbDevice, requestId: String?, epoch: Long) {
        if (!currentConnection(epoch)) { rejectStaleConnection("connectObd:usb-serial", requestId); return }
        disconnectInternal(emitEvent = false)
        val usbManager = appContext.getSystemService(Context.USB_SERVICE) as? UsbManager
        if (com.moondrive.launcher.HardwareHub.reserved(appContext,device)) {
            rejectStaleConnection("connectObd:usb-serial", requestId)
            return
        }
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
                epoch = epoch,
            )
        } catch (ex: Exception) {
            if (!currentConnection(epoch)) { rejectStaleConnection("connectObd:usb-serial", requestId); return }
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
            if (reconnecting && !connected) scheduleAutoReconnect()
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
        epoch: Long,
    ) {
        if (!currentConnection(epoch)) {
            newTransport.close()
            throw TransportDisconnectedException("OBD-II менеджер остановлен")
        }
        synchronized(ioLock) {
            if (!currentConnection(epoch)) {
                newTransport.close()
                throw TransportDisconnectedException("OBD session superseded")
            }
            vinCode = null
            vinRetryFor = null
            protocolName = null
            transport = newTransport
            connected = true
            activeSource = source
            activeAddress = address
            adapterName = name
            baudRate = baud
            lastError = null
        }
        val persistedTransport = when (source) {
            "obd-ble" -> "ble"
            "obd-serial" -> "usb-serial"
            "obd-wifi" -> "tcp"
            else -> "bt-spp"
        }
        lastTargetTransport = persistedTransport
        lastTargetAddress = address
        lastTargetName = name
        prefs.edit()
            .putString(PREF_LAST_TRANSPORT, persistedTransport)
            .putString(PREF_LAST_ADDRESS, address)
            .putString(PREF_LAST_NAME, name)
            .apply()
        resetAdaptivePollingState(source == "obd-ble")

        try {
            // Initialize ELM327 adapter AT commands (ATZ takes up to 1.5–4s on ELM327 clones)
            val atzOutcome = sendCommandOutcome("ATZ", INIT_ATZ_TIMEOUT_MS)
            if (atzOutcome is ElmCommandOutcome.Disconnected) {
                throw TransportDisconnectedException(atzOutcome.reason)
            }
            try {
                Thread.sleep(150)
            } catch (_: InterruptedException) {
                Thread.currentThread().interrupt()
            }

            listOf("ATE0", "ATL0", "ATS0", "ATSP0").forEach { initCmd ->
                val out = sendCommandOutcome(initCmd, INIT_CMD_TIMEOUT_MS)
                if (out is ElmCommandOutcome.Disconnected) {
                    throw TransportDisconnectedException(out.reason)
                }
            }

            // Wake / bind ECU protocol cleanly (timeout is non-fatal when ignition is off)
            val probe0100 = sendCommandOutcome("0100", INIT_PID0100_TIMEOUT_MS)
            if (probe0100 is ElmCommandOutcome.Disconnected) {
                throw TransportDisconnectedException(probe0100.reason)
            }

            val pages = mutableMapOf<Int, Long>()
            val page0 = (probe0100 as? ElmCommandOutcome.Success)?.raw?.let { ObdPidSupport.parsePage(it, 0) }
            if (page0 != null) {
                pages[0] = page0
                for (page in listOf(0x20, 0x40)) {
                    if (((pages[page-0x20] ?: 0L) and 1L) == 0L) break
                    if (!currentConnection(epoch) || transport !== newTransport) throw TransportDisconnectedException("OBD session superseded")
                    val cmd = "01" + page.toString(16).padStart(2, '0').uppercase()
                    val result = sendCommandOutcome(cmd, INIT_CMD_TIMEOUT_MS)
                    if (result is ElmCommandOutcome.Disconnected) throw TransportDisconnectedException(result.reason)
                    val mask = (result as? ElmCommandOutcome.Success)?.raw?.let { ObdPidSupport.parsePage(it, page) } ?: break
                    pages[page] = mask
                }
            }

            val atdpOutcome = sendCommandOutcome("ATDP", INIT_CMD_TIMEOUT_MS)
            if (atdpOutcome is ElmCommandOutcome.Disconnected) {
                throw TransportDisconnectedException(atdpOutcome.reason)
            }
            val cleanProto = (atdpOutcome as? ElmCommandOutcome.Success)?.raw
                ?.replace(">", "")
                ?.replace("AUTO,", "")
                ?.trim()
                ?.takeIf { it.isNotEmpty() && !it.contains("ERROR") && !it.contains("?") }
                ?: "OBD-II Auto"

            val vinOutcome = sendCommandOutcome("0902", INIT_VIN_TIMEOUT_MS)
            if (vinOutcome is ElmCommandOutcome.Disconnected) {
                throw TransportDisconnectedException(vinOutcome.reason)
            }
            val parsedVin = (vinOutcome as? ElmCommandOutcome.Success)?.raw?.let { parseVin(it) }.orEmpty()

            if (!currentConnection(epoch) || transport !== newTransport) throw TransportDisconnectedException("OBD session superseded")
            supportedPidPages = pages.toMap()
            reconnecting = false
            reconnectAttempt = 0
            wasConnectedBeforePause = false
            cancelReconnect()
            protocolName = cleanProto
            vinCode = parsedVin.ifEmpty { null }
            if (parsedVin.isEmpty()) vinRetryFor = newTransport

            val atzRx = (atzOutcome as? ElmCommandOutcome.Success)?.raw
                ?.replace(">", "")
                ?.trim()
                ?.ifEmpty { "ELM327 OK" }
                ?: "ELM327 OK"

            val initSummary = JSONObject().apply {
                put("connected", true)
                put("source", source)
                put("adapterName", name)
                put("protocol", cleanProto)
                if (baud != null) put("baudRate", baud)
                if (parsedVin.isNotEmpty()) put("vin", parsedVin)
                put("tx", "ATZ / ATE0 / ATL0 / ATS0 / ATSP0 / 0100 / ATDP / 0902")
                put("vinChecked", true)
                val vinError = when (vinOutcome) {
                    is ElmCommandOutcome.Timeout -> "0902 TIMEOUT"
                    is ElmCommandOutcome.Error -> "0902 ERROR"
                    is ElmCommandOutcome.Success -> if (vinOutcome.raw.contains("CAN ERROR", ignoreCase = true)) "0902 CAN ERROR" else null
                    is ElmCommandOutcome.Disconnected -> null
                }
                if (vinError != null) put("pollErrors", org.json.JSONArray().put(vinError))
                put("rx", atzRx)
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
        } catch (ex: Exception) {
            disconnectInternal(emitEvent = false, expectedTransport = newTransport)
            throw ex
        }
    }

    private fun resetAdaptivePollingState(isBle: Boolean) {
        pollCycle = 0
        linkPacing.reset()
        prevSpeedKmh = null
        prevRpm = null
        latestSpeedKmh = null
        latestRpm = null
        latestThrottlePct = null
        latestCoolantTempC = null
        latestVoltage12v = null
        stationarySinceElapsedMs = 0L
        currentPollTier = ObdPollingPolicy.ActivityTier.ACTIVE
        currentPollDelayMs = if (isBle) {
            ObdPollingPolicy.ACTIVE_DELAY_BLE_MS
        } else {
            ObdPollingPolicy.ACTIVE_DELAY_SERIAL_MS
        }
    }

    private fun startPollLoop() {
        synchronized(executorLock) {
            pollFuture?.cancel(true)
            pollFuture = null
            if (released || paused || !connected) return
            ensureExecutorsLocked()
            pollCycle = 0
            scheduleNextPollLocked(250L)
        }
    }

    private fun scheduleNextPollLocked(delayMs: Long) {
        if (released || paused || !connected) {
            pollFuture = null
            return
        }
        val scheduler = pollScheduler ?: return
        pollFuture = try {
            scheduler.schedule(
                { pollOnce() },
                delayMs.coerceAtLeast(200L),
                TimeUnit.MILLISECONDS,
            )
        } catch (_: RejectedExecutionException) {
            null
        }
    }

    private fun pollOnce() {
        if (released || paused || !connected || transport == null) return
        val pollingTransport = transport ?: return
        if (!pollInFlight.compareAndSet(false, true)) return
        var nextDelayMs = currentPollDelayMs
        try {
            if (released || paused || !connected || transport == null) return
            val isBle = activeSource == "obd-ble"
            val nowElapsed = SystemClock.elapsedRealtime()
            val stationaryDur = if (stationarySinceElapsedMs > 0L) {
                (nowElapsed - stationarySinceElapsedMs).coerceAtLeast(0L)
            } else {
                0L
            }
            val currentPlan = ObdPollingPolicy.computePlan(
                ObdPollingPolicy.PollInput(
                    speedKmh = latestSpeedKmh,
                    rpm = latestRpm,
                    throttlePct = latestThrottlePct,
                    prevSpeedKmh = prevSpeedKmh,
                    prevRpm = prevRpm,
                    coolantTempC = latestCoolantTempC,
                    voltage12v = latestVoltage12v,
                    stationaryDurationMs = stationaryDur,
                    isBleTransport = isBle,
                    cycle = pollCycle,
                ),
            )
            currentPollTier = currentPlan.tier
            nextDelayMs = currentPlan.nextDelayMs

            val pids = JSONObject()
            val telemetry = JSONObject()
            val txParts = mutableListOf<String>()
            val rxParts = mutableListOf<String>()
            var transportLost = false
            var failedCommands = 0
            val pollErrors = mutableListOf<String>()
            fun failure(cmd: String, reason: String) {
                pollErrors.add("$cmd $reason")
                failedCommands++
            }

            fun queryPid(cmd: String, key: String, prefix: String, decoder: (List<Int>) -> Double?) {
                if (released || paused || !connected || transportLost || transport !== pollingTransport) return
                if (!ObdPidSupport.permits(supportedPidPages, cmd) || !linkPacing.allow(cmd,SystemClock.elapsedRealtime())) return
                txParts.add(cmd)
                when (val outcome = sendCommandOutcome(cmd)) {
                    is ElmCommandOutcome.Success -> {
                        if (outcome.raw.contains("CAN ERROR", ignoreCase = true)) failure(cmd, "CAN ERROR")
                        val bytes = parseHexBytes(outcome.raw, prefix)
                        linkPacing.observePid(cmd,bytes!=null,key !in setOf("spd","rpm","tmp","thr") && Regex("NO\\s*DATA",RegexOption.IGNORE_CASE).containsMatchIn(outcome.raw),SystemClock.elapsedRealtime())
                        if (bytes != null) {
                            val value = decoder(bytes)
                            if (value != null && !value.isNaN() && !value.isInfinite()) {
                                pids.put(key, value)
                                rxParts.add("$key=$value")
                                when (key) {
                                    "spd" -> {
                                        prevSpeedKmh = latestSpeedKmh
                                        latestSpeedKmh = value
                                        telemetry.put("speedKmh", value.toInt())
                                    }
                                    "rpm" -> {
                                        prevRpm = latestRpm
                                        latestRpm = value
                                        telemetry.put("rpm", value.toInt())
                                    }
                                    "tmp" -> {
                                        latestCoolantTempC = value
                                        telemetry.put("coolantTempC", value.toInt())
                                    }
                                    "thr" -> {
                                        latestThrottlePct = value
                                    }
                                    "out" -> telemetry.put("outsideTempC", value.toInt())
                                }
                            }
                        }
                    }
                    is ElmCommandOutcome.Disconnected -> {
                        transportLost = true
                    }
                    is ElmCommandOutcome.Timeout -> failure(cmd, "TIMEOUT")
                    is ElmCommandOutcome.Error -> failure(cmd, "ERROR")
                }
            }

            // Основные wake-up PID'ы: скорость + обороты, чтобы при начале движения/газе сразу проснуться
            queryPid("010D", "spd", "410D") { b -> b.getOrNull(0)?.toDouble() }
            queryPid("010C", "rpm", "410C") { b ->
                if (b.size >= 2) ((b[0] * 256.0 + b[1]) / 4.0) else null
            }

            if (currentPlan.queryCoolant) {
                queryPid("0105", "tmp", "4105") { b -> b.getOrNull(0)?.let { it - 40.0 } }
            }
            if (currentPlan.queryThrottle) {
                queryPid("0111", "thr", "4111") { b -> b.getOrNull(0)?.let { (it * 100.0) / 255.0 } }
            }

            // Напряжение АКБ (ATRV) по адаптивному плану
            if (currentPlan.queryVoltage && !released && !paused && connected && !transportLost) {
                txParts.add("ATRV")
                when (val voltOutcome = sendCommandOutcome("ATRV")) {
                    is ElmCommandOutcome.Success -> {
                        val voltMatch = Regex("(\\d+(?:\\.\\d+)?)\\s*V", RegexOption.IGNORE_CASE).find(voltOutcome.raw)
                        if (voltMatch != null) {
                            val volt = voltMatch.groupValues[1].toDoubleOrNull()
                            if (volt != null) {
                                latestVoltage12v = volt
                                pids.put("volt", volt)
                                telemetry.put("voltage12v", volt)
                                rxParts.add("volt=${volt}V")
                            }
                        }
                    }
                    is ElmCommandOutcome.Disconnected -> {
                        transportLost = true
                    }
                    is ElmCommandOutcome.Timeout -> failure("ATRV", "TIMEOUT")
                    is ElmCommandOutcome.Error -> failure("ATRV", "ERROR")
                }
            }

            // Медленные PID'ы с адаптивным прореживанием (на BLE — по одному за редкий цикл)
            for (slowKey in linkPacing.pickSlow(currentPlan.slowPidKeys)) {
                if (transportLost || released || paused || !connected) break
                when (slowKey) {
                    "load" -> queryPid("0104", "load", "4104") { b -> b.getOrNull(0)?.let { (it * 100.0) / 255.0 } }
                    "iat" -> queryPid("010F", "iat", "410F") { b -> b.getOrNull(0)?.let { it - 40.0 } }
                    "fuel" -> queryPid("012F", "fuel", "412F") { b -> b.getOrNull(0)?.let { (it * 100.0) / 255.0 } }
                    "out" -> queryPid("0146", "out", "4146") { b -> b.getOrNull(0)?.let { it - 40.0 } }
                    "oil" -> queryPid("015C", "oil", "415C") { b -> b.getOrNull(0)?.let { it - 40.0 } }
                    "stft" -> queryPid("0106", "stft", "4106") { b -> b.getOrNull(0)?.let { ((it-128.0)*100.0)/128.0 } }
                    "ltft" -> queryPid("0107", "ltft", "4107") { b -> b.getOrNull(0)?.let { ((it-128.0)*100.0)/128.0 } }
                    "adv" -> queryPid("010E", "adv", "410E") { b -> b.getOrNull(0)?.let { it / 2.0 - 64.0 } }
                    "baro" -> queryPid("0133", "baro", "4133") { b -> b.getOrNull(0)?.toDouble() }
                    "map" -> queryPid("010B", "map", "410B") { b -> b.getOrNull(0)?.toDouble() }
                    "fuelRate" -> queryPid("015E", "fuelRate", "415E") { b -> if (b.size >= 2) (b[0]*256+b[1])*0.05 else null }
                    "maf" -> queryPid("0110", "maf", "4110") { b ->
                        if (b.size >= 2) ((b[0] * 256.0 + b[1]) / 100.0) else null
                    }
                }
            }

            if (transportLost || released || paused || !connected) return
            // Retry once after initial polling, only at rest. Do not delay driving telemetry.
            var vinRetried = false
            if (pollCycle >= 1 && vinRetryFor === pollingTransport && transport === pollingTransport &&
                failedCommands == 0 && pids.optDouble("spd", Double.NaN) == 0.0 && pids.has("rpm")) {
                vinRetryFor = null
                vinRetried = true
                txParts.add("0902")
                val retry = sendCommandOutcome("0902", INIT_VIN_TIMEOUT_MS)
                if (paused || released || !connected || transport !== pollingTransport) return
                when (retry) {
                    is ElmCommandOutcome.Success -> {
                        if (retry.raw.contains("CAN ERROR", ignoreCase = true)) failure("0902", "CAN ERROR")
                        vinCode = parseVin(retry.raw).ifEmpty { null }
                    }
                    is ElmCommandOutcome.Timeout -> failure("0902", "TIMEOUT")
                    is ElmCommandOutcome.Error -> failure("0902", "ERROR")
                    is ElmCommandOutcome.Disconnected -> return
                }
                rxParts.add(if (vinCode == null) "vin=unavailable" else "vin=received")
            }
            pollCycle++

            // Обновляем длительность неподвижности на основе свежих значений
            val afterElapsed = SystemClock.elapsedRealtime()
            val stationaryNow = ObdPollingPolicy.isVehicleStationary(
                speedKmh = latestSpeedKmh,
                rpm = latestRpm,
                throttlePct = latestThrottlePct,
            )
            if (stationaryNow) {
                if (stationarySinceElapsedMs == 0L) {
                    stationarySinceElapsedMs = afterElapsed
                }
            } else {
                stationarySinceElapsedMs = 0L
            }
            val updatedStationaryDur = if (stationarySinceElapsedMs > 0L) {
                (afterElapsed - stationarySinceElapsedMs).coerceAtLeast(0L)
            } else {
                0L
            }
            val nextPlan = ObdPollingPolicy.computePlan(
                ObdPollingPolicy.PollInput(
                    speedKmh = latestSpeedKmh,
                    rpm = latestRpm,
                    throttlePct = latestThrottlePct,
                    prevSpeedKmh = prevSpeedKmh,
                    prevRpm = prevRpm,
                    coolantTempC = latestCoolantTempC,
                    voltage12v = latestVoltage12v,
                    stationaryDurationMs = updatedStationaryDur,
                    isBleTransport = isBle,
                    cycle = pollCycle,
                ),
            )
            currentPollTier = nextPlan.tier
            linkPacing.observeCycle(failedCommands,afterElapsed-nowElapsed)
            nextDelayMs = linkPacing.delay(nextPlan.nextDelayMs)
            currentPollDelayMs = nextDelayMs

            val maf = pids.optDouble("maf", Double.NaN)
            val spd = pids.optDouble("spd", Double.NaN)
            val fuelRate = pids.optDouble("fuelRate", Double.NaN)
            if (fuelRate.isFinite() && spd.isFinite() && spd >= 5.0) {
                pids.put("cons", Math.round(fuelRate/spd*1000.0)/10.0)
            } else if (!maf.isNaN() && !spd.isNaN() && spd >= 5.0) {
                val cons = (((maf * 3600.0) / (14.7 * 745.0) / spd) * 100.0)
                pids.put("cons", Math.round(cons * 10.0) / 10.0)
            }

            if (paused || released || transport !== pollingTransport || !connected) return
            if (telemetry.length() > 0) {
                val merged = JSONObject(lastTelemetry.toString())
                val keys = telemetry.keys()
                while (keys.hasNext()) {
                    val k = keys.next()
                    merged.put(k, telemetry.get(k))
                }
                lastTelemetry = merged
            }

            if (pids.length() > 0 || telemetry.length() > 0 || pollErrors.isNotEmpty()) {
                val payload = JSONObject().apply {
                    put("connected", true)
                    put("source", activeSource)
                    if (adapterName != null) put("adapterName", adapterName)
                    if (protocolName != null) put("protocol", protocolName)
                    if (baudRate != null) put("baudRate", baudRate)
                    if (vinCode != null) put("vin", vinCode)
                    if (vinRetried) put("vinChecked", true)
                    if (pollErrors.isNotEmpty()) put("pollErrors", org.json.JSONArray(pollErrors))
                    put("pollTier", nextPlan.tier.name.lowercase())
                    put("pollIntervalMs", nextDelayMs)
                    put("pids", pids)
                    put("telemetry", telemetry)
                    put("tx", txParts.joinToString(" / "))
                    put("rx", rxParts.joinToString(" · "))
                }
                eventDispatcher.dispatch("moondrive:obd", payload)
            }
        } catch (ex: Exception) {
            if (paused || released || transport !== pollingTransport) return
            lastError = ex.message ?: "Потеряна связь с ELM327"
            systemEventLog.record(
                level = SystemEventLog.LEVEL_WARN,
                category = "obd",
                code = "OBD_POLL_ERROR",
                operation = "pollOnce",
                status = BridgeResult.STATUS_ERROR,
                message = lastError!!,
            )
            disconnectInternal(emitEvent = true, allowReconnect = !manualDisconnect, expectedTransport = pollingTransport)
        } finally {
            synchronized(executorLock) {
                pollInFlight.set(false)
                if (!released && !paused && connected && transport != null) {
                    scheduleNextPollLocked(if (transport === pollingTransport) nextDelayMs else 250L)
                }
            }
        }
    }

    private fun cancelReconnect() {
        synchronized(executorLock) {
            reconnectFuture?.cancel(true)
            reconnectFuture = null
        }
    }

    private fun scheduleAutoReconnect(immediate: Boolean = false) {
        synchronized(executorLock) {
            val targetTransport = lastTargetTransport
            if (released || paused || pauseClosing || connected || manualDisconnect || !autoReconnect || targetTransport.isNullOrBlank()) return
            if (reconnectFuture?.isDone == false && reconnectFuture?.isCancelled == false) return
            if (reconnectAttempt >= MAX_RECONNECT_ATTEMPTS) {
                reconnecting = false
            } else {
                val delayMs = if (immediate) 600L else RECONNECT_BACKOFF_MS[minOf(reconnectAttempt, RECONNECT_BACKOFF_MS.lastIndex)]
                ensureExecutorsLocked()
                val scheduler = pollScheduler ?: return
                reconnectAttempt += 1
                reconnecting = true
                reconnectFuture = try {
                    scheduler.schedule({
                        synchronized(executorLock) { reconnectFuture = null }
                        if (!released && !paused && !pauseClosing && !manualDisconnect && autoReconnect && !connected) {
                            val result = connectWithInternalFlag(targetTransport, lastTargetAddress ?: "auto", null)
                            if (result.optString("status") != BridgeResult.STATUS_SUCCESS) {
                                reconnecting = false
                                scheduleAutoReconnect()
                            }
                        } else {
                            reconnecting = false
                        }
                    }, delayMs, TimeUnit.MILLISECONDS)
                } catch (_: RejectedExecutionException) {
                    reconnecting = false
                    null
                }
            }
        }
        emitStatusEvent()
        onStateChanged()
    }

    private fun disconnectInternal(emitEvent: Boolean, allowReconnect: Boolean = false, expectedTransport: ElmTransport? = null) {
        synchronized(executorLock) {
            if (expectedTransport != null && transport !== expectedTransport) return
            pollFuture?.cancel(true)
            pollFuture = null
        }
        val activeTransport = expectedTransport ?: transport
        try {
            activeTransport?.close()
        } catch (_: Exception) {
        }
        synchronized(ioLock) {
            if (expectedTransport != null && transport !== expectedTransport) return
            try {
                transport?.close()
            } catch (_: Exception) {
            }
            transport = null
            vinCode = null
            vinRetryFor = null
            supportedPidPages = emptyMap()
            connected = false
            activeSource = "disconnected"
            activeAddress = null
            protocolName = null
            baudRate = null
        }
        if (allowReconnect && !manualDisconnect && autoReconnect && !paused && !released && !lastTargetTransport.isNullOrBlank()) {
            scheduleAutoReconnect(immediate = false)
            return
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
            put("reconnecting", reconnecting)
            put("reconnectAttempt", reconnectAttempt)
            put("autoReconnect", autoReconnect)
            if (!lastTargetTransport.isNullOrBlank()) put("lastTransport", lastTargetTransport)
            if (!lastTargetAddress.isNullOrBlank()) put("lastAddress", lastTargetAddress)
            if (lastError != null) put("error", lastError) else put("error", JSONObject.NULL)
        }
        eventDispatcher.dispatch("moondrive:obd", payload)
    }

    @SuppressLint("MissingPermission")
    private fun findBluetoothObdTarget(
        btAdapter: BluetoothAdapter,
        addressOrPort: String?,
        preferBle: Boolean = false,
    ): BluetoothDevice? {
        val key = addressOrPort?.trim().orEmpty()
        val upperKey = key.uppercase()
        if (key.isNotEmpty() && !key.equals("auto", ignoreCase = true)) {
            discoveredBleDevices[upperKey]?.device?.let { return it }
            discoveredBleDevices.values.firstOrNull { it.name.equals(key, ignoreCase = true) }?.device?.let { return it }
        }
        val bonded = try {
            btAdapter.bondedDevices ?: emptySet()
        } catch (_: SecurityException) {
            emptySet()
        }
        if (key.isNotEmpty() && !key.equals("auto", ignoreCase = true)) {
            bonded.firstOrNull { it.address.equals(key, ignoreCase = true) }?.let { return it }
            bonded.firstOrNull { safeBtName(it).equals(key, ignoreCase = true) }?.let { return it }
            if (BluetoothAdapter.checkBluetoothAddress(upperKey)) {
                return try {
                    btAdapter.getRemoteDevice(upperKey)
                } catch (_: Exception) {
                    null
                }
            }
        }
        if (preferBle) {
            discoveredBleDevices.values
                .sortedWith(compareByDescending<DiscoveredBleEntry> { it.obdLikely }.thenByDescending { it.rssi })
                .firstOrNull()
                ?.device
                ?.let { return it }
            bonded.firstOrNull {
                (it.type == BluetoothDevice.DEVICE_TYPE_LE || it.type == BluetoothDevice.DEVICE_TYPE_DUAL) &&
                    isObdBtName(safeBtName(it))
            }?.let { return it }
            bonded.firstOrNull { it.type == BluetoothDevice.DEVICE_TYPE_LE }?.let { return it }
        }
        return bonded.firstOrNull { isObdBtName(safeBtName(it)) } ?: bonded.firstOrNull()
    }

    private fun findUsbTarget(usbManager: UsbManager, addressOrPort: String?): UsbDevice? {
        val devices = usbManager.deviceList.values.filterNot { com.moondrive.launcher.HardwareHub.reserved(appContext,it) }
        val key = addressOrPort?.trim().orEmpty()
        if (key.isNotEmpty() && key != "auto") {
            return devices.firstOrNull { it.deviceName == key }
        }
        return devices.firstOrNull { findSerialInterface(it) != null && isObdUsbBridge(it.vendorId) && it.vendorId != 0x2341 }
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

    private fun hasBtScanPermission(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            ContextCompat.checkSelfPermission(
                appContext,
                Manifest.permission.BLUETOOTH_SCAN,
            ) == PackageManager.PERMISSION_GRANTED
        } else {
            ContextCompat.checkSelfPermission(
                appContext,
                Manifest.permission.ACCESS_FINE_LOCATION,
            ) == PackageManager.PERMISSION_GRANTED ||
                ContextCompat.checkSelfPermission(
                    appContext,
                    Manifest.permission.ACCESS_COARSE_LOCATION,
                ) == PackageManager.PERMISSION_GRANTED
        }
    }

    private fun parseHexBytes(raw: String, prefix: String): List<Int>? =
        ObdProtocolParser.parseHexBytes(raw, prefix)

    private fun parseVin(raw: String): String =
        ObdProtocolParser.parseVin(raw)

    private fun isObdBtName(name: String): Boolean =
        ObdProtocolParser.isObdBtName(name)

    private fun isObdUsbBridge(vendorId: Int): Boolean =
        ObdProtocolParser.isObdUsbBridge(vendorId)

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
        fun sendCommand(cmd: String, timeoutMs: Long): ElmCommandOutcome
        fun close()
    }

    private class RfcommSppTransport(
        private val socket: BluetoothSocket,
    ) : ElmTransport {
        private val input: InputStream = socket.inputStream
        private val output: OutputStream = socket.outputStream
        private val closed = AtomicBoolean(false)

        override fun sendCommand(cmd: String, timeoutMs: Long): ElmCommandOutcome {
            if (closed.get() || !socket.isConnected) {
                return ElmCommandOutcome.Disconnected("RFCOMM SPP сокет закрыт", "SPP_DISCONNECTED")
            }
            try {
                // Drain stale bytes if any
                while (input.available() > 0) {
                    if (input.read() == -1) {
                        return ElmCommandOutcome.Disconnected("RFCOMM SPP EOF", "SPP_EOF")
                    }
                }
                output.write("$cmd\r".toByteArray(StandardCharsets.US_ASCII))
                output.flush()

                val sb = StringBuilder()
                val deadline = SystemClock.elapsedRealtime() + timeoutMs
                val buf = ByteArray(256)
                while (SystemClock.elapsedRealtime() < deadline) {
                    if (closed.get() || !socket.isConnected) {
                        return ElmCommandOutcome.Disconnected("RFCOMM SPP сокет закрыт", "SPP_DISCONNECTED")
                    }
                    val avail = input.available()
                    if (avail > 0) {
                        val count = input.read(buf, 0, minOf(avail, buf.size))
                        if (count == -1) {
                            return ElmCommandOutcome.Disconnected("RFCOMM SPP поток завершён", "SPP_EOF")
                        }
                        sb.append(String(buf, 0, count, StandardCharsets.US_ASCII))
                        if (sb.indexOf(">") >= 0) {
                            return ElmCommandOutcome.Success(sb.toString())
                        }
                    } else {
                        Thread.sleep(15)
                    }
                }
                return ElmCommandOutcome.Timeout(sb.toString())
            } catch (ex: IOException) {
                return ElmCommandOutcome.Disconnected(ex.message ?: "Разрыв RFCOMM SPP канала", "SPP_IO_ERROR")
            }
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

    private class TcpSocketTransport(
        private val socket: Socket,
    ) : ElmTransport {
        private val input: InputStream = socket.getInputStream()
        private val output: OutputStream = socket.getOutputStream()
        private val closed = AtomicBoolean(false)

        override fun sendCommand(cmd: String, timeoutMs: Long): ElmCommandOutcome {
            if (closed.get() || socket.isClosed || !socket.isConnected) {
                return ElmCommandOutcome.Disconnected("Wi-Fi TCP сокет закрыт", "TCP_DISCONNECTED")
            }
            return try {
                while (input.available() > 0) {
                    if (input.read() == -1) {
                        return ElmCommandOutcome.Disconnected("Wi-Fi TCP EOF", "TCP_EOF")
                    }
                }
                output.write("$cmd\r".toByteArray(StandardCharsets.US_ASCII))
                output.flush()

                socket.soTimeout = timeoutMs.coerceIn(250L, 5000L).toInt()
                val sb = StringBuilder()
                val deadline = SystemClock.elapsedRealtime() + timeoutMs
                val buf = ByteArray(256)
                while (SystemClock.elapsedRealtime() < deadline) {
                    if (closed.get() || socket.isClosed || !socket.isConnected) {
                        return ElmCommandOutcome.Disconnected("Wi-Fi TCP сокет закрыт", "TCP_DISCONNECTED")
                    }
                    try {
                        val count = input.read(buf)
                        if (count == -1) {
                            return ElmCommandOutcome.Disconnected("Wi-Fi TCP соединение разорвано", "TCP_EOF")
                        }
                        if (count > 0) {
                            sb.append(String(buf, 0, count, StandardCharsets.US_ASCII))
                            if (sb.indexOf(">") >= 0) {
                                return ElmCommandOutcome.Success(sb.toString())
                            }
                        }
                    } catch (_: SocketTimeoutException) {
                        break
                    }
                }
                ElmCommandOutcome.Timeout(sb.toString())
            } catch (ex: IOException) {
                ElmCommandOutcome.Disconnected(ex.message ?: "Разрыв Wi-Fi TCP канала", "TCP_IO_ERROR")
            }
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
        @Volatile
        private var gatt: BluetoothGatt? = null

        @Volatile
        private var writeChar: BluetoothGattCharacteristic? = null

        @Volatile
        private var notifyChar: BluetoothGattCharacteristic? = null

        @Volatile
        private var readyLatch = CountDownLatch(1)

        @Volatile
        private var gattConnected = false

        @Volatile
        private var closed = false

        @Volatile
        private var initError: String? = null

        @Volatile
        private var lastGattStatus: Int = BluetoothGatt.GATT_SUCCESS

        @Volatile
        private var disconnectReason: String? = null

        private val attemptSeq = AtomicInteger(0)
        private val responseLock = Any()
        private val rxBuffer = StringBuilder()
        private var cmdLatch: CountDownLatch? = null
        private var chunkWriteLatch: CountDownLatch? = null
        private var lastWriteStatus: Int = BluetoothGatt.GATT_SUCCESS

        private fun createCallback(attemptId: Int): BluetoothGattCallback = object : BluetoothGattCallback() {
            private fun isCurrentAttempt(g: BluetoothGatt): Boolean =
                !closed && attemptSeq.get() == attemptId && (gatt == null || gatt === g)

            override fun onConnectionStateChange(g: BluetoothGatt, status: Int, newState: Int) {
                if (!isCurrentAttempt(g)) {
                    try {
                        g.close()
                    } catch (_: Exception) {
                    }
                    return
                }
                if (newState == BluetoothProfile.STATE_CONNECTED && status == BluetoothGatt.GATT_SUCCESS) {
                    gattConnected = true
                    lastGattStatus = BluetoothGatt.GATT_SUCCESS
                    try {
                        g.requestConnectionPriority(BluetoothGatt.CONNECTION_PRIORITY_HIGH)
                    } catch (_: Exception) {
                    }
                    if (!g.discoverServices()) {
                        initError = "Не удалось запустить обнаружение BLE GATT сервисов"
                        lastGattStatus = 257
                        readyLatch.countDown()
                    }
                } else if (newState == BluetoothProfile.STATE_DISCONNECTED || status != BluetoothGatt.GATT_SUCCESS) {
                    gattConnected = false
                    lastGattStatus = status
                    val reason = "BLE GATT отключился (state=$newState, status=$status)"
                    initError = reason
                    disconnectReason = reason
                    readyLatch.countDown()
                    synchronized(responseLock) {
                        chunkWriteLatch?.countDown()
                        cmdLatch?.countDown()
                    }
                }
            }

            override fun onServicesDiscovered(g: BluetoothGatt, status: Int) {
                if (!isCurrentAttempt(g)) return
                if (status != BluetoothGatt.GATT_SUCCESS) {
                    lastGattStatus = status
                    initError = "Ошибка обнаружения BLE сервисов ($status)"
                    readyLatch.countDown()
                    return
                }

                val descriptors = g.services.map { svc ->
                    BleObdProfileSelector.BleServiceDescriptor(
                        uuid = svc.uuid.toString(),
                        instanceId = svc.instanceId,
                        characteristics = svc.characteristics.map { ch ->
                            val props = ch.properties
                            BleObdProfileSelector.BleCharDescriptor(
                                uuid = ch.uuid.toString(),
                                instanceId = ch.instanceId,
                                hasNotify = (props and BluetoothGattCharacteristic.PROPERTY_NOTIFY) != 0,
                                hasIndicate = (props and BluetoothGattCharacteristic.PROPERTY_INDICATE) != 0,
                                hasWrite = (props and BluetoothGattCharacteristic.PROPERTY_WRITE) != 0,
                                hasWriteNoResponse = (props and BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE) != 0,
                            )
                        },
                    )
                }

                val selected = BleObdProfileSelector.selectUartProfile(descriptors)
                if (selected == null) {
                    initError = "Не найден UART GATT сервис OBD-II на BLE-адаптере"
                    readyLatch.countDown()
                    return
                }

                val foundRx = findGattCharacteristic(g, selected.rxServiceUuid, selected.rxCharUuid, selected.rxInstanceId)
                val foundTx = findGattCharacteristic(g, selected.txServiceUuid, selected.txCharUuid, selected.txInstanceId)
                if (foundRx == null || foundTx == null) {
                    initError = "Не удалось сопоставить характеристики UART OBD-II на BLE-адаптере"
                    readyLatch.countDown()
                    return
                }

                notifyChar = foundRx
                writeChar = foundTx

                g.setCharacteristicNotification(foundRx, true)
                val cccd = foundRx.getDescriptor(CCCD_UUID)
                if (cccd != null) {
                    val enableVal = if (selected.useIndicate) {
                        BluetoothGattDescriptor.ENABLE_INDICATION_VALUE
                    } else {
                        BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE
                    }
                    val cccdStarted = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                        g.writeDescriptor(cccd, enableVal) == BluetoothStatusCodes.SUCCESS
                    } else {
                        @Suppress("DEPRECATION")
                        cccd.value = enableVal
                        @Suppress("DEPRECATION")
                        g.writeDescriptor(cccd)
                    }
                    if (!cccdStarted) {
                        initError = "Не удалось записать CCCD-дескриптор BLE уведомлений"
                        readyLatch.countDown()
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
                if (!isCurrentAttempt(g)) return
                if (status != BluetoothGatt.GATT_SUCCESS) {
                    lastGattStatus = status
                    initError = "Ошибка подписки BLE notify/indicate descriptor ($status)"
                }
                readyLatch.countDown()
            }

            override fun onCharacteristicWrite(
                g: BluetoothGatt,
                characteristic: BluetoothGattCharacteristic,
                status: Int,
            ) {
                if (!isCurrentAttempt(g)) return
                synchronized(responseLock) {
                    lastWriteStatus = status
                    chunkWriteLatch?.countDown()
                    if (status != BluetoothGatt.GATT_SUCCESS) {
                        cmdLatch?.countDown()
                    }
                }
            }

            override fun onCharacteristicChanged(
                g: BluetoothGatt,
                characteristic: BluetoothGattCharacteristic,
                value: ByteArray,
            ) {
                if (!isCurrentAttempt(g)) return
                appendIncoming(value)
            }

            @Deprecated("Deprecated in API 33")
            override fun onCharacteristicChanged(
                g: BluetoothGatt,
                characteristic: BluetoothGattCharacteristic,
            ) {
                if (!isCurrentAttempt(g)) return
                @Suppress("DEPRECATION")
                val bytes = characteristic.value ?: return
                appendIncoming(bytes)
            }

            private fun appendIncoming(bytes: ByteArray) {
                val chunk = String(bytes, StandardCharsets.US_ASCII)
                synchronized(responseLock) {
                    rxBuffer.append(chunk)
                    if (rxBuffer.length > 4096) {
                        val trimmed = rxBuffer.substring(rxBuffer.length - 1024)
                        rxBuffer.setLength(0)
                        rxBuffer.append(trimmed)
                    }
                    if (rxBuffer.indexOf(">") >= 0) {
                        cmdLatch?.countDown()
                    }
                }
            }
        }

        private fun findGattCharacteristic(
            g: BluetoothGatt,
            serviceUuid: String,
            charUuid: String,
            instanceId: Int,
        ): BluetoothGattCharacteristic? {
            for (svc in g.services) {
                if (!svc.uuid.toString().equals(serviceUuid, ignoreCase = true)) continue
                svc.characteristics.firstOrNull {
                    it.uuid.toString().equals(charUuid, ignoreCase = true) && it.instanceId == instanceId
                }?.let { return it }
            }
            for (svc in g.services) {
                if (!svc.uuid.toString().equals(serviceUuid, ignoreCase = true)) continue
                svc.characteristics.firstOrNull {
                    it.uuid.toString().equals(charUuid, ignoreCase = true)
                }?.let { return it }
            }
            return null
        }

        private fun refreshGattCache(g: BluetoothGatt) {
            try {
                val refreshMethod = g.javaClass.getMethod("refresh")
                refreshMethod.invoke(g)
            } catch (_: Exception) {
            }
        }

        private fun closeSingleGattAttempt(g: BluetoothGatt?, refreshCache: Boolean) {
            if (g == null) return
            if (refreshCache) refreshGattCache(g)
            try {
                g.disconnect()
            } catch (_: Exception) {
            }
            try {
                g.close()
            } catch (_: Exception) {
            }
        }

        fun open(timeoutMs: Long) {
            var lastFailure = "Не удалось подключиться BLE GATT"
            val perAttemptTimeout = maxOf(6_500L, timeoutMs / 2L)
            for (attempt in 1..2) {
                if (closed) throw IOException("BLE транспорт закрыт")
                val attemptId = attemptSeq.incrementAndGet()
                readyLatch = CountDownLatch(1)
                gattConnected = false
                initError = null
                lastGattStatus = BluetoothGatt.GATT_SUCCESS
                disconnectReason = null
                writeChar = null
                notifyChar = null

                val cb = createCallback(attemptId)
                val openedGatt = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    device.connectGatt(context, false, cb, BluetoothDevice.TRANSPORT_LE)
                } else {
                    device.connectGatt(context, false, cb)
                }
                gatt = openedGatt
                if (openedGatt == null) {
                    lastFailure = "Android Bluetooth вернул null при connectGatt"
                    if (attempt < 2) {
                        try {
                            Thread.sleep(400)
                        } catch (_: InterruptedException) {
                            Thread.currentThread().interrupt()
                            break
                        }
                    }
                    continue
                }

                val finished = try {
                    readyLatch.await(perAttemptTimeout, TimeUnit.MILLISECONDS)
                } catch (_: InterruptedException) {
                    Thread.currentThread().interrupt()
                    false
                }

                if (finished && initError == null && gattConnected && writeChar != null && notifyChar != null) {
                    return
                }

                lastFailure = initError ?: if (!finished) "Таймаут подключения BLE GATT" else "BLE UART сервис не найден"
                val shouldRetry = attempt == 1 && !closed &&
                    (!finished || lastGattStatus == 133 || lastGattStatus == 257 || lastGattStatus == 8 || lastGattStatus != BluetoothGatt.GATT_SUCCESS)

                gatt = null
                closeSingleGattAttempt(openedGatt, refreshCache = shouldRetry)

                if (!shouldRetry) break
                try {
                    Thread.sleep(450)
                } catch (_: InterruptedException) {
                    Thread.currentThread().interrupt()
                    break
                }
            }
            close()
            throw IOException(lastFailure)
        }

        override fun sendCommand(cmd: String, timeoutMs: Long): ElmCommandOutcome {
            if (closed || !gattConnected) {
                return ElmCommandOutcome.Disconnected(
                    disconnectReason ?: "BLE GATT отключён",
                    "BLE_DISCONNECTED",
                )
            }
            val g = gatt ?: return ElmCommandOutcome.Disconnected("BLE GATT не открыт", "BLE_NOT_OPEN")
            val wChar = writeChar ?: return ElmCommandOutcome.Disconnected("BLE write characteristic null", "BLE_NOT_READY")

            val latch = CountDownLatch(1)
            synchronized(responseLock) {
                rxBuffer.setLength(0)
                lastWriteStatus = BluetoothGatt.GATT_SUCCESS
                cmdLatch = latch
            }

            val payload = "$cmd\r".toByteArray(StandardCharsets.US_ASCII)
            val writeType = if ((wChar.properties and BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE) != 0) {
                BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE
            } else {
                BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT
            }

            var offset = 0
            while (offset < payload.size) {
                if (closed || !gattConnected) {
                    synchronized(responseLock) {
                        cmdLatch = null
                        chunkWriteLatch = null
                        rxBuffer.setLength(0)
                    }
                    return ElmCommandOutcome.Disconnected(
                        disconnectReason ?: "BLE GATT отключён при записи",
                        "BLE_DISCONNECTED",
                    )
                }
                val end = minOf(offset + BLE_ATT_SAFE_CHUNK_BYTES, payload.size)
                val chunk = payload.copyOfRange(offset, end)
                val hasMoreChunks = end < payload.size
                val writeAckLatch = if (hasMoreChunks) CountDownLatch(1) else null
                synchronized(responseLock) {
                    chunkWriteLatch = writeAckLatch
                }

                var accepted = false
                for (busyRetry in 0..3) {
                    if (closed || !gattConnected) break
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                        val statusCode = g.writeCharacteristic(wChar, chunk, writeType)
                        if (statusCode == BluetoothStatusCodes.SUCCESS) {
                            accepted = true
                            break
                        }
                        if (statusCode == BluetoothStatusCodes.ERROR_GATT_WRITE_REQUEST_BUSY && busyRetry < 3) {
                            try {
                                Thread.sleep(35)
                            } catch (_: InterruptedException) {
                                Thread.currentThread().interrupt()
                                break
                            }
                            continue
                        }
                        break
                    } else {
                        @Suppress("DEPRECATION")
                        wChar.writeType = writeType
                        @Suppress("DEPRECATION")
                        wChar.value = chunk
                        @Suppress("DEPRECATION")
                        if (g.writeCharacteristic(wChar)) {
                            accepted = true
                            break
                        }
                        if (busyRetry < 3) {
                            try {
                                Thread.sleep(35)
                            } catch (_: InterruptedException) {
                                Thread.currentThread().interrupt()
                                break
                            }
                        }
                    }
                }

                if (!accepted) {
                    synchronized(responseLock) {
                        chunkWriteLatch = null
                        cmdLatch = null
                        rxBuffer.setLength(0)
                    }
                    return if (closed || !gattConnected) {
                        ElmCommandOutcome.Disconnected(
                            disconnectReason ?: "BLE GATT отключён при записи",
                            "BLE_DISCONNECTED",
                        )
                    } else {
                        ElmCommandOutcome.Error("BLE writeCharacteristic отклонён стеком Bluetooth", "BLE_WRITE_REJECTED")
                    }
                }

                if (writeAckLatch != null) {
                    try {
                        writeAckLatch.await(800L, TimeUnit.MILLISECONDS)
                    } catch (_: InterruptedException) {
                        Thread.currentThread().interrupt()
                    }
                    synchronized(responseLock) {
                        chunkWriteLatch = null
                        if (lastWriteStatus != BluetoothGatt.GATT_SUCCESS) {
                            cmdLatch = null
                            rxBuffer.setLength(0)
                            return ElmCommandOutcome.Error(
                                "Ошибка записи BLE GATT (status=$lastWriteStatus)",
                                "BLE_WRITE_FAILED",
                            )
                        }
                    }
                }
                offset = end
            }

            val completed = try {
                latch.await(timeoutMs, TimeUnit.MILLISECONDS)
            } catch (_: InterruptedException) {
                Thread.currentThread().interrupt()
                false
            }

            synchronized(responseLock) {
                cmdLatch = null
                chunkWriteLatch = null
                val out = rxBuffer.toString()
                rxBuffer.setLength(0)
                val writeStatus = lastWriteStatus
                return when {
                    closed || !gattConnected -> ElmCommandOutcome.Disconnected(
                        disconnectReason ?: "BLE GATT отключён",
                        "BLE_DISCONNECTED",
                    )
                    writeStatus != BluetoothGatt.GATT_SUCCESS -> ElmCommandOutcome.Error(
                        "Ошибка записи BLE GATT (status=$writeStatus)",
                        "BLE_WRITE_FAILED",
                    )
                    !completed || out.indexOf('>') < 0 -> ElmCommandOutcome.Timeout(out)
                    else -> ElmCommandOutcome.Success(out)
                }
            }
        }

        override fun close() {
            closed = true
            attemptSeq.incrementAndGet()
            gattConnected = false
            disconnectReason = disconnectReason ?: "BLE транспорт закрыт"
            readyLatch.countDown()
            synchronized(responseLock) {
                chunkWriteLatch?.countDown()
                chunkWriteLatch = null
                cmdLatch?.countDown()
                cmdLatch = null
            }
            val currentGatt = gatt
            gatt = null
            closeSingleGattAttempt(currentGatt, refreshCache = false)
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
        private val closed = AtomicBoolean(false)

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

        override fun sendCommand(cmd: String, timeoutMs: Long): ElmCommandOutcome {
            if (closed.get()) {
                return ElmCommandOutcome.Disconnected("USB Serial соединение закрыто", "USB_DISCONNECTED")
            }
            if (com.moondrive.launcher.HardwareHub.reserved(appContext,device)) return ElmCommandOutcome.Disconnected("USB RX", "USB_DISCONNECTED")
            val c = conn ?: return ElmCommandOutcome.Disconnected("USB connection closed", "USB_DISCONNECTED")
            val out = outEp ?: return ElmCommandOutcome.Disconnected("USB OUT endpoint null", "USB_DISCONNECTED")
            val input = inEp ?: return ElmCommandOutcome.Disconnected("USB IN endpoint null", "USB_DISCONNECTED")

            val tx = "$cmd\r".toByteArray(StandardCharsets.US_ASCII)
            val sent = c.bulkTransfer(out, tx, tx.size, 500)
            if (sent < 0) {
                return ElmCommandOutcome.Disconnected("USB write завершился ошибкой ($sent)", "USB_WRITE_FAILED")
            }

            val sb = StringBuilder()
            val rx = ByteArray(maxOf(input.maxPacketSize, 64))
            val deadline = SystemClock.elapsedRealtime() + timeoutMs
            while (SystemClock.elapsedRealtime() < deadline) {
                if (closed.get()) {
                    return ElmCommandOutcome.Disconnected("USB Serial соединение закрыто", "USB_DISCONNECTED")
                }
                val read = c.bulkTransfer(input, rx, rx.size, 120)
                if (read > 0) {
                    val startIdx = if (device.vendorId == 0x0403 && read >= 2) 2 else 0 // skip FTDI 2-byte status
                    if (read > startIdx) {
                        sb.append(String(rx, startIdx, read - startIdx, StandardCharsets.US_ASCII))
                        if (sb.indexOf(">") >= 0) {
                            return ElmCommandOutcome.Success(sb.toString())
                        }
                    }
                }
            }
            return ElmCommandOutcome.Timeout(sb.toString())
        }

        override fun close() {
            if (closed.compareAndSet(false, true)) {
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
    }

    companion object {
        private const val PREFS_OBD_NAME = "moondrive_obd_prefs"
        private const val PREF_LAST_TRANSPORT = "last_transport"
        private const val PREF_LAST_ADDRESS = "last_address"
        private const val PREF_LAST_NAME = "last_name"
        private const val PREF_AUTO_RECONNECT = "auto_reconnect"
        private const val PREF_MANUAL_DISCONNECT = "manual_disconnect"
        private const val MAX_RECONNECT_ATTEMPTS = 8
        private val RECONNECT_BACKOFF_MS = longArrayOf(2_000L, 4_000L, 8_000L, 15_000L, 30_000L)
        private val SPP_UUID: UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB")
        private val CCCD_UUID: UUID = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb")
        private const val ACTION_USB_PERMISSION = "com.moondrive.launcher.USB_OBD_PERMISSION"
        private const val TCP_CONNECT_TIMEOUT_MS = 3500
        private const val DEFAULT_USB_BAUD = 38400
        private const val COMMAND_TIMEOUT_MS = 2200L
        private const val INIT_ATZ_TIMEOUT_MS = 4500L
        private const val INIT_CMD_TIMEOUT_MS = 2500L
        private const val INIT_PID0100_TIMEOUT_MS = 7500L
        private const val INIT_VIN_TIMEOUT_MS = 3500L
        private const val BLE_CONNECT_TIMEOUT_MS = 15_000L
        private const val BLE_SCAN_DURATION_MS = 15_000L
        private const val BLE_ATT_SAFE_CHUNK_BYTES = 20
    }
}
