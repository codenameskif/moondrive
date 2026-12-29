package com.moondrive.launcher.obd

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCallback
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothGattDescriptor
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.bluetooth.BluetoothStatusCodes
import android.bluetooth.le.BluetoothLeScanner
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.Context
import android.content.pm.PackageManager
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
import java.nio.charset.StandardCharsets
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong

/**
 * Нативный менеджер BLE TPMS для Android:
 * - сканирует BLE TPMS-приёмники и автономные датчики;
 * - читает данные шин из BLE рекламы (manufacturerData / serviceData) и GATT notify;
 * - сохраняет привязанный адрес в SharedPreferences и выполняет auto-reconnect с backoff.
 */
class BleTpmsManager(
    context: Context,
    private val permissionManager: PermissionManager,
    private val eventDispatcher: NativeEventDispatcher,
    private val systemEventLog: SystemEventLog,
    private val onStateChanged: () -> Unit,
) {
    private val appContext = context.applicationContext
    private val prefs = appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    private val mainHandler = Handler(Looper.getMainLooper())
    private val stateLock = Any()

    private var scheduler: ScheduledExecutorService? = null
    private var reconnectFuture: ScheduledFuture<*>? = null

    @Volatile
    private var released = false

    @Volatile
    private var paused = false

    @Volatile
    private var connected = false

    @Volatile
    private var reconnecting = false

    @Volatile
    private var reconnectAttempt = 0

    @Volatile
    private var manualDisconnect = prefs.getBoolean(PREF_MANUAL_DISCONNECT, false)

    @Volatile
    private var autoReconnect: Boolean = prefs.getBoolean(PREF_AUTO_RECONNECT, true)

    @Volatile
    private var lastAddress: String? = prefs.getString(PREF_LAST_ADDRESS, null)

    @Volatile
    private var lastName: String? = prefs.getString(PREF_LAST_NAME, null)

    @Volatile
    private var activeAddress: String? = null

    @Volatile
    private var activeName: String? = null

    @Volatile
    private var lastError: String? = null

    @Volatile
    private var lastFrameAtMs: Long = 0L

    @Volatile
    private var activeGatt: BluetoothGatt? = null

    @Volatile
    private var gattConnected = false

    @Volatile
    private var pendingConnectRequestId: String? = null

    private val scanning = AtomicBoolean(false)
    private val gattEpoch = AtomicLong(0)

    @Volatile
    private var scanLastError: String? = null

    @Volatile
    private var activeScanner: BluetoothLeScanner? = null

    @Volatile
    private var activeScanCallback: ScanCallback? = null

    @Volatile
    private var lastScanDispatchAtMs: Long = 0L

    private val discoveredDevices = ConcurrentHashMap<String, DiscoveredTpmsEntry>()
    private val tireReadings = ConcurrentHashMap<String, TireSample>()

    private data class TireSample(
        val bar: Double?,
        val tempC: Int?,
    )

    private data class DiscoveredTpmsEntry(
        val device: BluetoothDevice,
        val address: String,
        val name: String,
        val rssi: Int,
        val serviceUuids: List<String>,
        val tpmsLikely: Boolean,
        val bonded: Boolean,
        val lastSeenAtMs: Long,
    )

    private val scanTimeoutRunnable = Runnable {
        stopScanInternal(emitEvent = true)
    }

    private fun ensureSchedulerLocked() {
        val current = scheduler
        if (current == null || current.isShutdown || current.isTerminated) {
            scheduler = Executors.newSingleThreadScheduledExecutor()
        }
    }

    fun start() {
        synchronized(stateLock) {
            released = false
            paused = false
            ensureSchedulerLocked()
        }
        val savedAddr = lastAddress
        if (!savedAddr.isNullOrBlank() && autoReconnect && !manualDisconnect && !connected) {
            scheduleReconnect(immediate = true)
        }
    }

    fun onHostResume() {
        val shouldReconnect: Boolean
        synchronized(stateLock) {
            if (released) return
            paused = false
            ensureSchedulerLocked()
            shouldReconnect = !connected && autoReconnect && !manualDisconnect && !lastAddress.isNullOrBlank()
            if (shouldReconnect) reconnectAttempt = 0
        }
        if (shouldReconnect) {
            scheduleReconnect(immediate = true)
        }
    }

    fun onHostPause() {
        synchronized(stateLock) {
            gattEpoch.incrementAndGet()
            paused = true
            cancelReconnectLocked()
        }
        stopScanInternal(emitEvent = false)
        closeGattOnly()
        connected = false
        reconnecting = false
        reconnectAttempt = 0
        tireReadings.clear()
        lastFrameAtMs = 0L
        emitTpmsEvent()
        onStateChanged()
    }

    fun onWakeFromSleep() {
        if (released || paused) return
        if (connected || !autoReconnect || manualDisconnect) return
        if (!lastAddress.isNullOrBlank()) {
            reconnectAttempt = 0
            scheduleReconnect(immediate = true)
        }
    }

    fun release() {
        val schedToStop: ScheduledExecutorService?
        synchronized(stateLock) {
            gattEpoch.incrementAndGet()
            released = true
            paused = true
            reconnectFuture?.cancel(true)
            reconnectFuture = null
            schedToStop = scheduler
            scheduler = null
        }
        stopScanInternal(emitEvent = false)
        closeGattOnly()
        schedToStop?.shutdownNow()
    }

    fun isConnected(): Boolean = connected

    fun getStatusJson(): JSONObject = JSONObject().apply {
        val bleHw = appContext.packageManager.hasSystemFeature(PackageManager.FEATURE_BLUETOOTH_LE)
        put("available", bleHw && hasBtConnectPermission())
        put("connected", connected)
        put("source", if (connected) "ble-tpms" else "none")
        if (activeName != null || lastName != null) {
            put("deviceName", activeName ?: lastName)
        }
        put("reconnecting", reconnecting)
        put("reconnectAttempt", reconnectAttempt)
        put("autoReconnect", autoReconnect)
        if (!lastAddress.isNullOrBlank()) put("lastAddress", lastAddress)
        if (lastFrameAtMs > 0L) put("lastFrameAt", lastFrameAtMs)
        if (tireReadings.isNotEmpty()) {
            put("tiresBar", buildTiresJson())
        }
        if (lastError != null) put("error", lastError) else put("error", JSONObject.NULL)
    }

    fun getScanStateJson(): JSONObject = buildScanSnapshotJson()

    @SuppressLint("MissingPermission")
    fun startScan(): JSONObject {
        if (released || paused) {
            return BridgeResult.unavailable(
                operation = "startTpmsBleScan",
                reason = "BLE TPMS менеджер остановлен",
                code = "TPMS_MANAGER_RELEASED",
            )
        }
        val hasBleHw = appContext.packageManager.hasSystemFeature(PackageManager.FEATURE_BLUETOOTH_LE)
        if (!hasBleHw) {
            scanLastError = "Устройство не поддерживает Bluetooth Low Energy (BLE)"
            dispatchScanEvent(force = true)
            return BridgeResult.unavailable(
                operation = "startTpmsBleScan",
                reason = scanLastError!!,
                code = "BLE_HARDWARE_UNSUPPORTED",
            )
        }
        if (!hasBtConnectPermission() || !hasBtScanPermission()) {
            scanLastError = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                "Нет разрешений Bluetooth (BLUETOOTH_SCAN / BLUETOOTH_CONNECT) для поиска датчиков TPMS"
            } else {
                "Нет разрешения геолокации/Bluetooth для поиска BLE TPMS"
            }
            dispatchScanEvent(force = true)
            return BridgeResult.rejected(
                operation = "startTpmsBleScan",
                reason = scanLastError!!,
                code = "BLUETOOTH_SCAN_PERMISSION_DENIED",
            )
        }
        val bm = appContext.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
        val adapter = bm?.adapter
        if (adapter == null || !adapter.isEnabled) {
            scanLastError = "Bluetooth выключен — включите Bluetooth для поиска TPMS"
            dispatchScanEvent(force = true)
            return BridgeResult.unavailable(
                operation = "startTpmsBleScan",
                reason = scanLastError!!,
                code = "BLUETOOTH_DISABLED",
            )
        }
        val scanner = adapter.bluetoothLeScanner
        if (scanner == null) {
            scanLastError = "BluetoothLeScanner недоступен"
            dispatchScanEvent(force = true)
            return BridgeResult.unavailable(
                operation = "startTpmsBleScan",
                reason = scanLastError!!,
                code = "BLE_SCANNER_UNAVAILABLE",
            )
        }

        stopScanInternal(emitEvent = false)
        discoveredDevices.clear()
        scanLastError = null

        val callback = object : ScanCallback() {
            override fun onScanResult(callbackType: Int, result: ScanResult) {
                if (released || paused || activeScanCallback !== this || !scanning.get()) return
                handleScanResult(result)
            }

            override fun onBatchScanResults(results: MutableList<ScanResult>) {
                if (released || paused || activeScanCallback !== this || !scanning.get()) return
                results.forEach { handleScanResult(it) }
            }

            override fun onScanFailed(errorCode: Int) {
                if (released || paused || activeScanCallback !== this) return
                scanning.set(false)
                scanLastError = "Ошибка BLE-сканирования TPMS (код $errorCode)"
                dispatchScanEvent(force = true)
            }
        }

        val settings = ScanSettings.Builder()
            .setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY)
            .build()

        return try {
            activeScanner = scanner
            activeScanCallback = callback
            scanning.set(true)
            scanner.startScan(null, settings, callback)
            mainHandler.removeCallbacks(scanTimeoutRunnable)
            mainHandler.postDelayed(scanTimeoutRunnable, SCAN_DURATION_MS)
            dispatchScanEvent(force = true)
            BridgeResult.success(
                operation = "startTpmsBleScan",
                message = "Поиск BLE датчиков TPMS запущен",
                extra = mapOf("scanning" to true),
            )
        } catch (ex: SecurityException) {
            scanning.set(false)
            activeScanCallback = null
            scanLastError = ex.message ?: "Нет разрешения на BLE-сканирование"
            dispatchScanEvent(force = true)
            BridgeResult.rejected(
                operation = "startTpmsBleScan",
                reason = scanLastError!!,
                code = "BLUETOOTH_SCAN_PERMISSION_DENIED",
            )
        } catch (ex: Exception) {
            scanning.set(false)
            activeScanCallback = null
            scanLastError = ex.message ?: "Не удалось запустить поиск BLE TPMS"
            dispatchScanEvent(force = true)
            BridgeResult.error(
                operation = "startTpmsBleScan",
                reason = scanLastError!!,
                code = "BLE_SCAN_START_ERROR",
            )
        }
    }

    fun stopScan(): JSONObject {
        stopScanInternal(emitEvent = true)
        return BridgeResult.success(
            operation = "stopTpmsBleScan",
            message = "Поиск BLE TPMS остановлен",
            extra = mapOf("scanning" to false),
        )
    }

    @SuppressLint("MissingPermission")
    fun connect(address: String?, requestId: String? = null): JSONObject {
        return connectInternal(address, requestId, isReconnectAttempt = false)
    }

    @SuppressLint("MissingPermission")
    private fun connectInternal(
        address: String?,
        requestId: String?,
        isReconnectAttempt: Boolean,
    ): JSONObject {
        synchronized(stateLock) {
            if (released || paused) {
                return BridgeResult.unavailable(
                    operation = "connectBleTpms",
                    reason = "BLE TPMS менеджер остановлен",
                    code = "TPMS_MANAGER_RELEASED",
                    requestId = requestId,
                )
            }
            val cleanReqId = requestId?.trim()?.takeIf { it.isNotEmpty() }
            val targetAddr = address?.trim()?.takeIf { it.isNotEmpty() } ?: lastAddress
            if (targetAddr.isNullOrBlank()) {
                return BridgeResult.rejected(
                    operation = "connectBleTpms",
                    reason = "Укажите MAC-адрес BLE TPMS-приёмника",
                    code = "TPMS_ADDRESS_REQUIRED",
                    requestId = cleanReqId,
                )
            }
            if (!hasBtConnectPermission()) {
                return BridgeResult.rejected(
                    operation = "connectBleTpms",
                    reason = "Нет разрешения Bluetooth (BLUETOOTH_CONNECT)",
                    code = "BLUETOOTH_PERMISSION_DENIED",
                    requestId = cleanReqId,
                )
            }
            val bm = appContext.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
            val adapter = bm?.adapter
            if (adapter == null || !adapter.isEnabled) {
                return BridgeResult.unavailable(
                    operation = "connectBleTpms",
                    reason = "Bluetooth выключен",
                    code = "BLUETOOTH_DISABLED",
                    requestId = cleanReqId,
                )
            }

            val upperAddr = targetAddr.uppercase()
            val device = discoveredDevices[upperAddr]?.device ?: try {
                if (BluetoothAdapter.checkBluetoothAddress(upperAddr)) {
                    adapter.getRemoteDevice(upperAddr)
                } else {
                    null
                }
            } catch (_: Exception) {
                null
            }
            if (device == null) {
                return BridgeResult.unavailable(
                    operation = "connectBleTpms",
                    reason = "BLE TPMS устройство $targetAddr не найдено",
                    code = "TPMS_DEVICE_NOT_FOUND",
                    requestId = cleanReqId,
                )
            }

            if (!isReconnectAttempt) {
                manualDisconnect = false
                prefs.edit().putBoolean(PREF_MANUAL_DISCONNECT, false).apply()
                reconnectAttempt = 0
                reconnecting = false
                cancelReconnectLocked()
            }

            val epoch = gattEpoch.incrementAndGet()
            stopScanInternal(emitEvent = false)
            closeGattOnly()

            val resolvedName = discoveredDevices[upperAddr]?.name
                ?: try {
                    device.name?.trim()?.takeIf { it.isNotEmpty() }
                } catch (_: SecurityException) {
                    null
                }
                ?: lastName
                ?: upperAddr

            activeAddress = upperAddr
            activeName = resolvedName
            lastAddress = upperAddr
            lastName = resolvedName
            lastError = null
            pendingConnectRequestId = cleanReqId

            prefs.edit()
                .putString(PREF_LAST_ADDRESS, upperAddr)
                .putString(PREF_LAST_NAME, resolvedName)
                .apply()

            val gatt = try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    device.connectGatt(appContext, false, createGattCallback(upperAddr, resolvedName, epoch), BluetoothDevice.TRANSPORT_LE)
                } else {
                    device.connectGatt(appContext, false, createGattCallback(upperAddr, resolvedName, epoch))
                }
            } catch (ex: Exception) {
                lastError = ex.message ?: "Не удалось открыть BLE GATT для TPMS"
                emitTpmsEvent()
                return BridgeResult.error(
                    operation = "connectBleTpms",
                    reason = lastError!!,
                    code = "TPMS_GATT_CONNECT_ERROR",
                    requestId = cleanReqId,
                )
            }

            if (gatt == null) {
                lastError = "Android Bluetooth вернул null при подключении к TPMS"
                emitTpmsEvent()
                return BridgeResult.error(
                    operation = "connectBleTpms",
                    reason = lastError!!,
                    code = "TPMS_GATT_NULL",
                    requestId = cleanReqId,
                )
            }

            if (paused || released || gattEpoch.get() != epoch) {
                runCatching { gatt.close() }
                return BridgeResult.rejected("connectBleTpms", "Сеанс подключения завершён", "TPMS_SESSION_EXPIRED", requestId = cleanReqId)
            }
            activeGatt = gatt
            return if (cleanReqId != null) {
                BridgeResult.pending(
                    operation = "connectBleTpms",
                    requestId = cleanReqId,
                    message = "Подключение к BLE TPMS $resolvedName...",
                    extra = mapOf("address" to upperAddr, "name" to resolvedName),
                )
            } else {
                BridgeResult.success(
                    operation = "connectBleTpms",
                    message = "Подключение к BLE TPMS $resolvedName запущено",
                    extra = mapOf("address" to upperAddr, "name" to resolvedName),
                )
            }
        }
    }

    fun disconnect(): JSONObject {
        synchronized(stateLock) {
            gattEpoch.incrementAndGet()
            manualDisconnect = true
            prefs.edit().putBoolean(PREF_MANUAL_DISCONNECT, true).apply()
            reconnecting = false
            reconnectAttempt = 0
            cancelReconnectLocked()
            closeGattOnly()
            connected = false
            activeAddress = null
            activeName = null
            lastError = null
            tireReadings.clear()
            emitTpmsEvent()
            onStateChanged()
            return BridgeResult.success(
                operation = "disconnectBleTpms",
                message = "BLE TPMS отключён",
            )
        }
    }

    fun setAutoReconnect(enabled: Boolean): JSONObject {
        autoReconnect = enabled
        prefs.edit().putBoolean(PREF_AUTO_RECONNECT, enabled).apply()
        if (!enabled) {
            reconnecting = false
            reconnectAttempt = 0
            cancelReconnectLocked()
        } else if (!connected && !manualDisconnect && !lastAddress.isNullOrBlank() && !paused && !released) {
            scheduleReconnect(immediate = true)
        }
        emitTpmsEvent()
        onStateChanged()
        return BridgeResult.success(
            operation = "setTpmsAutoReconnect",
            message = if (enabled) "Авто-реконнект BLE TPMS включён" else "Авто-реконнект BLE TPMS отключён",
            extra = mapOf("autoReconnect" to enabled),
        )
    }

    fun triggerAutoReconnect(): JSONObject {
        val target = lastAddress
        if (target.isNullOrBlank()) {
            return BridgeResult.unavailable(
                operation = "triggerTpmsReconnect",
                reason = "Нет сохранённого BLE TPMS-приёмника",
                code = "NO_SAVED_TPMS_DEVICE",
            )
        }
        manualDisconnect = false
        prefs.edit().putBoolean(PREF_MANUAL_DISCONNECT, false).apply()
        reconnectAttempt = 0
        scheduleReconnect(immediate = true)
        return BridgeResult.success(
            operation = "triggerTpmsReconnect",
            message = "Запущено переподключение к ${lastName ?: target}",
            extra = mapOf("address" to target),
        )
    }

    @SuppressLint("MissingPermission")
    private fun createGattCallback(targetAddress: String, targetName: String, epoch: Long): BluetoothGattCallback =
        object : BluetoothGattCallback() {
            override fun onConnectionStateChange(g: BluetoothGatt, status: Int, newState: Int): Unit = synchronized(stateLock) {
                if (activeGatt !== g || paused || released || gattEpoch.get() != epoch) {
                    try {
                        g.close()
                    } catch (_: Exception) {
                    }
                    return@synchronized
                }
                if (newState == BluetoothProfile.STATE_CONNECTED && status == BluetoothGatt.GATT_SUCCESS) {
                    gattConnected = true
                    connected = true
                    reconnecting = false
                    reconnectAttempt = 0
                    lastError = null
                    g.discoverServices()
                    emitTpmsEvent()
                    onStateChanged()
                } else if (newState == BluetoothProfile.STATE_DISCONNECTED || status != BluetoothGatt.GATT_SUCCESS) {
                    val wasPending = pendingConnectRequestId
                    pendingConnectRequestId = null
                    gattConnected = false
                    connected = false
                    try {
                        g.close()
                    } catch (_: Exception) {
                    }
                    if (activeGatt === g) activeGatt = null

                    val reason = "BLE TPMS отключён (status=$status)"
                    lastError = if (manualDisconnect) null else reason
                    if (!wasPending.isNullOrBlank()) {
                        eventDispatcher.dispatchOperationResult(
                            BridgeResult.error(
                                operation = "connectBleTpms",
                                reason = reason,
                                code = "TPMS_GATT_DISCONNECTED",
                                requestId = wasPending,
                            ),
                        )
                    }
                    if (!manualDisconnect && autoReconnect && !paused && !released) {
                        scheduleReconnect(immediate = false)
                    } else {
                        emitTpmsEvent()
                    }
                    onStateChanged()
                }
                Unit
            }

            override fun onServicesDiscovered(g: BluetoothGatt, status: Int): Unit = synchronized(stateLock) {
                if (activeGatt !== g || paused || released || gattEpoch.get() != epoch) return@synchronized
                val reqId = pendingConnectRequestId
                pendingConnectRequestId = null
                if (status != BluetoothGatt.GATT_SUCCESS) {
                    lastError = "Ошибка обнаружения GATT-сервисов TPMS ($status)"
                    if (!reqId.isNullOrBlank()) {
                        eventDispatcher.dispatchOperationResult(
                            BridgeResult.error(
                                operation = "connectBleTpms",
                                reason = lastError!!,
                                code = "TPMS_GATT_DISCOVERY_ERROR",
                                requestId = reqId,
                            ),
                        )
                    }
                    emitTpmsEvent()
                    return@synchronized
                }

                var subscribed = 0
                for (svc in g.services) {
                    val svcUuid = svc.uuid.toString().lowercase()
                    val preferredService = svcUuid in TPMS_SERVICE_UUIDS
                    for (ch in svc.characteristics) {
                        val props = ch.properties
                        val canNotify = (props and BluetoothGattCharacteristic.PROPERTY_NOTIFY) != 0
                        val canIndicate = (props and BluetoothGattCharacteristic.PROPERTY_INDICATE) != 0
                        if (!canNotify && !canIndicate) continue
                        if (!preferredService && subscribed > 0) continue

                        g.setCharacteristicNotification(ch, true)
                        val cccd = ch.getDescriptor(CCCD_UUID)
                        if (cccd != null) {
                            val enableVal = if (canIndicate && !canNotify) {
                                BluetoothGattDescriptor.ENABLE_INDICATION_VALUE
                            } else {
                                BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE
                            }
                            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                                g.writeDescriptor(cccd, enableVal) == BluetoothStatusCodes.SUCCESS
                            } else {
                                @Suppress("DEPRECATION")
                                cccd.value = enableVal
                                @Suppress("DEPRECATION")
                                g.writeDescriptor(cccd)
                            }
                        }
                        subscribed++
                    }
                }

                if (!reqId.isNullOrBlank()) {
                    val res = BridgeResult.success(
                        operation = "connectBleTpms",
                        message = "BLE TPMS $targetName подключён (подписок notify: $subscribed)",
                        extra = mapOf("address" to targetAddress, "name" to targetName),
                        requestId = reqId,
                    )
                    systemEventLog.recordFromResult("tpms", res)
                    eventDispatcher.dispatchOperationResult(res)
                }
                emitTpmsEvent()
            }

            override fun onCharacteristicChanged(
                g: BluetoothGatt,
                characteristic: BluetoothGattCharacteristic,
                value: ByteArray,
            ): Unit = synchronized(stateLock) {
                if (activeGatt !== g || paused || released || gattEpoch.get() != epoch) return@synchronized
                processRawPayload(value, targetName)
            }

            @Deprecated("Deprecated in API 33")
            override fun onCharacteristicChanged(
                g: BluetoothGatt,
                characteristic: BluetoothGattCharacteristic,
            ): Unit = synchronized(stateLock) {
                if (activeGatt !== g || paused || released || gattEpoch.get() != epoch) return@synchronized
                @Suppress("DEPRECATION")
                val bytes = characteristic.value ?: return@synchronized
                processRawPayload(bytes, targetName)
            }
        }

    @SuppressLint("MissingPermission")
    private fun handleScanResult(result: ScanResult) {
        val dev = result.device ?: return
        val addr = dev.address ?: return
        val key = addr.uppercase()
        val record = result.scanRecord
        val recordName = record?.deviceName?.trim().orEmpty()
        val cachedName = try { dev.name?.trim().orEmpty() } catch (_: SecurityException) { "" }
        val prev = discoveredDevices[key]
        val resolvedName = listOf(recordName, cachedName, prev?.name.orEmpty())
            .firstOrNull { it.isNotBlank() && !it.equals(addr, ignoreCase = true) }
            ?: addr

        val uuids = record?.serviceUuids
            ?.mapNotNull { it.uuid?.toString()?.lowercase() }
            ?.distinct()
            ?: prev?.serviceUuids
            ?: emptyList()

        val likely = isTpmsLikely(resolvedName, uuids)
        val bonded = try { dev.bondState == BluetoothDevice.BOND_BONDED } catch (_: SecurityException) { false }

        discoveredDevices[key] = DiscoveredTpmsEntry(
            device = dev,
            address = addr,
            name = resolvedName,
            rssi = result.rssi,
            serviceUuids = uuids,
            tpmsLikely = likely,
            bonded = bonded,
            lastSeenAtMs = SystemClock.elapsedRealtime(),
        )

        // If bound TPMS device broadcasts measurements inside BLE advertisements, decode live
        if (!lastAddress.isNullOrBlank() && key == lastAddress!!.uppercase() && !manualDisconnect) {
            record?.manufacturerSpecificData?.let { sparse ->
                for (i in 0 until sparse.size()) {
                    val data = sparse.valueAt(i)
                    if (data != null && data.isNotEmpty()) {
                        processRawPayload(data, resolvedName)
                    }
                }
            }
            record?.serviceData?.values?.forEach { bytes ->
                if (bytes != null && bytes.isNotEmpty()) {
                    processRawPayload(bytes, resolvedName)
                }
            }
        }

        val promoted = prev == null || (!prev.tpmsLikely && likely)
        dispatchScanEvent(force = promoted)
    }

    private fun processRawPayload(bytes: ByteArray, sourceName: String?) {
        val text = try {
            String(bytes, StandardCharsets.UTF_8)
        } catch (_: Exception) {
            null
        }
        val parsed = parseTpmsPayload(bytes, text) ?: return
        parsed.forEach { (corner, sample) ->
            tireReadings[corner] = sample
        }
        connected = true
        reconnecting = false
        reconnectAttempt = 0
        lastFrameAtMs = System.currentTimeMillis()
        lastError = null
        if (!sourceName.isNullOrBlank()) {
            activeName = sourceName
        }
        emitTpmsEvent()
    }

    private fun emitTpmsEvent() {
        val payload = JSONObject().apply {
            put("connected", connected)
            put("source", if (connected) "ble-tpms" else "none")
            (activeName ?: lastName)?.let { put("deviceName", it) }
            put("reconnecting", reconnecting)
            put("reconnectAttempt", reconnectAttempt)
            put("autoReconnect", autoReconnect)
            lastAddress?.let { put("lastAddress", it) }
            if (lastFrameAtMs > 0L) put("lastFrameAt", lastFrameAtMs)
            if (tireReadings.isNotEmpty()) {
                put("tiresBar", buildTiresJson())
            }
            if (lastError != null) put("error", lastError) else put("error", JSONObject.NULL)
        }
        eventDispatcher.dispatch("moondrive:tpms", payload)
    }

    private fun buildTiresJson(): JSONObject = JSONObject().apply {
        listOf("fl", "fr", "rl", "rr").forEach { corner ->
            val sample = tireReadings[corner]
            if (sample != null) {
                put(
                    corner,
                    JSONObject().apply {
                        if (sample.bar != null) put("bar", sample.bar) else put("bar", JSONObject.NULL)
                        if (sample.tempC != null) put("tempC", sample.tempC) else put("tempC", JSONObject.NULL)
                    },
                )
            }
        }
    }

    private fun dispatchScanEvent(force: Boolean = false) {
        val now = SystemClock.elapsedRealtime()
        if (!force && now - lastScanDispatchAtMs < 350L) return
        lastScanDispatchAtMs = now
        eventDispatcher.dispatch("moondrive:tpms_scan", buildScanSnapshotJson())
    }

    private fun buildScanSnapshotJson(): JSONObject {
        val bm = appContext.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
        val adapter = bm?.adapter
        val bleHardware = appContext.packageManager.hasSystemFeature(PackageManager.FEATURE_BLUETOOTH_LE)
        val permissionGranted = hasBtConnectPermission() && hasBtScanPermission()
        val btEnabled = adapter?.isEnabled == true

        val devicesArr = JSONArray()
        discoveredDevices.values
            .sortedWith(
                compareByDescending<DiscoveredTpmsEntry> { it.tpmsLikely }
                    .thenByDescending { it.name.isNotBlank() && !it.name.equals(it.address, ignoreCase = true) }
                    .thenByDescending { it.bonded }
                    .thenByDescending { it.rssi },
            )
            .forEach { entry ->
                devicesArr.put(
                    JSONObject().apply {
                        put("address", entry.address)
                        put("name", entry.name)
                        put("rssi", entry.rssi)
                        put("tpmsLikely", entry.tpmsLikely)
                        put("bonded", entry.bonded)
                        put("serviceUuids", JSONArray(entry.serviceUuids))
                    },
                )
            }

        return JSONObject().apply {
            put("scanning", scanning.get())
            put("devices", devicesArr)
            put("permissionGranted", permissionGranted)
            put("btEnabled", btEnabled)
            put("bleHardware", bleHardware)
            if (scanLastError != null) put("error", scanLastError) else put("error", JSONObject.NULL)
        }
    }

    @SuppressLint("MissingPermission")
    private fun stopScanInternal(emitEvent: Boolean) {
        mainHandler.removeCallbacks(scanTimeoutRunnable)
        val wasScanning = scanning.getAndSet(false)
        val scanner = activeScanner
        val cb = activeScanCallback
        activeScanCallback = null
        activeScanner = null
        if (scanner != null && cb != null) {
            try {
                if (hasBtScanPermission()) {
                    scanner.stopScan(cb)
                }
            } catch (_: Exception) {
            }
        }
        if (emitEvent && wasScanning) {
            dispatchScanEvent(force = true)
        }
    }

    @SuppressLint("MissingPermission")
    private fun closeGattOnly() {
        gattConnected = false
        val g = activeGatt
        activeGatt = null
        connected = false
        pendingConnectRequestId = null
        if (g != null) {
            try {
                g.disconnect()
            } catch (_: Exception) {
            }
            try {
                g.close()
            } catch (_: Exception) {
            }
        }
    }

    private var reconnectGeneration=java.util.concurrent.atomic.AtomicLong(0L)

    private fun cancelReconnectLocked() {
        reconnectGeneration.incrementAndGet()
        reconnectFuture?.cancel(true)
        reconnectFuture = null
    }

    private fun scheduleReconnect(immediate: Boolean) {
        val target = lastAddress
        if (released || paused || manualDisconnect || !autoReconnect || target.isNullOrBlank()) return
        if (reconnectAttempt >= MAX_RECONNECT_ATTEMPTS) {
            reconnecting = false
            emitTpmsEvent()
            return
        }
        val delayMs = if (immediate) {
            500L
        } else {
            RECONNECT_BACKOFF_MS[minOf(reconnectAttempt, RECONNECT_BACKOFF_MS.lastIndex)]
        }
        reconnectAttempt += 1
        reconnecting = true
        synchronized(stateLock) {
            cancelReconnectLocked()
            ensureSchedulerLocked()
            val exec = scheduler ?: return
            val generation = reconnectGeneration.get()
            reconnectFuture = try {
                exec.schedule({
                    if (generation == reconnectGeneration.get() && !released && !paused && !manualDisconnect && autoReconnect && !connected) {
                        mainHandler.post {
                            if (generation == reconnectGeneration.get() && target == lastAddress && !released && !paused && !manualDisconnect && autoReconnect && !connected) {
                                val result = connectInternal(target, null, isReconnectAttempt = true)
                                if (result.optString("status") != BridgeResult.STATUS_SUCCESS) {
                                    lastError = result.optString("reason").takeIf { it.isNotBlank() }
                                    scheduleReconnect(immediate = false)
                                }
                            }
                        }
                    }
                }, delayMs, TimeUnit.MILLISECONDS)
            } catch (_: RejectedExecutionException) {
                null
            }
        }
        emitTpmsEvent()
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

    private fun isTpmsLikely(name: String, serviceUuids: List<String>): Boolean {
        val lower = name.lowercase()
        if (TPMS_NAME_TOKENS.any { lower.contains(it) }) return true
        return serviceUuids.any { it in TPMS_SERVICE_UUIDS }
    }

    private fun parseTpmsPayload(bytes: ByteArray, text: String?): Map<String, TireSample>? {
        if (!text.isNullOrBlank()) {
            val trimmed = text.trim()
            if (trimmed.startsWith("{")) {
                try {
                    val obj = JSONObject(trimmed)
                    val out = mutableMapOf<String, TireSample>()
                    listOf("fl", "fr", "rl", "rr").forEach { corner ->
                        val v = obj.opt(corner) ?: obj.opt(corner.uppercase())
                        when (v) {
                            is Number -> {
                                val bar = v.toDouble()
                                if (bar in 0.3..6.5) out[corner] = TireSample(round2(bar), null)
                            }
                            is JSONObject -> {
                                val bar = if (v.has("bar")) v.optDouble("bar") else Double.NaN
                                val temp = if (v.has("tempC")) v.optInt("tempC", Int.MIN_VALUE) else Int.MIN_VALUE
                                val validBar = if (!bar.isNaN() && bar in 0.3..6.5) round2(bar) else null
                                val validTemp = if (temp in -40..125) temp else null
                                if (validBar != null || validTemp != null) {
                                    out[corner] = TireSample(validBar, validTemp)
                                }
                            }
                        }
                    }
                    if (out.isNotEmpty()) return out
                } catch (_: Exception) {
                }
            }

            val kvMatches = Regex("\\b(FL|FR|RL|RR)\\s*[:=]\\s*(\\d+(?:\\.\\d+)?)", RegexOption.IGNORE_CASE)
                .findAll(trimmed)
                .toList()
            if (kvMatches.isNotEmpty()) {
                val out = mutableMapOf<String, TireSample>()
                for (m in kvMatches) {
                    val corner = m.groupValues[1].lowercase()
                    val raw = m.groupValues[2].toDoubleOrNull() ?: continue
                    val bar = if (raw > 15.0) raw / 100.0 else raw
                    if (bar in 0.3..6.5) {
                        out[corner] = TireSample(round2(bar), null)
                    }
                }
                if (out.isNotEmpty()) return out
            }
        }

        // 4-byte multi-wheel compact packet (0.1 bar per byte)
        if (bytes.size == 4) {
            val vals = bytes.map { ((it.toInt() and 0xFF) / 10.0) }
            if (vals.all { it in 0.3..6.5 }) {
                return mapOf(
                    "fl" to TireSample(round2(vals[0]), null),
                    "fr" to TireSample(round2(vals[1]), null),
                    "rl" to TireSample(round2(vals[2]), null),
                    "rr" to TireSample(round2(vals[3]), null),
                )
            }
        }

        // 12..18 byte aftermarket BLE TPMS sensor frame
        if (bytes.size >= 12) {
            val b0 = bytes[0].toInt() and 0xFF
            val rawIdx = when {
                b0 in 0x80..0x83 -> b0 - 0x80
                b0 in 1..4 -> b0 - 1
                else -> -1
            }
            val corners = listOf("fl", "fr", "rl", "rr")
            if (rawIdx in 0..3) {
                val corner = corners[rawIdx]
                var bar: Double? = null
                var tempC: Int? = null
                if (bytes.size >= 16) {
                    val p32 = (bytes[8].toInt() and 0xFF) or
                        ((bytes[9].toInt() and 0xFF) shl 8) or
                        ((bytes[10].toInt() and 0xFF) shl 16) or
                        ((bytes[11].toInt() and 0xFF) shl 24)
                    val kpa32 = p32 / 1000.0
                    if (kpa32 in 30.0..650.0) {
                        bar = round2(kpa32 / 100.0)
                    }
                    val t32 = (bytes[12].toInt() and 0xFF) or ((bytes[13].toInt() and 0xFF) shl 8)
                    val deg = if (t32 > 1000) (t32 / 100.0).toInt() else (bytes[12].toInt() and 0xFF)
                    if (deg in -40..125) tempC = deg
                }
                if (bar == null && bytes.size >= 8) {
                    val p16 = (bytes[4].toInt() and 0xFF) or ((bytes[5].toInt() and 0xFF) shl 8)
                    val kpa16 = p16 / 10.0
                    if (kpa16 in 30.0..650.0) {
                        bar = round2(kpa16 / 100.0)
                    }
                    val rawT = (bytes[6].toInt() and 0xFF) - 40
                    if (tempC == null && rawT in -40..125) tempC = rawT
                }
                if (bar != null && bar in 0.3..6.5) {
                    return mapOf(corner to TireSample(bar, tempC))
                }
            }
        }
        return null
    }

    private fun round2(v: Double): Double = kotlin.math.round(v * 100.0) / 100.0

    companion object {
        private const val PREFS_NAME = "moondrive_tpms_prefs"
        private const val PREF_LAST_ADDRESS = "last_address"
        private const val PREF_LAST_NAME = "last_name"
        private const val PREF_AUTO_RECONNECT = "auto_reconnect"
        private const val PREF_MANUAL_DISCONNECT = "manual_disconnect"
        private const val SCAN_DURATION_MS = 15_000L
        private const val MAX_RECONNECT_ATTEMPTS = 8
        private val RECONNECT_BACKOFF_MS = longArrayOf(2_000L, 4_000L, 8_000L, 15_000L, 30_000L)
        private val CCCD_UUID: UUID = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb")
        private val TPMS_SERVICE_UUIDS = setOf(
            "0000fbb0-0000-1000-8000-00805f9b34fb",
            "0000ffe0-0000-1000-8000-00805f9b34fb",
            "0000fff0-0000-1000-8000-00805f9b34fb",
            "0000181a-0000-1000-8000-00805f9b34fb",
            "e7810a71-73ae-499d-8c15-faa9aef0c3f2",
        )
        private val TPMS_NAME_TOKENS = listOf("tpms", "djtpms", "ble-tpms", "tire", "pressure", "systech")
    }
}
