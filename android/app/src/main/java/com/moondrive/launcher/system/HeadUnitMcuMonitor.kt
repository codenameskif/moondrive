package com.moondrive.launcher.system

import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.ServiceConnection
import android.content.pm.PackageManager
import android.database.ContentObserver
import android.net.Uri
import android.os.BatteryManager
import android.os.PowerManager
import android.os.Binder
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.Parcel
import android.provider.Settings
import androidx.core.content.ContextCompat
import org.json.JSONObject
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit
import kotlin.math.roundToInt

/**
 * Наблюдатель MCU головного устройства (FYT / Topway / MTC-HCT):
 * - читает состояние фар/габаритов (ILL), ACC питания, сна MCU и заднего хода (Backcar/Reverse);
 * - FYT: Settings.System ("car_mode") + com.syu.ms IRemoteToolkit (MAIN=0, CANBUS=7) + com.syu.ms.*;
 * - Topway: Settings.System ("illumination_on") + com.tw.car.* (ill/acc/power/backcar/reverse);
 * - MTC / HCT: com.microntek.* (bootcheck, acc, poweroff, backcar, reverse, ill, canbus.display);
 * - системные ACTION_POWER_CONNECTED/DISCONNECTED и SCREEN_OFF/SCREEN_ON.
 */
class HeadUnitMcuMonitor(
    context: Context,
    private val onSleepStateChanged: ((Boolean) -> Unit)? = null,
    private val onAccStateChanged: ((Boolean) -> Unit)? = null,
    private val onScreenStateChanged: ((Boolean) -> Unit)? = null,
    private val onBody: (JSONObject) -> Unit = {},
    private val onStateChanged: (JSONObject) -> Unit,
) {
    private val appContext = context.applicationContext
    private val mainHandler = Handler(Looper.getMainLooper())
    private val lock = Any()

    private var workerExecutor: ScheduledExecutorService? = null
    private var reconnectFuture: ScheduledFuture<*>? = null
    @Volatile private var started = false
    private var carModeObserverRegistered = false
    private var illuminationObserverRegistered = false
    private var oemReceiverRegistered = false
    private var serviceBound = false
    @Volatile private var released = false

    @Volatile
    private var toolkitBinder: IBinder? = null

    @Volatile
    private var mainModuleBinder: IBinder? = null

    @Volatile
    private var canbusModuleBinder: IBinder? = null

    @Volatile
    private var headlightsOn: Boolean? = null

    @Volatile
    private var illuminationSource: String = ""

    @Volatile
    private var accPowered: Boolean? = null

    @Volatile private var externalPower: Boolean? = null
    @Volatile private var accSource: String = ""
    @Volatile private var screenInteractive = true

    @Volatile
    private var sleepState: String = SLEEP_AWAKE

    @Volatile
    private var reverseGear: Boolean? = null

    @Volatile
    private var mcuSource: String = ""

    @Volatile
    private var wakeTimestamp: Long = System.currentTimeMillis()

    @Volatile
    private var voltage12v: Double? = null

    @Volatile
    private var outsideTempC: Double? = null

    @Volatile
    private var canTypeId: Int? = null

    @Volatile
    private var fytPackageInstalled: Boolean = isPackageInstalled(FYT_MS_PACKAGE)

    @Volatile
    private var topwayPackageInstalled: Boolean =
        isPackageInstalled(TOPWAY_CMD_PACKAGE) || isPackageInstalled(TOPWAY_BT_PACKAGE)

    @Volatile
    private var mtcPackageInstalled: Boolean =
        isPackageInstalled(MTC_SERVICE_PACKAGE) || isPackageInstalled(MTC_ALT_PACKAGE)

    @Volatile
    private var carModeSettingExists: Boolean = false

    @Volatile
    private var illuminationSettingExists: Boolean = false

    private val platformChip: String = detectPlatformChip()

    private val carModeObserver = object : ContentObserver(mainHandler) {
        override fun onChange(selfChange: Boolean, uri: Uri?) {
            val prev = headlightsOn
            readCarModeSetting()
            if (headlightsOn != prev) {
                emitStateChanged()
            }
        }
    }

    private val illuminationObserver = object : ContentObserver(mainHandler) {
        override fun onChange(selfChange: Boolean, uri: Uri?) {
            val prev = headlightsOn
            readCarModeSetting()
            if (headlightsOn != prev) {
                emitStateChanged()
            }
        }
    }

    private val bodyExtras = mapOf(
        "doorFL" to "door_fl_open", "doorFR" to "door_fr_open",
        "doorRL" to "door_rl_open", "doorRR" to "door_rr_open",
        "hood" to "hood_open", "trunk" to "trunk_open", "locked" to "central_locked",
        "driverBelt" to "driver_belt_unfastened", "passengerBelt" to "passenger_belt_unfastened",
        "parkBrake" to "parking_brake", "lowBeam" to "low_beam", "highBeam" to "high_beam",
        "left" to "turn_left", "right" to "turn_right", "hazard" to "hazard_on",
        "reverse" to "reverse_gear", "washerLow" to "washer_low"
    )
    private fun observeBody(intent: Intent) {
        val extras = intent.extras ?: return
        val body = JSONObject()
        for ((key, alias) in bodyExtras) {
            @Suppress("DEPRECATION")
            val raw = extras.get(alias)
            val active = when(raw) {
                true, 1, 1.toByte(), "1", "true" -> true
                false, 0, 0.toByte(), "0", "false" -> false
                else -> continue
            }
            body.put(key,active)
        }
        if (body.length()>0) onBody(body.put("at",System.currentTimeMillis()))
    }

    private val oemBroadcastReceiver = object : BroadcastReceiver() {
        override fun onReceive(ctx: Context?, intent: Intent?) {
            val action = intent?.action ?: return
            if (action.startsWith("com.syu.") && !isFytDetected()) return
            if (action.startsWith("com.tw.") && !isTopwayDetected()) return
            if (action.startsWith("com.microntek.") && !isMtcDetected()) return
            if (action.startsWith("com.syu.") || action.startsWith("com.tw.") || action.startsWith("com.microntek.")) {
                runCatching { observeBody(intent) }
            }
            var changed = false
            when (action) {
                ACTION_FYT_ILL, ACTION_TOPWAY_ILL, ACTION_MTC_ILL -> {
                    val ill = extractBooleanExtra(intent, "ill", "state", "status", "illumination")
                    if (ill != null && headlightsOn != ill) {
                        headlightsOn = ill
                        illuminationSource = when (action) {
                            ACTION_FYT_ILL -> "fyt_broadcast"
                            ACTION_TOPWAY_ILL -> "topway_broadcast"
                            else -> "mtc_broadcast"
                        }
                        if (mcuSource.isEmpty()) {
                            mcuSource = action
                        }
                        changed = true
                    }
                }
                ACTION_FYT_BACKCAR, ACTION_TOPWAY_BACKCAR, ACTION_TOPWAY_REVERSE,
                ACTION_MTC_BACKCAR, ACTION_MTC_REVERSE -> {
                    val rev = extractBooleanExtra(intent, "backcar", "reverse", "state", "status")
                    if (rev != null) onBody(JSONObject().put("reverse",rev).put("at",System.currentTimeMillis()))
                    if (rev != null && reverseGear != rev) {
                        reverseGear = rev
                        mcuSource = action
                        changed = true
                    }
                }
                ACTION_FYT_ACC, ACTION_TOPWAY_ACC, ACTION_MTC_ACC -> {
                    val acc = extractBooleanExtra(intent, "acc", "state", "status", "power")
                    if (acc != null) {
                        mcuSource = action
                        if (applyAccAndSleep(acc = acc, sleep = !acc)) {
                            changed = true
                        }
                    }
                }
                ACTION_FYT_POWER, ACTION_TOPWAY_POWER -> {
                    val stateStr = intent.getStringExtra("state")?.lowercase().orEmpty()
                    val sleeping = when {
                        stateStr.contains("sleep") || stateStr.contains("off") || stateStr.contains("suspend") -> true
                        stateStr.contains("wake") || stateStr.contains("on") || stateStr.contains("resume") -> false
                        else -> extractBooleanExtra(intent, "sleep", "poweroff")?.let { it }
                            ?: extractBooleanExtra(intent, "power", "acc")?.let { !it }
                    }
                    if (sleeping != null) {
                        mcuSource = action
                        if (applyAccAndSleep(acc = !sleeping, sleep = sleeping)) {
                            changed = true
                        }
                    }
                }
                ACTION_MTC_POWEROFF -> {
                    mcuSource = action
                    if (applyAccAndSleep(acc = false, sleep = true)) {
                        changed = true
                    }
                }
                ACTION_MTC_BOOTCHECK -> {
                    val cls = intent.getStringExtra("class")?.trim()?.lowercase().orEmpty()
                    val sleeping = when (cls) {
                        "poweroff", "suspend", "sleep" -> true
                        "poweron", "resume", "wakeup" -> false
                        "acc" -> extractBooleanExtra(intent, "state", "acc", "status")?.let { !it }
                        else -> null
                    }
                    if (sleeping != null) {
                        mcuSource = "$action:$cls"
                        if (applyAccAndSleep(acc = !sleeping, sleep = sleeping)) {
                            changed = true
                        }
                    }
                }
                ACTION_MTC_CANBUS_DISPLAY -> {
                    val tempVal = intent.extras?.get("outtemp")?.let { (it as? Number)?.toDouble() }
                        ?: intent.extras?.get("temp")?.let { (it as? Number)?.toDouble() }
                    if (tempVal != null && tempVal in -60.0..85.0 && outsideTempC != tempVal) {
                        outsideTempC = tempVal
                        mcuSource = action
                        changed = true
                    }
                    val voltVal = intent.extras?.get("voltage")?.let { (it as? Number)?.toDouble() }
                    if (voltVal != null && voltVal in 6.0..20.0 && voltage12v != voltVal) {
                        voltage12v = voltVal
                        mcuSource = action
                        changed = true
                    }
                }
                Intent.ACTION_POWER_CONNECTED, Intent.ACTION_POWER_DISCONNECTED -> {
                    val connected = action == Intent.ACTION_POWER_CONNECTED
                    if (externalPower != connected) { externalPower = connected; changed = true }
                }
                Intent.ACTION_SCREEN_OFF, Intent.ACTION_SCREEN_ON -> {
                    val interactive = action == Intent.ACTION_SCREEN_ON
                    if (screenInteractive != interactive) {
                        screenInteractive = interactive
                        onScreenStateChanged?.invoke(interactive)
                        changed = true
                    }
                }
            }
            if (changed) {
                emitStateChanged()
            }
        }
    }

    private val mainModuleCallback = object : Binder() {
        override fun onTransact(code: Int, data: Parcel, reply: Parcel?, flags: Int): Boolean {
            if (code == INTERFACE_TRANSACTION) {
                reply?.writeString(DESCRIPTOR_MODULE_CALLBACK)
                return true
            }
            if (code == TX_CALLBACK_ON_UPDATE) {
                data.enforceInterface(DESCRIPTOR_MODULE_CALLBACK)
                val updateCode = data.readInt()
                val ints = data.createIntArray()
                data.createFloatArray()
                data.createStringArray()
                handleMainModuleUpdate(updateCode, ints)
                return true
            }
            return super.onTransact(code, data, reply, flags)
        }
    }

    private val canbusModuleCallback = object : Binder() {
        override fun onTransact(code: Int, data: Parcel, reply: Parcel?, flags: Int): Boolean {
            if (code == INTERFACE_TRANSACTION) {
                reply?.writeString(DESCRIPTOR_MODULE_CALLBACK)
                return true
            }
            if (code == TX_CALLBACK_ON_UPDATE) {
                data.enforceInterface(DESCRIPTOR_MODULE_CALLBACK)
                val updateCode = data.readInt()
                val ints = data.createIntArray()
                data.createFloatArray()
                data.createStringArray()
                if (updateCode == FYT_CODE_CANTYPE && ints != null && ints.isNotEmpty()) {
                    val next = ints[0] and 0xFFFF
                    if (canTypeId != next) {
                        canTypeId = next
                        emitStateChanged()
                    }
                }
                return true
            }
            return super.onTransact(code, data, reply, flags)
        }
    }

    private val toolkitDeathRecipient = IBinder.DeathRecipient {
        synchronized(lock) {
            toolkitBinder = null
            mainModuleBinder = null
            canbusModuleBinder = null
        }
        if (started && !released) {
            scheduleReconnect(2500L)
        }
    }

    private val serviceConnection = object : ServiceConnection {
        override fun onServiceConnected(name: ComponentName?, service: IBinder?) {
            if (service == null || released) return
            synchronized(lock) {
                toolkitBinder = service
            }
            try {
                service.linkToDeath(toolkitDeathRecipient, 0)
            } catch (_: Exception) {
            }
            submitWorker {
                subscribeFytModules(service)
            }
        }

        override fun onServiceDisconnected(name: ComponentName?) {
            synchronized(lock) {
                toolkitBinder = null
                mainModuleBinder = null
                canbusModuleBinder = null
            }
            if (started && !released) {
                scheduleReconnect(2500L)
            }
        }
    }

    fun start() {
        synchronized(lock) {
            if (released || (started && oemReceiverRegistered && (!fytPackageInstalled || serviceBound))) return
            started = true
            fytPackageInstalled = isPackageInstalled(FYT_MS_PACKAGE)
            topwayPackageInstalled =
                isPackageInstalled(TOPWAY_CMD_PACKAGE) || isPackageInstalled(TOPWAY_BT_PACKAGE)
            mtcPackageInstalled =
                isPackageInstalled(MTC_SERVICE_PACKAGE) || isPackageInstalled(MTC_ALT_PACKAGE)
            if (workerExecutor == null || workerExecutor?.isShutdown == true) {
                workerExecutor = Executors.newSingleThreadScheduledExecutor()
            }
        }

        val prevHeadlights = headlightsOn
        readCarModeSetting()
        readPowerHints()
        registerCarModeObserverIfNeeded()
        registerOemReceiverIfNeeded()
        if (fytPackageInstalled) {
            bindToolkitService()
        }
        if (headlightsOn != prevHeadlights) {
            emitStateChanged()
        }
    }

    fun stop() {
        synchronized(lock) {
            started = false
            reconnectFuture?.cancel(false)
            reconnectFuture = null
        }
        unregisterCarModeObserver()
        unregisterOemReceiver()
        unbindToolkitService()
    }

    fun release() {
        synchronized(lock) {
            released = true
            started = false
            reconnectFuture?.cancel(false)
            reconnectFuture = null
        }
        unregisterCarModeObserver()
        unregisterOemReceiver()
        unbindToolkitService()
        synchronized(lock) {
            workerExecutor?.shutdownNow()
            workerExecutor = null
        }
    }

    fun isFytDetected(): Boolean = fytPackageInstalled || carModeSettingExists

    fun isTopwayDetected(): Boolean = topwayPackageInstalled

    fun isMtcDetected(): Boolean = mtcPackageInstalled

    fun getPlatformVendor(): String = when {
        isFytDetected() -> "fyt"
        isTopwayDetected() -> "topway"
        isMtcDetected() -> "mtc"
        else -> "standard"
    }

    fun getPlatformChip(): String = platformChip

    fun isHeadlightsOn(): Boolean? = headlightsOn

    fun isAccPowered(): Boolean? = accPowered

    fun getSleepState(): String = sleepState

    fun isScreenInteractive(): Boolean = runCatching {
        (appContext.getSystemService(Context.POWER_SERVICE) as? PowerManager)?.isInteractive ?: screenInteractive
    }.getOrDefault(screenInteractive)

    fun isReverseGear(): Boolean? = reverseGear

    fun getMcuSource(): String = mcuSource

    fun getAccSource(): String = accSource

    fun getWakeTimestamp(): Long = wakeTimestamp

    fun getVoltage12v(): Double? = voltage12v

    fun getOutsideTempC(): Double? = outsideTempC

    fun getSnapshotJson(): JSONObject = JSONObject().apply {
        put("platformVendor", getPlatformVendor())
        if (platformChip.isNotEmpty()) put("platformChip", platformChip)
        put("fytMcuDetected", isFytDetected())
        put("topwayDetected", isTopwayDetected())
        put("mtcDetected", isMtcDetected())
        headlightsOn?.let { put("headlightsOn", it) } ?: put("headlightsOn", JSONObject.NULL)
        if (illuminationSource.isNotEmpty()) put("illuminationSource", illuminationSource)
        accPowered?.let { put("accPowered", it) }
        if (accSource.isNotEmpty()) put("accSource", accSource)
        externalPower?.let { put("externalPower", it) }
        put("screenInteractive", screenInteractive)
        put("sleepState", sleepState)
        reverseGear?.let { put("reverseGear", it) }
        if (mcuSource.isNotEmpty()) put("mcuSource", mcuSource)
        put("wakeTimestamp", wakeTimestamp)
        voltage12v?.let { put("voltage12v", it) }
        outsideTempC?.let { put("outsideTempC", it) }
        canTypeId?.let { put("canTypeId", it) }
    }

    private fun extractBooleanExtra(intent: Intent, vararg keys: String): Boolean? {
        val extras = intent.extras ?: return null
        for (key in keys) {
            if (!extras.containsKey(key)) continue
            @Suppress("DEPRECATION")
            when (val raw = extras.get(key)) {
                is Boolean -> return raw
                is Number -> return raw.toInt() != 0
                is String -> {
                    val lower = raw.trim().lowercase()
                    if (lower == "true" || lower == "1" || lower == "on") return true
                    if (lower == "false" || lower == "0" || lower == "off") return false
                }
            }
        }
        return null
    }

    @Synchronized
    private fun applyAccAndSleep(acc: Boolean?, sleep: Boolean?): Boolean {
        var changed = false
        val prevAcc = accPowered
        val prevSleep = sleepState

        if (acc != null) accSource = mcuSource
        if (acc != null && prevAcc != acc) {
            accPowered = acc
            changed = true
            onAccStateChanged?.let { cb ->
                mainHandler.post {
                    if (!released && accPowered == acc) cb(acc)
                }
            }
        }

        if (sleep != null) {
            val nextSleep = if (sleep) SLEEP_SLEEPING else SLEEP_AWAKE
            if (prevSleep != nextSleep) {
                sleepState = nextSleep
                if (!sleep) {
                    wakeTimestamp = System.currentTimeMillis()
                }
                changed = true
                onSleepStateChanged?.let { cb ->
                    mainHandler.post {
                        if (!released && (sleepState == SLEEP_SLEEPING) == sleep) cb(sleep)
                    }
                }
            }
        }
        return changed
    }

    private fun readCarModeSetting() {
        try {
            val value = Settings.System.getInt(appContext.contentResolver, SETTING_CAR_MODE)
            carModeSettingExists = true
            headlightsOn = value == 1
            illuminationSource = "car_mode"
            return
        } catch (_: Settings.SettingNotFoundException) {
            carModeSettingExists = false
        } catch (_: Exception) {
        }

        try {
            val illValue = Settings.System.getInt(appContext.contentResolver, SETTING_ILLUMINATION_ON)
            illuminationSettingExists = true
            headlightsOn = illValue != 0
            illuminationSource = "illumination_on"
            return
        } catch (_: Settings.SettingNotFoundException) {
            illuminationSettingExists = false
        } catch (_: Exception) {
        }

        // No setting or observed OEM value is not evidence that headlights are off.
        if (illuminationSource.isEmpty()) headlightsOn = null
    }

    private fun readPowerHints() {
        try {
            val statusIntent = appContext.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
            externalPower = statusIntent?.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0)?.let { it != 0 }
            screenInteractive = (appContext.getSystemService(Context.POWER_SERVICE) as? PowerManager)?.isInteractive ?: true
        } catch (_: Exception) {
        }
    }

    private fun registerCarModeObserverIfNeeded() {
        if (!carModeObserverRegistered && (fytPackageInstalled || carModeSettingExists)) {
            try {
                val uri = Settings.System.getUriFor(SETTING_CAR_MODE)
                if (uri != null) {
                    appContext.contentResolver.registerContentObserver(uri, false, carModeObserver)
                    carModeObserverRegistered = true
                }
            } catch (_: Exception) {
            }
        }
        if (!illuminationObserverRegistered && (topwayPackageInstalled || mtcPackageInstalled || illuminationSettingExists)) {
            try {
                val uri = Settings.System.getUriFor(SETTING_ILLUMINATION_ON)
                if (uri != null) {
                    appContext.contentResolver.registerContentObserver(uri, false, illuminationObserver)
                    illuminationObserverRegistered = true
                }
            } catch (_: Exception) {
            }
        }
    }

    private fun unregisterCarModeObserver() {
        if (carModeObserverRegistered) {
            try {
                appContext.contentResolver.unregisterContentObserver(carModeObserver)
            } catch (_: Exception) {
            }
            carModeObserverRegistered = false
        }
        if (illuminationObserverRegistered) {
            try {
                appContext.contentResolver.unregisterContentObserver(illuminationObserver)
            } catch (_: Exception) {
            }
            illuminationObserverRegistered = false
        }
    }

    private fun registerOemReceiverIfNeeded() {
        if (oemReceiverRegistered) return
        val filter = IntentFilter().apply {
            addAction(ACTION_FYT_ILL)
            addAction(ACTION_FYT_ACC)
            addAction(ACTION_FYT_BACKCAR)
            addAction(ACTION_FYT_POWER)
            addAction(ACTION_TOPWAY_ILL)
            addAction(ACTION_TOPWAY_ACC)
            addAction(ACTION_TOPWAY_POWER)
            addAction(ACTION_TOPWAY_BACKCAR)
            addAction(ACTION_TOPWAY_REVERSE)
            addAction(ACTION_MTC_BOOTCHECK)
            addAction(ACTION_MTC_ACC)
            addAction(ACTION_MTC_POWEROFF)
            addAction(ACTION_MTC_BACKCAR)
            addAction(ACTION_MTC_REVERSE)
            addAction(ACTION_MTC_ILL)
            addAction(ACTION_MTC_CANBUS_DISPLAY)
            addAction(Intent.ACTION_POWER_CONNECTED)
            addAction(Intent.ACTION_POWER_DISCONNECTED)
            addAction(Intent.ACTION_SCREEN_OFF)
            addAction(Intent.ACTION_SCREEN_ON)
        }
        try {
            ContextCompat.registerReceiver(
                appContext,
                oemBroadcastReceiver,
                filter,
                ContextCompat.RECEIVER_EXPORTED,
            )
            oemReceiverRegistered = true
        } catch (_: Exception) {
        }
    }

    private fun unregisterOemReceiver() {
        if (!oemReceiverRegistered) return
        try {
            appContext.unregisterReceiver(oemBroadcastReceiver)
        } catch (_: Exception) {
        }
        oemReceiverRegistered = false
    }

    private fun bindToolkitService() {
        synchronized(lock) {
            if (serviceBound || released || !started || !fytPackageInstalled) return
        }
        val candidates = listOf(
            Intent(FYT_TOOLKIT_ACTION).setPackage(FYT_MS_PACKAGE),
            Intent().setComponent(ComponentName(FYT_MS_PACKAGE, FYT_TOOLKIT_CLASS)),
        )
        for (intent in candidates) {
            try {
                val ok = appContext.bindService(intent, serviceConnection, Context.BIND_AUTO_CREATE)
                if (ok) {
                    synchronized(lock) { serviceBound = true }
                    return
                }
            } catch (_: Exception) {
            }
        }
    }

    private fun unbindToolkitService() {
        val mainMod: IBinder?
        val canMod: IBinder?
        val toolkit: IBinder?
        val wasBound: Boolean
        synchronized(lock) {
            mainMod = mainModuleBinder
            canMod = canbusModuleBinder
            toolkit = toolkitBinder
            wasBound = serviceBound
            mainModuleBinder = null
            canbusModuleBinder = null
            toolkitBinder = null
            serviceBound = false
        }
        if (toolkit != null) {
            try {
                toolkit.unlinkToDeath(toolkitDeathRecipient, 0)
            } catch (_: Exception) {
            }
        }
        submitWorker {
            unregisterFytCode(mainMod, mainModuleCallback, FYT_CODE_MCU_POWER)
            unregisterFytCode(mainMod, mainModuleCallback, FYT_CODE_BACKCAR)
            unregisterFytCode(mainMod, mainModuleCallback, FYT_CODE_VOLT)
            unregisterFytCode(mainMod, mainModuleCallback, FYT_CODE_TEMP)
            unregisterFytCode(canMod, canbusModuleCallback, FYT_CODE_CANTYPE)
        }
        if (wasBound) {
            try {
                appContext.unbindService(serviceConnection)
            } catch (_: Exception) {
            }
        }
    }

    private fun scheduleReconnect(delayMs: Long) {
        synchronized(lock) {
            val exec = workerExecutor
            if (released || !started || exec == null || exec.isShutdown) return
            if (reconnectFuture?.isDone == false) return
            try {
                reconnectFuture = exec.schedule(
                    {
                        synchronized(lock) { reconnectFuture = null }
                        if (!released && started) {
                            unbindToolkitService()
                            mainHandler.post { bindToolkitService() }
                        }
                    },
                    delayMs,
                    TimeUnit.MILLISECONDS,
                )
            } catch (_: Exception) {
            }
        }
    }

    private fun submitWorker(task: () -> Unit) {
        synchronized(lock) {
            val exec = workerExecutor ?: return
            if (exec.isShutdown) return
            try {
                exec.execute(task)
            } catch (_: Exception) {
            }
        }
    }

    private fun subscribeFytModules(toolkit: IBinder) {
        val mainMod = getRemoteModule(toolkit, FYT_MODULE_MAIN)
        val canMod = getRemoteModule(toolkit, FYT_MODULE_CANBUS)
        synchronized(lock) {
            mainModuleBinder = mainMod
            canbusModuleBinder = canMod
        }
        if (mainMod != null) {
            registerFytCode(mainMod, mainModuleCallback, FYT_CODE_MCU_POWER)
            registerFytCode(mainMod, mainModuleCallback, FYT_CODE_BACKCAR)
            registerFytCode(mainMod, mainModuleCallback, FYT_CODE_VOLT)
            registerFytCode(mainMod, mainModuleCallback, FYT_CODE_TEMP)
        }
        if (canMod != null) {
            registerFytCode(canMod, canbusModuleCallback, FYT_CODE_CANTYPE)
        }
    }

    private fun handleMainModuleUpdate(updateCode: Int, ints: IntArray?) {
        if (ints == null || ints.isEmpty()) return
        val raw = ints[0]
        var changed = false
        when (updateCode) {
            FYT_CODE_MCU_POWER -> {
                val isSleeping = raw == 0
                mcuSource = "fyt_main_power"
                if (applyAccAndSleep(acc = !isSleeping, sleep = isSleeping)) {
                    changed = true
                }
            }
            FYT_CODE_BACKCAR -> {
                val rev = raw != 0
                if (raw in 0..1) onBody(JSONObject().put("reverse",rev).put("at",System.currentTimeMillis()))
                if (reverseGear != rev) {
                    reverseGear = rev
                    mcuSource = "fyt_main_backcar"
                    changed = true
                }
            }
            FYT_CODE_VOLT -> {
                if (raw in 60..200) {
                    val v = ((raw / 10.0) * 10.0).roundToInt() / 10.0
                    if (voltage12v != v) {
                        voltage12v = v
                        changed = true
                    }
                }
            }
            FYT_CODE_TEMP -> {
                if (raw in 500..1700) {
                    val tempC = (((raw - 1000) / 10.0) * 10.0).roundToInt() / 10.0
                    if (outsideTempC != tempC) {
                        outsideTempC = tempC
                        changed = true
                    }
                }
            }
        }
        if (changed) {
            emitStateChanged()
        }
    }

    private fun emitStateChanged() {
        val snapshot = getSnapshotJson()
        mainHandler.post {
            if (!released) {
                onStateChanged(snapshot)
            }
        }
    }

    private fun getRemoteModule(toolkit: IBinder, moduleId: Int): IBinder? {
        val data = Parcel.obtain()
        val reply = Parcel.obtain()
        return try {
            data.writeInterfaceToken(DESCRIPTOR_TOOLKIT)
            data.writeInt(moduleId)
            toolkit.transact(TX_TOOLKIT_GET_MODULE, data, reply, 0)
            reply.readException()
            reply.readStrongBinder()
        } catch (_: Exception) {
            null
        } finally {
            reply.recycle()
            data.recycle()
        }
    }

    private fun registerFytCode(module: IBinder?, callback: IBinder, code: Int) {
        if (module == null) return
        val data = Parcel.obtain()
        try {
            data.writeInterfaceToken(DESCRIPTOR_MODULE)
            data.writeStrongBinder(callback)
            data.writeInt(code)
            data.writeInt(1)
            module.transact(TX_MODULE_REGISTER, data, null, IBinder.FLAG_ONEWAY)
        } catch (_: Exception) {
        } finally {
            data.recycle()
        }
    }

    private fun unregisterFytCode(module: IBinder?, callback: IBinder, code: Int) {
        if (module == null) return
        val data = Parcel.obtain()
        try {
            data.writeInterfaceToken(DESCRIPTOR_MODULE)
            data.writeStrongBinder(callback)
            data.writeInt(code)
            module.transact(TX_MODULE_UNREGISTER, data, null, IBinder.FLAG_ONEWAY)
        } catch (_: Exception) {
        } finally {
            data.recycle()
        }
    }

    private fun isPackageInstalled(packageName: String): Boolean {
        return try {
            val pm = appContext.packageManager
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.getPackageInfo(packageName, PackageManager.PackageInfoFlags.of(0))
            } else {
                @Suppress("DEPRECATION")
                pm.getPackageInfo(packageName, 0)
            }
            true
        } catch (_: Exception) {
            false
        }
    }

    private fun detectPlatformChip(): String {
        val raw = listOf(Build.HARDWARE, Build.BOARD, Build.PRODUCT, Build.MODEL)
            .joinToString(" ")
            .lowercase()
        val known = listOf("uis7862", "ums512", "sc9863", "ac8227", "ac8257", "mt8168", "px5", "px6", "rk3588", "rk3399", "qcm6125", "sdm450")
        return known.firstOrNull { raw.contains(it) }?.uppercase() ?: Build.HARDWARE.orEmpty()
    }

    companion object {
        private const val SLEEP_AWAKE = "awake"
        private const val SLEEP_SLEEPING = "sleeping"

        private const val SETTING_CAR_MODE = "car_mode"
        private const val SETTING_ILLUMINATION_ON = "illumination_on"
        private const val FYT_MS_PACKAGE = "com.syu.ms"
        private const val TOPWAY_BT_PACKAGE = "com.tw.bt"
        private const val TOPWAY_CMD_PACKAGE = "com.tw.service.xt"
        private const val MTC_SERVICE_PACKAGE = "android.microntek.service"
        private const val MTC_ALT_PACKAGE = "com.microntek.service"
        private const val FYT_TOOLKIT_ACTION = "com.syu.ms.toolkit"
        private const val FYT_TOOLKIT_CLASS = "app.ToolkitService"
        private const val ACTION_FYT_ILL = "com.syu.ms.ill"
        private const val ACTION_FYT_ACC = "com.syu.ms.acc"
        private const val ACTION_FYT_BACKCAR = "com.syu.ms.backcar"
        private const val ACTION_FYT_POWER = "com.syu.ms.power"

        private const val ACTION_TOPWAY_ILL = "com.tw.car.ill"
        private const val ACTION_TOPWAY_ACC = "com.tw.car.acc"
        private const val ACTION_TOPWAY_POWER = "com.tw.car.power"
        private const val ACTION_TOPWAY_BACKCAR = "com.tw.car.backcar"
        private const val ACTION_TOPWAY_REVERSE = "com.tw.car.reverse"

        private const val ACTION_MTC_BOOTCHECK = "com.microntek.bootcheck"
        private const val ACTION_MTC_ACC = "com.microntek.acc"
        private const val ACTION_MTC_POWEROFF = "com.microntek.poweroff"
        private const val ACTION_MTC_BACKCAR = "com.microntek.backcar"
        private const val ACTION_MTC_REVERSE = "com.microntek.reverse"
        private const val ACTION_MTC_ILL = "com.microntek.ill"
        private const val ACTION_MTC_CANBUS_DISPLAY = "com.microntek.canbus.display"

        private const val DESCRIPTOR_TOOLKIT = "com.syu.ipc.IRemoteToolkit"
        private const val DESCRIPTOR_MODULE = "com.syu.ipc.IRemoteModule"
        private const val DESCRIPTOR_MODULE_CALLBACK = "com.syu.ipc.IModuleCallback"

        private const val TX_TOOLKIT_GET_MODULE = IBinder.FIRST_CALL_TRANSACTION
        private const val TX_MODULE_REGISTER = IBinder.FIRST_CALL_TRANSACTION + 2
        private const val TX_MODULE_UNREGISTER = IBinder.FIRST_CALL_TRANSACTION + 3
        private const val TX_CALLBACK_ON_UPDATE = IBinder.FIRST_CALL_TRANSACTION

        private const val FYT_MODULE_MAIN = 0
        private const val FYT_MODULE_CANBUS = 7
        private const val FYT_CODE_MCU_POWER = 0
        private const val FYT_CODE_BACKCAR = 12
        private const val FYT_CODE_TEMP = 40
        private const val FYT_CODE_VOLT = 114
        private const val FYT_CODE_CANTYPE = 1000
    }
}
