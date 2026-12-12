package com.moondrive.launcher.system

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.content.pm.PackageManager
import android.database.ContentObserver
import android.net.Uri
import android.os.Binder
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.Parcel
import android.provider.Settings
import org.json.JSONObject
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit
import kotlin.math.roundToInt

/**
 * Наблюдатель MCU головного устройства (FYT / Topway):
 * - читает состояние фар/габаритов (ILL) через Settings.System ("car_mode");
 * - при наличии сервиса com.syu.ms (FYT) подключается к IRemoteToolkit (модули MAIN=0 и CANBUS=7)
 *   и получает напряжение бортсети (code 114) и температуру за бортом (code 40) как пассивный fallback,
 *   когда не подключён внешний адаптер OBD-II.
 */
class HeadUnitMcuMonitor(
    context: Context,
    private val onStateChanged: (JSONObject) -> Unit,
) {
    private val appContext = context.applicationContext
    private val mainHandler = Handler(Looper.getMainLooper())
    private val lock = Any()

    private var workerExecutor: ScheduledExecutorService? = null
    private var started = false
    private var carModeObserverRegistered = false
    private var serviceBound = false
    private var released = false

    @Volatile
    private var toolkitBinder: IBinder? = null

    @Volatile
    private var mainModuleBinder: IBinder? = null

    @Volatile
    private var canbusModuleBinder: IBinder? = null

    @Volatile
    private var headlightsOn: Boolean? = null

    @Volatile
    private var voltage12v: Double? = null

    @Volatile
    private var outsideTempC: Double? = null

    @Volatile
    private var canTypeId: Int? = null

    @Volatile
    private var fytPackageInstalled: Boolean = isPackageInstalled(FYT_MS_PACKAGE)

    @Volatile
    private var carModeSettingExists: Boolean = false

    private val carModeObserver = object : ContentObserver(mainHandler) {
        override fun onChange(selfChange: Boolean, uri: Uri?) {
            val prev = headlightsOn
            readCarModeSetting()
            if (headlightsOn != prev) {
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
                    canTypeId = ints[0] and 0xFFFF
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
            if (released) return
            started = true
            fytPackageInstalled = isPackageInstalled(FYT_MS_PACKAGE)
            if (workerExecutor == null || workerExecutor?.isShutdown == true) {
                workerExecutor = Executors.newSingleThreadScheduledExecutor()
            }
        }

        val prevHeadlights = headlightsOn
        readCarModeSetting()
        registerCarModeObserverIfNeeded()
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
        }
        unregisterCarModeObserver()
        unbindToolkitService()
    }

    fun release() {
        synchronized(lock) {
            released = true
            started = false
        }
        unregisterCarModeObserver()
        unbindToolkitService()
        synchronized(lock) {
            workerExecutor?.shutdownNow()
            workerExecutor = null
        }
    }

    fun isFytDetected(): Boolean = fytPackageInstalled || carModeSettingExists

    fun isHeadlightsOn(): Boolean? = headlightsOn

    fun getVoltage12v(): Double? = voltage12v

    fun getOutsideTempC(): Double? = outsideTempC

    fun getSnapshotJson(): JSONObject = JSONObject().apply {
        put("fytMcuDetected", isFytDetected())
        headlightsOn?.let { put("headlightsOn", it) } ?: put("headlightsOn", JSONObject.NULL)
        voltage12v?.let { put("voltage12v", it) }
        outsideTempC?.let { put("outsideTempC", it) }
        canTypeId?.let { put("canTypeId", it) }
    }

    private fun readCarModeSetting() {
        try {
            val value = Settings.System.getInt(appContext.contentResolver, SETTING_CAR_MODE)
            carModeSettingExists = true
            headlightsOn = value == 1
        } catch (_: Settings.SettingNotFoundException) {
            carModeSettingExists = false
            headlightsOn = if (fytPackageInstalled) false else null
        } catch (_: Exception) {
            headlightsOn = if (fytPackageInstalled) false else null
        }
    }

    private fun registerCarModeObserverIfNeeded() {
        if (carModeObserverRegistered) return
        if (!fytPackageInstalled && !carModeSettingExists) return
        try {
            val uri = Settings.System.getUriFor(SETTING_CAR_MODE) ?: return
            appContext.contentResolver.registerContentObserver(uri, false, carModeObserver)
            carModeObserverRegistered = true
        } catch (_: Exception) {
        }
    }

    private fun unregisterCarModeObserver() {
        if (!carModeObserverRegistered) return
        try {
            appContext.contentResolver.unregisterContentObserver(carModeObserver)
        } catch (_: Exception) {
        }
        carModeObserverRegistered = false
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
            try {
                exec.schedule(
                    {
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
        return try {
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
        return try {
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

    companion object {
        private const val SETTING_CAR_MODE = "car_mode"
        private const val FYT_MS_PACKAGE = "com.syu.ms"
        private const val FYT_TOOLKIT_ACTION = "com.syu.ms.toolkit"
        private const val FYT_TOOLKIT_CLASS = "app.ToolkitService"

        private const val DESCRIPTOR_TOOLKIT = "com.syu.ipc.IRemoteToolkit"
        private const val DESCRIPTOR_MODULE = "com.syu.ipc.IRemoteModule"
        private const val DESCRIPTOR_MODULE_CALLBACK = "com.syu.ipc.IModuleCallback"

        private const val TX_TOOLKIT_GET_MODULE = IBinder.FIRST_CALL_TRANSACTION
        private const val TX_MODULE_REGISTER = IBinder.FIRST_CALL_TRANSACTION + 2
        private const val TX_MODULE_UNREGISTER = IBinder.FIRST_CALL_TRANSACTION + 3
        private const val TX_CALLBACK_ON_UPDATE = IBinder.FIRST_CALL_TRANSACTION

        private const val FYT_MODULE_MAIN = 0
        private const val FYT_MODULE_CANBUS = 7
        private const val FYT_CODE_TEMP = 40
        private const val FYT_CODE_VOLT = 114
        private const val FYT_CODE_CANTYPE = 1000
    }
}
