package com.moondrive.launcher

import android.annotation.SuppressLint
import android.app.Activity
import android.app.role.RoleManager
import android.bluetooth.BluetoothAdapter
import android.content.ActivityNotFoundException
import android.content.BroadcastReceiver
import android.content.ComponentCallbacks2
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.ViewGroup
import android.view.KeyEvent
import android.webkit.ConsoleMessage
import android.webkit.GeolocationPermissions
import android.webkit.JsPromptResult
import android.webkit.JsResult
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.WebViewAssetLoader
import com.moondrive.launcher.bridge.BridgeResult
import com.moondrive.launcher.bridge.MoonDriveJsBridge
import com.moondrive.launcher.bridge.NativeEventDispatcher
import com.moondrive.launcher.bridge.SystemEventLog
import com.moondrive.launcher.media.HeadUnitBtMediaBridge
import com.moondrive.launcher.media.NativeMediaController
import com.moondrive.launcher.media.NativeMusicLibrary
import com.moondrive.launcher.media.NativeMusicPlayer
import com.moondrive.launcher.obd.BleTpmsManager
import com.moondrive.launcher.obd.ObdConnectionManager
import com.moondrive.launcher.system.AdaptiveRecoveryPolicy
import com.moondrive.launcher.system.HeartbeatRecoveryPolicy
import com.moondrive.launcher.system.AdaptiveRecoveryView
import com.moondrive.launcher.system.AnrTelemetryStore
import com.moondrive.launcher.system.AnrWatchdog
import com.moondrive.launcher.system.AppUpdateController
import com.moondrive.launcher.system.BluetoothProfileController
import com.moondrive.launcher.system.DeviceFeatureChecker
import com.moondrive.launcher.system.HeadUnitMcuMonitor
import com.moondrive.launcher.system.NativeLightSensorController
import com.moondrive.launcher.system.NativeLocationController
import com.moondrive.launcher.system.AutomotiveLifecycle
import com.moondrive.launcher.system.NativePhoneController
import com.moondrive.launcher.system.PermissionManager
import com.moondrive.launcher.system.SystemAudioController
import com.moondrive.launcher.system.SystemBrightnessController
import com.moondrive.launcher.system.SystemCapabilitiesProvider
import com.moondrive.launcher.system.WakeLockController
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.Collections
import java.util.concurrent.Executors
import java.util.concurrent.RejectedExecutionException

class MainActivity : AppCompatActivity() {

    private lateinit var rootContainer: FrameLayout
    private var coreReady = false
    private var webViewDestroyed = false
    private var uiReady = false
    private var hostResumed = false
    private val automotiveLifecycle = AutomotiveLifecycle()
    private val observedMediaKeys = Collections.synchronizedSet(mutableSetOf<Int>())
    @Volatile private var lastUiHeartbeatMs = 0L
    @Volatile private var heartbeatMisses = 0
    private var heartbeatWarned = false
    @Volatile private var heartbeatProbeAt = 0L
    private var lastFocusSyncAt = 0L
    private val heartbeatCheck = object : Runnable {
        override fun run() {
            if (!coreReady || !automotiveLifecycle.active || !uiReady || webViewDestroyed || recoveryView != null) return
            val age = android.os.SystemClock.elapsedRealtime() - lastUiHeartbeatMs
            if (age > 90_000L && !heartbeatWarned) {
                heartbeatWarned = true
                heartbeatMisses++
                systemEventLog.recordInternalOnly(
                    level = SystemEventLog.LEVEL_WARN, category = "system", code = "WEBVIEW_HEARTBEAT_MISSED",
                    operation = "uiHeartbeat", status = BridgeResult.STATUS_ERROR,
                    message = "WebView UI heartbeat absent for more than 90 seconds",
                )
            }
            val nowElapsed=android.os.SystemClock.elapsedRealtime()
            val focused=hasWindowFocus()
            val reverse=::mcuMonitor.isInitialized&&mcuMonitor.isReverseGear()==true
            if(focused&&!reverse&&age>=HeartbeatRecoveryPolicy.PROBE_AFTER_MS){
                if(heartbeatProbeAt==0L){
                    heartbeatProbeAt=nowElapsed
                    // A responsive page re-sends its normal authenticated heartbeat.
                    runCatching{webView.evaluateJavascript("window.dispatchEvent(new Event('moondrive:heartbeat-probe'))",null)}
                }else{
                    val prefs=getSharedPreferences("moondrive_adaptive_recovery",MODE_PRIVATE)
                    val now=System.currentTimeMillis()
                    if(isTrustedOriginLoaded&&HeartbeatRecoveryPolicy.canReload(automotiveLifecycle.active,focused,reverse,age,nowElapsed-heartbeatProbeAt,prefs.getLong("heartbeat_reload_at",0L),now)){
                        prefs.edit().putLong("heartbeat_reload_at",now).apply()
                        systemEventLog.recordInternalOnly(
                            level=SystemEventLog.LEVEL_WARN,category="webview",code="WEBVIEW_HEARTBEAT_RECOVERY",
                            operation="uiHeartbeat",status=BridgeResult.STATUS_SUCCESS,message="One guarded WebView reload after unsuccessful heartbeat probe",
                        )
                        heartbeatProbeAt=0L
                        webView.reload()
                        return
                    }
                }
            }else heartbeatProbeAt=0L
            mainUiHandler.postDelayed(this, 30_000L)
        }
    }
    private fun resetHeartbeat() {
        mainUiHandler.removeCallbacks(heartbeatCheck)
        lastUiHeartbeatMs = android.os.SystemClock.elapsedRealtime()
        heartbeatWarned = false
        heartbeatProbeAt=0L
        if (automotiveLifecycle.active && uiReady && !webViewDestroyed) mainUiHandler.postDelayed(heartbeatCheck, 30_000L)
    }

    private fun getAutomotiveStateJson(): JSONObject = JSONObject().apply {
        put("schemaVersion", 1)
        put("active", automotiveLifecycle.active && !webViewDestroyed && recoveryView == null)
        put("hostResumed", automotiveLifecycle.hostResumed)
        put("screenInteractive", automotiveLifecycle.screenInteractive)
        put("mcuSleeping", automotiveLifecycle.mcuSleeping)
        put("transitions", automotiveLifecycle.transitions)
        put("wakeCount", automotiveLifecycle.wakeCount)
        put("lastReason", automotiveLifecycle.lastReason)
        put("heartbeatMisses", heartbeatMisses)
        put("observedMediaKeys", org.json.JSONArray(synchronized(observedMediaKeys) { observedMediaKeys.map { KeyEvent.keyCodeToString(it) } }))
        put("rawCanAvailable", false)
        if (lastUiHeartbeatMs > 0) put("heartbeatAgeMs", (android.os.SystemClock.elapsedRealtime() - lastUiHeartbeatMs).coerceAtLeast(0))
        if (::mcuMonitor.isInitialized) put("mcu", mcuMonitor.getSnapshotJson())
        if (::locationController.isInitialized) put("gps", locationController.getQualityJson())
        if (::eventDispatcher.isInitialized) put("bridgeQueue", eventDispatcher.getQueueStats())
        if (::obdManager.isInitialized) put("obdConnected", obdManager.getStatusJson().optBoolean("connected"))
        if (::bleTpmsManager.isInitialized) put("tpmsConnected", bleTpmsManager.getStatusJson().optBoolean("connected"))
        if (::bluetoothController.isInitialized) put("bluetoothProfiles", bluetoothController.getProfilesStatusJson())
        if (::wakeLockController.isInitialized) put("wakeLockHeld", wakeLockController.isActive())
    }
    private var recoveryView: AdaptiveRecoveryView? = null
    private var appsRefreshRunning = false
    private var appsRefreshPending = false
    private val startupTimeout = Runnable {
        if (automotiveLifecycle.active && !uiReady && recoveryView == null && !isFinishing && !isDestroyed) {
            registerAdaptiveFailure()
            showAdaptiveRecovery()
        }
    }

    private lateinit var webView: WebView
    private var cockpitHost: OpenCockpit? = null
    fun panelCommand(action: String, slot: Int, data: String) {
        if (action == "canFilter") hardwareHub?.setBodyIds(data)
        else cockpitHost?.command(action, slot, data)
    }

    @Deprecated("System widget configuration returns through the host activity")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        cockpitHost?.result(requestCode, resultCode, data)
    }

    private var hardwareHub: HardwareHub? = null
    fun configurePeripherals() { hardwareHub?.configure() }
    private lateinit var eventDispatcher: NativeEventDispatcher
    private lateinit var systemEventLog: SystemEventLog
    private lateinit var permissionManager: PermissionManager
    private lateinit var featureChecker: DeviceFeatureChecker
    private lateinit var audioController: SystemAudioController
    private lateinit var brightnessController: SystemBrightnessController
    private lateinit var wakeLockController: WakeLockController
    private lateinit var bluetoothController: BluetoothProfileController
    private lateinit var obdManager: ObdConnectionManager
    private lateinit var bleTpmsManager: BleTpmsManager
    private lateinit var headUnitBtBridge: HeadUnitBtMediaBridge
    private lateinit var mediaController: NativeMediaController
    private lateinit var musicLibrary: NativeMusicLibrary
    private lateinit var musicPlayer: NativeMusicPlayer
    private var pendingMusicSource: String? = null
    private var musicReceiverRegistered = false
    private lateinit var locationController: NativeLocationController
    private lateinit var lightSensorController: NativeLightSensorController
    private lateinit var phoneController: NativePhoneController
    private lateinit var mcuMonitor: HeadUnitMcuMonitor
    private lateinit var anrTelemetryStore: AnrTelemetryStore
    private lateinit var anrWatchdog: AnrWatchdog
    private lateinit var appUpdateController: AppUpdateController
    private lateinit var capabilitiesProvider: SystemCapabilitiesProvider
    private lateinit var jsBridge: MoonDriveJsBridge

    private val mainUiHandler = Handler(Looper.getMainLooper())
    private val telemetryExecutor = Executors.newSingleThreadExecutor()
    private val appsExecutor = Executors.newSingleThreadExecutor()

    @Volatile
    private var lastAutoAnrUploadAtMs = 0L

    @Volatile
    private var fakeHomeResetPending = false

    private val fakeHomeCleanupRunnable = Runnable {
        finishFakeHomeReset()
    }

    @Volatile
    private var isTrustedOriginLoaded = false

    @Volatile
    private var currentMainFrameUrl: String? = null

    @Volatile
    private var bridgeAttached = false

    private var packageReceiverRegistered = false
    private var startupPermissionCheckDone = false

    private val pendingRuntimePermReqIds = Collections.synchronizedList(mutableListOf<String>())
    private val pendingSettingsReqIds = Collections.synchronizedList(mutableListOf<Pair<String, String>>())
    private val pendingHomeRoleReqIds = Collections.synchronizedList(mutableListOf<String>())
    private var pendingFileChooserCallback: ValueCallback<Array<Uri>>? = null

    private val packageChangeReceiver = object : BroadcastReceiver() {
        override fun onReceive(ctx: Context?, intent: Intent?) {
            if (!::jsBridge.isInitialized) return
            val changedPkg = intent?.data?.schemeSpecificPart
            if (!changedPkg.isNullOrBlank()) {
                jsBridge.invalidateAppIcon(changedPkg)
            }
            refreshInstalledApps()
        }
    }

    private val runtimePermissionsLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions(),
    ) { grants ->
        val resultJson = permissionManager.processRuntimeRequestResult(this, grants)
        val lastReq = resultJson.optJSONObject("lastRequest")
        val hasPermDenied = lastReq?.optBoolean("hasPermanentlyDenied") == true
        val hasDenied = lastReq?.optBoolean("hasDenied") == true

        val opStatus = when {
            hasPermDenied || hasDenied -> BridgeResult.STATUS_REJECTED
            else -> BridgeResult.STATUS_SUCCESS
        }
        val opMessage = when {
            hasPermDenied -> "Часть runtime-разрешений отклонена без повторного показа диалога"
            hasDenied -> "Пользователь отклонил запрос runtime-разрешения"
            else -> "Runtime-разрешения выданы"
        }

        if (lastReq != null) {
            systemEventLog.record(
                level = if (opStatus == BridgeResult.STATUS_SUCCESS) SystemEventLog.LEVEL_INFO else SystemEventLog.LEVEL_WARN,
                category = "permissions",
                code = when {
                    hasPermDenied -> "PERMISSION_PERMANENTLY_DENIED"
                    hasDenied -> "PERMISSION_DENIED"
                    else -> "PERMISSION_GRANTED"
                },
                operation = "requestRuntimePermissions",
                status = opStatus,
                message = opMessage,
            )
        }

        val reqIds: List<String>
        synchronized(pendingRuntimePermReqIds) {
            reqIds = pendingRuntimePermReqIds.toList()
            pendingRuntimePermReqIds.clear()
        }
        for (reqId in reqIds) {
            val opRes = if (opStatus == BridgeResult.STATUS_SUCCESS) {
                BridgeResult.success(
                    operation = "requestPermission",
                    message = opMessage,
                    extra = mapOf("granted" to true),
                    requestId = reqId,
                )
            } else {
                BridgeResult.rejected(
                    operation = "requestPermission",
                    reason = opMessage,
                    code = if (hasPermDenied) "PERMANENTLY_DENIED" else "PERMISSION_DENIED",
                    extra = mapOf("granted" to false, "permanentlyDenied" to hasPermDenied),
                    requestId = reqId,
                )
            }
            eventDispatcher.dispatchOperationResult(opRes)
        }

        if (isTrustedOriginLoaded) {
            eventDispatcher.dispatch("moondrive:permissions", resultJson)
        }
        locationController.syncRegistration()
        bluetoothController.start()
        phoneController.refreshOnResume()
        pushHardwareStateSync()
    }

    private val specialSettingsLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult(),
    ) {
        recheckPermissionsAfterSettings()
        if (::appUpdateController.isInitialized) {
            appUpdateController.onHostResume()
        }
        mediaController.refreshOnResume()
        locationController.syncRegistration()
        phoneController.refreshOnResume()
        pushHardwareStateSync()
    }

    private val homeRoleLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult(),
    ) {
        finishFakeHomeReset()
        val status = capabilitiesProvider.getLauncherStatusJson()
        val isDefault = status.optBoolean("isDefaultLauncher", false)
        val msg = if (isDefault) {
            "MoonDrive назначен главным экраном (HOME)"
        } else {
            "MoonDrive не выбран главным экраном"
        }
        systemEventLog.record(
            level = if (isDefault) SystemEventLog.LEVEL_INFO else SystemEventLog.LEVEL_WARN,
            category = "launcher",
            code = if (isDefault) "HOME_LAUNCHER_ASSIGNED" else "HOME_LAUNCHER_NOT_ASSIGNED",
            operation = "requestDefaultLauncher",
            status = if (isDefault) BridgeResult.STATUS_SUCCESS else BridgeResult.STATUS_REJECTED,
            message = msg,
            details = status,
        )

        val reqIds: List<String>
        synchronized(pendingHomeRoleReqIds) {
            reqIds = pendingHomeRoleReqIds.toList()
            pendingHomeRoleReqIds.clear()
        }
        for (reqId in reqIds) {
            val opRes = if (isDefault) {
                BridgeResult.success(
                    operation = "requestDefaultLauncher",
                    message = msg,
                    extra = mapOf("isDefaultLauncher" to true),
                    requestId = reqId,
                )
            } else {
                BridgeResult.rejected(
                    operation = "requestDefaultLauncher",
                    reason = msg,
                    code = "HOME_LAUNCHER_NOT_ASSIGNED",
                    extra = mapOf("isDefaultLauncher" to false),
                    requestId = reqId,
                )
            }
            eventDispatcher.dispatchOperationResult(opRes)
        }

        if (isTrustedOriginLoaded) {
            eventDispatcher.dispatch(
                "moondrive:launcher",
                JSONObject().apply {
                    put("action", "role_result")
                    put("launcher", status)
                },
            )
        }
        pushHardwareStateSync()
    }

    private val bluetoothEnableLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult(),
    ) {
        bluetoothController.start()
        pushHardwareStateSync()
    }

    private fun launchBluetoothEnableDialog(): Boolean {
        if (isFinishing || isDestroyed) return false
        return try {
            runOnUiThread {
                if (!isFinishing && !isDestroyed) {
                    bluetoothEnableLauncher.launch(Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE))
                }
            }
            true
        } catch (_: Exception) {
            false
        }
    }

    private val musicVisualizerPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { _ -> }
    private fun requestMusicVisualizerPermission() {
        if(isFinishing||isDestroyed)return
        val permission=android.Manifest.permission.RECORD_AUDIO
        if(ContextCompat.checkSelfPermission(this,permission)==PackageManager.PERMISSION_GRANTED)return
        runCatching{musicVisualizerPermission.launch(permission)}
    }

    private val musicPicker = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val source = pendingMusicSource ?: return@registerForActivityResult
        pendingMusicSource = null
        if (!::musicLibrary.isInitialized || result.resultCode != Activity.RESULT_OK) return@registerForActivityResult
        val data = result.data ?: return@registerForActivityResult
        musicLibrary.add(extractFileChooserUris(result.resultCode, data)?.toList().orEmpty(), source, data.flags)
    }

    private fun pickMusic(source: String) {
        if (pendingMusicSource != null || source !in setOf("local", "usb") || isDestroyed || isFinishing) return
        val intent = if (source == "usb") Intent(Intent.ACTION_OPEN_DOCUMENT_TREE) else Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "*/*"
            putExtra(Intent.EXTRA_MIME_TYPES,arrayOf("audio/*","application/x-mpegurl","application/vnd.apple.mpegurl"))
            putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
        }
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
        pendingMusicSource = source
        try { musicPicker.launch(intent) } catch (_: Exception) {
            // Some restricted OEM document providers do not expose folder picking.
            try { musicPicker.launch(Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE); type = "audio/*"
                putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
            }) } catch (_: Exception) {
                try { musicPicker.launch(Intent(Intent.ACTION_GET_CONTENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE); type = "audio/*"
                    putExtra(Intent.EXTRA_ALLOW_MULTIPLE,true)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }) } catch (_: Exception) { pendingMusicSource = null; android.widget.Toast.makeText(this,getString(R.string.music_picker_unavailable),android.widget.Toast.LENGTH_SHORT).show() }
            }
        }
    }

    private val musicVolumeReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (!::musicLibrary.isInitialized || !::musicPlayer.isInitialized) return
            when (intent?.action) {
                Intent.ACTION_MEDIA_MOUNTED -> musicLibrary.volumeChanged()
                Intent.ACTION_MEDIA_EJECT, Intent.ACTION_MEDIA_UNMOUNTED, Intent.ACTION_MEDIA_REMOVED,
                Intent.ACTION_MEDIA_BAD_REMOVAL -> { musicPlayer.volumeRemoved(intent?.data?.path); musicLibrary.volumeChanged() }
            }
        }
    }
    private fun registerMusicReceiver() {
        if (musicReceiverRegistered) return
        val filter = IntentFilter().apply {
            addAction(Intent.ACTION_MEDIA_MOUNTED); addAction(Intent.ACTION_MEDIA_EJECT)
            addAction(Intent.ACTION_MEDIA_UNMOUNTED); addAction(Intent.ACTION_MEDIA_REMOVED)
            addAction(Intent.ACTION_MEDIA_BAD_REMOVAL); addDataScheme("file")
        }
        runCatching {
            ContextCompat.registerReceiver(this, musicVolumeReceiver, filter, ContextCompat.RECEIVER_NOT_EXPORTED)
            musicReceiverRegistered = true
        }
    }

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult(),
    ) { result ->
        val callback = pendingFileChooserCallback
        pendingFileChooserCallback = null
        if (callback == null) return@registerForActivityResult

        val uris = extractFileChooserUris(result.resultCode, result.data)
        try {
            callback.onReceiveValue(uris)
        } catch (_: Exception) {
            // WebView already destroyed or callback expired
        }
    }

    private fun extractFileChooserUris(resultCode: Int, data: Intent?): Array<Uri>? {
        if (resultCode != Activity.RESULT_OK || data == null) {
            return null
        }
        val uris = mutableListOf<Uri>()
        val clipData = data.clipData
        if (clipData != null && clipData.itemCount > 0) {
            for (i in 0 until clipData.itemCount) {
                clipData.getItemAt(i)?.uri?.let { uris.add(it) }
            }
        }
        val singleData = data.data
        if (uris.isEmpty() && singleData != null) {
            uris.add(singleData)
        }
        if (uris.isEmpty()) {
            val parsed = WebChromeClient.FileChooserParams.parseResult(resultCode, data)
            if (parsed != null && parsed.isNotEmpty()) {
                uris.addAll(parsed)
            }
        }
        return if (uris.isNotEmpty()) uris.toTypedArray() else null
    }

    private fun buildFileChooserIntent(acceptTypes: List<String>, allowMultiple: Boolean): Intent {
        val wantsAudio = acceptTypes.any { it.startsWith("audio/") || it == "audio/*" }
        val primaryType = when {
            wantsAudio -> "audio/*"
            acceptTypes.isNotEmpty() && acceptTypes.all { it.startsWith("image/") } -> "image/*"
            else -> "*/*"
        }
        return Intent(Intent.ACTION_GET_CONTENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = primaryType
            if (allowMultiple) {
                putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (savedInstanceState == null) ConnectedNav.accept(intent)
        pendingMusicSource = savedInstanceState?.getString("pendingMusicSource")

        FakeHomeActivity.disable(this)
        configureAutomotiveWindow()

        rootContainer = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#0B0B0D"))
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
        }

        setContentView(rootContainer)
        ViewCompat.setOnApplyWindowInsetsListener(rootContainer) { view, insets ->
            val safe = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            if (view.paddingLeft != safe.left || view.paddingTop != safe.top ||
                view.paddingRight != safe.right || view.paddingBottom != safe.bottom) {
                view.setPadding(safe.left, safe.top, safe.right, safe.bottom)
            }
            insets
        }
        ViewCompat.requestApplyInsets(rootContainer)
        setupBackNavigation()
        if (AdaptiveRecoveryPolicy.shouldRecover(readAdaptiveFailure(), System.currentTimeMillis())) {
            showAdaptiveRecovery()
            return
        }
        try {
            webView = WebView(this).apply {
                setBackgroundColor(Color.parseColor("#0B0B0D"))
                layoutParams = FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT,
                    FrameLayout.LayoutParams.MATCH_PARENT,
                )
            }
            rootContainer.addView(webView)
        } catch (_: Throwable) {
            registerAdaptiveFailure()
            showAdaptiveRecovery()
            return
        }

        eventDispatcher = NativeEventDispatcher(
            webView = webView,
            trustedHost = TRUSTED_HOST,
            trustedPathPrefix = TRUSTED_PATH_PREFIX,
        )
        hardwareHub = HardwareHub(this,eventDispatcher)
        cockpitHost = runCatching { OpenCockpit(this, rootContainer, webView, eventDispatcher, savedInstanceState) }.getOrNull()
        systemEventLog = SystemEventLog(eventDispatcher).also {
            eventDispatcher.attachEventLog(it)
        }
        anrTelemetryStore = AnrTelemetryStore(File(filesDir, "anr_telemetry.json"))
        anrWatchdog = AnrWatchdog(
            systemEventLog = systemEventLog,
            telemetryStore = anrTelemetryStore,
            eventDispatcher = eventDispatcher,
            deviceInfoProvider = { buildAnrDeviceInfoJson() },
            onStallRecorded = { _ -> maybeAutoUploadAnrTelemetry() },
        )
        permissionManager = PermissionManager(this)
        featureChecker = DeviceFeatureChecker(this)

        audioController = SystemAudioController(this) { newVolume, muted ->
            eventDispatcher.dispatch(
                "moondrive:hardware",
                JSONObject().apply {
                    put("volume", newVolume)
                    put("isMuted", muted)
                },
            )
            systemEventLog.record(
                level = SystemEventLog.LEVEL_INFO,
                category = "audio",
                code = "EXTERNAL_VOLUME_CHANGED",
                operation = "audioObserver",
                status = BridgeResult.STATUS_SUCCESS,
                message = "Внешнее изменение системной громкости: $newVolume%${if (muted) " (без звука)" else ""}",
            )
        }

        brightnessController = SystemBrightnessController(this) { newBrightness, autoMode ->
            eventDispatcher.dispatch(
                "moondrive:hardware",
                JSONObject().apply {
                    put("brightness", newBrightness)
                    put("brightnessAutoMode", autoMode)
                },
            )
            systemEventLog.record(
                level = SystemEventLog.LEVEL_INFO,
                category = "brightness",
                code = "EXTERNAL_BRIGHTNESS_CHANGED",
                operation = "brightnessObserver",
                status = BridgeResult.STATUS_SUCCESS,
                message = "Внешнее изменение яркости экрана: $newBrightness%${if (autoMode) " (авто)" else ""}",
            )
        }

        wakeLockController = WakeLockController(this, systemEventLog).apply {
            attachCrashSafetyHandler(window)
        }

        obdManager = ObdConnectionManager(
            context = this,
            permissionManager = permissionManager,
            eventDispatcher = eventDispatcher,
            systemEventLog = systemEventLog,
            onStateChanged = { pushHardwareStateSync() },
        )

        bleTpmsManager = BleTpmsManager(
            context = this,
            permissionManager = permissionManager,
            eventDispatcher = eventDispatcher,
            systemEventLog = systemEventLog,
            onStateChanged = { pushHardwareStateSync() },
        )

        bluetoothController = BluetoothProfileController(
            context = this,
            permissionManager = permissionManager,
            eventDispatcher = eventDispatcher,
            systemEventLog = systemEventLog,
            activeObdAddressProvider = { obdManager.getActiveBluetoothAddress() },
            onStateChanged = { pushHardwareStateSync() },
        )

        headUnitBtBridge = HeadUnitBtMediaBridge(this) {
            if (::mediaController.isInitialized) {
                mediaController.refreshFromHeadUnitBt()
            }
        }

        mediaController = NativeMediaController(
            context = this,
            permissionManager = permissionManager,
            eventDispatcher = eventDispatcher,
            systemEventLog = systemEventLog,
            headUnitBtBridge = headUnitBtBridge,
        )

        musicLibrary = NativeMusicLibrary(this) {
            eventDispatcher.dispatch("moondrive:music-library", JSONObject())
        }
        musicPlayer = NativeMusicPlayer(this, musicLibrary) {
            eventDispatcher.dispatch("moondrive:music-player", JSONObject())
        }
        registerMusicReceiver()

        locationController = NativeLocationController(
            context = this,
            permissionManager = permissionManager,
            eventDispatcher = eventDispatcher,
        )

        lightSensorController = NativeLightSensorController(
            context = this,
            eventDispatcher = eventDispatcher,
        )

        phoneController = NativePhoneController(
            context = this,
            permissionManager = permissionManager,
            eventDispatcher = eventDispatcher,
            systemEventLog = systemEventLog,
        )

        mcuMonitor = HeadUnitMcuMonitor(
            context = this,
            onBody = { signals ->
                if (isTrustedOriginLoaded && automotiveLifecycle.active) eventDispatcher.dispatch("moondrive:body-mcu", signals)
            },
            onSleepStateChanged = { sleeping ->
                if (coreReady && !isFinishing && !isDestroyed) {
                    val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                    if (sleeping) musicPlayer.sleep(true, prefs.getBoolean(PREF_AUTO_PAUSE_ON_SLEEP, true), false)
                    if (sleeping) {
                        mediaController.clearSleepResume()
                        if (prefs.getBoolean(PREF_AUTO_PAUSE_ON_SLEEP, true)) mediaController.pauseIfPlaying()
                    }
                    reconcileAutomotiveState("mcu_sleep", sleeping = sleeping)
                    if (!sleeping) {
                        musicPlayer.sleep(false, prefs.getBoolean(PREF_AUTO_PAUSE_ON_SLEEP, true), prefs.getBoolean(PREF_AUTO_RESUME_ON_WAKE, false))
                        if (prefs.getBoolean(PREF_AUTO_RESUME_ON_WAKE, false)) mediaController.resumeIfPausedBySleep()
                        else mediaController.clearSleepResume()
                    }
                }
            },
            onScreenStateChanged = { interactive ->
                if (coreReady && !isFinishing && !isDestroyed) reconcileAutomotiveState("screen", screen = interactive)
            },
        ) { snapshot ->
            if (isTrustedOriginLoaded) {
                eventDispatcher.dispatch("moondrive:mcu", snapshot)
                pushHardwareStateSync()
            }
        }

        capabilitiesProvider = SystemCapabilitiesProvider(
            context = this,
            audioController = audioController,
            brightnessController = brightnessController,
            permissionManager = permissionManager,
            featureChecker = featureChecker,
            wakeLockController = wakeLockController,
            eventLog = systemEventLog,
            btControllerProvider = { bluetoothController },
            mcuMonitorProvider = { mcuMonitor },
            btMediaBridgeProvider = { headUnitBtBridge },
            onExternalSystemStateChanged = { pushHardwareStateSync() },
            onWifiStateChanged = { pushWifiStateSync() },
            onLaunchBtEnableDialog = { launchBluetoothEnableDialog() },
        )

        appUpdateController = AppUpdateController(
            context = this,
            permissionManager = permissionManager,
            eventDispatcher = eventDispatcher,
            systemEventLog = systemEventLog,
            trustedOriginFlag = { isTrustedOriginLoaded },
            onOpenInstallPermissionSettings = { reqId ->
                launchSpecialPermissionSettings(PermissionManager.KEY_INSTALL_PACKAGES, reqId)
            },
        )

        jsBridge = MoonDriveJsBridge(
            context = this,
            webView = webView,
            activityProvider = { this },
            windowProvider = { window },
            trustedOriginFlag = { isTrustedOriginLoaded },
            currentMainFrameUrlProvider = { currentMainFrameUrl },
            permissionManager = permissionManager,
            featureChecker = featureChecker,
            audioController = audioController,
            brightnessController = brightnessController,
            wakeLockController = wakeLockController,
            capabilitiesProvider = capabilitiesProvider,
            bluetoothController = bluetoothController,
            obdManager = obdManager,
            bleTpmsManager = bleTpmsManager,
            mediaController = mediaController,
            musicLibrary = musicLibrary,
            musicPlayer = musicPlayer,
            onPickMusic = { source -> pickMusic(source) },
            onRequestMusicVisualizer = { requestMusicVisualizerPermission() },
            locationController = locationController,
            phoneController = phoneController,
            eventDispatcher = eventDispatcher,
            systemEventLog = systemEventLog,
            mcuMonitor = mcuMonitor,
            lightSensorController = lightSensorController,
            anrWatchdog = anrWatchdog,
            anrTelemetryStore = anrTelemetryStore,
            anrConfigProvider = { readAnrTelemetryConfig() },
            onSetAnrTelemetryConfig = { url, auto -> saveAnrTelemetryConfig(url, auto) },
            onUploadAnrTelemetry = { url, reqId -> uploadAnrTelemetry(url, reqId, isAuto = false) },
            appUpdateController = appUpdateController,
            onRequestRuntimePermissions = { keys, reqId -> launchRuntimePermissionsRequest(keys, reqId) },
            onOpenPermissionSettings = { key, reqId -> launchSpecialPermissionSettings(key, reqId) },
            onRequestDefaultLauncher = { reqId -> requestHomeLauncherRoleOrChooser(reqId) },
            onUiReady = { onAdaptiveUiReady() },
            onUiHeartbeat = {
                lastUiHeartbeatMs = android.os.SystemClock.elapsedRealtime()
                heartbeatWarned = false
                heartbeatProbeAt=0L
            },
            automotiveStateProvider = { getAutomotiveStateJson() },
            onAppsRefresh = { refreshInstalledApps() },
        )

        configureWebView(webView)
        coreReady = true

        obdManager.start()
        bleTpmsManager.start()
        obdManager.onHostPause()
        bleTpmsManager.onHostPause()
        bluetoothController.start()
        headUnitBtBridge.start()
        mcuMonitor.start()
        anrWatchdog.start()
        mediaController.start()
        phoneController.start()

        systemEventLog.record(
            level = SystemEventLog.LEVEL_INFO,
            category = "system",
            code = "CORE_INITIALIZED",
            operation = "onCreate",
            status = BridgeResult.STATUS_SUCCESS,
            message = "Android Core инициализирован (${Build.MANUFACTURER} ${Build.MODEL}, Android ${Build.VERSION.RELEASE})",
        )

        updateTrustedOriginState(ENTRY_URL, webView)
        webView.loadUrl(ENTRY_URL)
    }

    private val consumedMusicKeys=mutableSetOf<Int>()
    private var wheelBindings = emptySet<String>()
    private var learnUntil = 0L
    private val wheelDown = mutableMapOf<Int, Long>()
    private val pendingTap = mutableMapOf<Int, Runnable>()

    fun bindWheel(raw: String, learn: Boolean) {
        clearWheelEvents()
        wheelBindings = runCatching {
            JSONObject(raw).keys().asSequence().filter { it.matches(Regex("[0-9]{1,3}:(tap|double|hold)")) }.take(96).toSet()
        }.getOrDefault(emptySet())
        learnUntil = if (learn) android.os.SystemClock.uptimeMillis() + 12000L else 0L
    }

    private fun clearWheelEvents() {
        for (callback in pendingTap.values) mainUiHandler.removeCallbacks(callback)
        pendingTap.clear()
        wheelDown.clear()
        learnUntil = 0L
    }

    private fun sendWheel(name: String, value: String) {
        if (isTrustedOriginLoaded && uiReady && !webViewDestroyed && hasWindowFocus()) {
            webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('$name',{detail:'$value'}))", null)
        }
    }

    private fun wheelEvent(e: KeyEvent): Boolean {
        val key = e.keyCode
        // System, volume, emergency, phone and text keys always keep their platform behavior.
        if (key !in 85..90 && key !in 126..130 && key !in 131..142 &&
            key !in 188..203 && key !in 96..110 && key != KeyEvent.KEYCODE_HEADSETHOOK &&
            key != KeyEvent.KEYCODE_VOICE_ASSIST && key != KeyEvent.KEYCODE_MEDIA_AUDIO_TRACK) return false
        if (!uiReady || webViewDestroyed || !isTrustedOriginLoaded || recoveryView != null) return false
        if (e.action == KeyEvent.ACTION_DOWN) {
            if (key in wheelDown) return true
            if (e.repeatCount > 0) return false
            val learning = android.os.SystemClock.uptimeMillis() < learnUntil
            if (!learning && "$key:tap" !in wheelBindings) return false
            wheelDown[key] = if (learning) -1L else e.eventTime
            return true
        }
        if (e.action != KeyEvent.ACTION_UP) return false
        val start = wheelDown.remove(key) ?: return false
        if (e.isCanceled) return true
        if (start < 0) {
            learnUntil = 0
            sendWheel("md-learn", key.toString())
            return true
        }
        if (e.eventTime - start >= 600 && "$key:hold" in wheelBindings) {
            sendWheel("md-wheel", "$key:hold")
        } else if ("$key:double" in wheelBindings) {
            val old = pendingTap.remove(key)
            if (old != null) {
                mainUiHandler.removeCallbacks(old)
                sendWheel("md-wheel", "$key:double")
            } else {
                val callback = Runnable { pendingTap.remove(key); sendWheel("md-wheel", "$key:tap") }
                pendingTap[key] = callback
                mainUiHandler.postDelayed(callback, 330)
            }
        } else sendWheel("md-wheel", "$key:tap")
        return true
    }
    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (wheelEvent(event)) return true
        val key=event.keyCode
        val music=key in setOf(KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE,KeyEvent.KEYCODE_MEDIA_PLAY,KeyEvent.KEYCODE_MEDIA_PAUSE,KeyEvent.KEYCODE_MEDIA_NEXT,KeyEvent.KEYCODE_MEDIA_PREVIOUS)
        if(music&&event.action==KeyEvent.ACTION_UP&&consumedMusicKeys.remove(key))return true
        if(music&&event.action==KeyEvent.ACTION_DOWN&&key in consumedMusicKeys)return true
        if(music&&event.action==KeyEvent.ACTION_DOWN&&event.repeatCount==0&&::musicPlayer.isInitialized&&::mediaController.isInitialized&&!mediaController.getExternalMediaStateJson().optBoolean("isPlaying",false)&&musicPlayer.handleMediaKey(key)){
            consumedMusicKeys.add(key);observedMediaKeys.add(key);return true
        }
        if (event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0 && event.keyCode in setOf(
                KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE, KeyEvent.KEYCODE_MEDIA_PLAY, KeyEvent.KEYCODE_MEDIA_PAUSE,
                KeyEvent.KEYCODE_MEDIA_NEXT, KeyEvent.KEYCODE_MEDIA_PREVIOUS,
                KeyEvent.KEYCODE_VOLUME_UP, KeyEvent.KEYCODE_VOLUME_DOWN, KeyEvent.KEYCODE_VOLUME_MUTE,
            )) {
            observedMediaKeys.add(event.keyCode)
        }
        // Observe only events delivered to the Activity; Android keeps ownership
        // of media/volume routing. Do not swallow or simulate steering buttons.
        return super.dispatchKeyEvent(event)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        ConnectedNav.accept(intent)
        if (coreReady && isTrustedOriginLoaded) eventDispatcher.dispatch("moondrive:incoming", JSONObject())
        setIntent(intent)
        if (!coreReady || recoveryView != null) return
        if (intent.hasCategory(Intent.CATEGORY_HOME) || intent.action == Intent.ACTION_MAIN) {
            if (isTrustedOriginLoaded) {
                eventDispatcher.dispatch(
                    "moondrive:launcher",
                    JSONObject().apply {
                        put("action", "home_pressed")
                        put("launcher", capabilitiesProvider.getLauncherStatusJson())
                    },
                )
            }
        }
    }

    override fun onStart() {
        super.onStart()
        if (!coreReady) return
        audioController.register()
        brightnessController.registerObserver()
        capabilitiesProvider.registerReceivers()
        bluetoothController.start()
        headUnitBtBridge.start()
        mcuMonitor.start()
        anrWatchdog.start()
        phoneController.start()
        registerPackageReceiver()
    }

    private fun reconcileAutomotiveState(
        reason: String,
        screen: Boolean = automotiveLifecycle.screenInteractive,
        sleeping: Boolean = automotiveLifecycle.mcuSleeping,
        force: Boolean = false,
    ) {
        if (!coreReady) return
        val changed = automotiveLifecycle.update(hostResumed, screen, sleeping, reason)
        if (!changed && !force) {
            if (!screen || sleeping) obdManager.finishBlePause()
            return
        }
        val active = automotiveLifecycle.active && recoveryView == null && !webViewDestroyed
        hardwareHub?.setActive(active)
        cockpitHost?.setActive(active && isTrustedOriginLoaded)
        if (uiReady && !webViewDestroyed) {
            eventDispatcher.dispatch("moondrive:lifecycle", JSONObject().put("foreground", active).put("reason", reason))
        }
        resetHeartbeat()
        if (::musicPlayer.isInitialized) {
            musicPlayer.setHostActive(active)
            if (reason == "screen" && !screen && !sleeping) {
                val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                musicPlayer.sleep(true, prefs.getBoolean(PREF_AUTO_PAUSE_ON_SLEEP, true), false)
            } else if (reason == "screen" && screen && !sleeping) {
                val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                musicPlayer.sleep(false, prefs.getBoolean(PREF_AUTO_PAUSE_ON_SLEEP, true), prefs.getBoolean(PREF_AUTO_RESUME_ON_WAKE, false))
            }
        }
        appUpdateController.setHostActive(active)
        wakeLockController.setHostActive(active, window)
        anrWatchdog.setForegroundActive(active)
        if (active) {
            webView.onResume()
            obdManager.onHostResume()
            bleTpmsManager.onHostResume()
            mediaController.refreshOnResume()
            musicLibrary.refreshIfDue()
            locationController.setHostActive(true)
            locationController.pushCurrentState()
            bluetoothController.start()
            lightSensorController.start()
            lightSensorController.pushCurrentState()
            phoneController.refreshOnResume()
            pushHardwareStateSync()
            if (uiReady) {
                refreshInstalledApps()
                maybeAutoRequestRuntimePermissions()
            } else scheduleAdaptiveTimeout()
        } else {
            mainUiHandler.removeCallbacks(startupTimeout)
            if (!webViewDestroyed) webView.onPause()
            obdManager.onHostPause(allowBleGrace = reason == "android_pause" && screen && !sleeping && !isFinishing)
            bleTpmsManager.onHostPause()
            bluetoothController.stopDiscovery()
            locationController.stop()
            lightSensorController.stop()
        }
        systemEventLog.recordInternalOnly(
            level = SystemEventLog.LEVEL_INFO, category = "system", code = "AUTOMOTIVE_LIFECYCLE",
            operation = reason, status = BridgeResult.STATUS_SUCCESS,
            message = if (active) "Automotive Core: active" else "Automotive Core: suspended",
        )
    }

    override fun onResume() {
        super.onResume()
        hostResumed = true
        if (!coreReady) return
        recheckPermissionsAfterSettings()
        reconcileAutomotiveState("android_resume", mcuMonitor.isScreenInteractive(), mcuMonitor.getSleepState() == "sleeping")
        if (automotiveLifecycle.active && ::appUpdateController.isInitialized) appUpdateController.onHostResume()
    }

    override fun onWindowFocusChanged(hasFocus:Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if(!coreReady||!hasFocus||!automotiveLifecycle.active||webViewDestroyed||recoveryView!=null||!uiReady)return
        if(mcuMonitor.isReverseGear()==true)return
        val now=android.os.SystemClock.elapsedRealtime()
        if(now-lastFocusSyncAt<2000L)return
        lastFocusSyncAt=now
        resetHeartbeat()
        locationController.pushCurrentState()
        pushHardwareStateSync()
        mediaController.refreshOnResume()
    }

    override fun onPause() {
        clearWheelEvents()
        hostResumed = false
        mainUiHandler.removeCallbacks(startupTimeout)
        if (coreReady) reconcileAutomotiveState("android_pause")
        super.onPause()
    }

    override fun onStop() {
        if (!coreReady) { super.onStop(); return }
        obdManager.finishBlePause()
        anrWatchdog.setForegroundActive(false)
        wakeLockController.releaseOnPauseOrStop(window, isFinishing)
        audioController.unregister()
        brightnessController.unregisterObserver()
        capabilitiesProvider.unregisterReceivers()
        headUnitBtBridge.stop()
        // Keep the low-rate MCU monitor registered while the Activity is stopped.
        lightSensorController.stop()
        // Keep the package receiver until destroy so background installs invalidate icons.
        super.onStop()
    }

    override fun onTrimMemory(level: Int) {
        super.onTrimMemory(level)
        if (!::jsBridge.isInitialized) return
        @Suppress("DEPRECATION")
        val shouldFullClear = level >= ComponentCallbacks2.TRIM_MEMORY_MODERATE ||
            level == ComponentCallbacks2.TRIM_MEMORY_RUNNING_CRITICAL ||
            level == ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW
        if (shouldFullClear && uiReady && !webViewDestroyed) eventDispatcher.dispatch("moondrive:memory-pressure", JSONObject().put("level", level))
        val cleared = when {
            shouldFullClear -> jsBridge.clearAppIconCache()
            level >= ComponentCallbacks2.TRIM_MEMORY_UI_HIDDEN ->
                jsBridge.trimAppIconCache(MoonDriveJsBridge.APP_ICON_CACHE_TRIM_SIZE)
            else -> 0
        }
        if (cleared > 0 && ::systemEventLog.isInitialized) {
            systemEventLog.recordInternalOnly(
                level = SystemEventLog.LEVEL_INFO,
                category = "system",
                code = "ICON_CACHE_TRIMMED",
                operation = "onTrimMemory",
                status = BridgeResult.STATUS_SUCCESS,
                message = "Кэш иконок освобождён ($cleared) по сигналу памяти (level=$level)",
            )
        }
    }

    override fun onLowMemory() {
        super.onLowMemory()
        if (::jsBridge.isInitialized) {
            if (uiReady && !webViewDestroyed) eventDispatcher.dispatch("moondrive:memory-pressure", JSONObject().put("level", 100))
            val cleared = jsBridge.clearAppIconCache()
            if (cleared > 0 && ::systemEventLog.isInitialized) {
                systemEventLog.recordInternalOnly(
                    level = SystemEventLog.LEVEL_WARN,
                    category = "system",
                    code = "LOW_MEMORY_CACHE_CLEARED",
                    operation = "onLowMemory",
                    status = BridgeResult.STATUS_SUCCESS,
                    message = "Кэш иконок сброшен при onLowMemory ($cleared)",
                )
            }
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        outState.putString("pendingMusicSource", pendingMusicSource)
        cockpitHost?.save(outState)
        super.onSaveInstanceState(outState)
    }

    override fun onDestroy() {
        cockpitHost?.close()
        cockpitHost = null
        hardwareHub?.close()
        mainUiHandler.removeCallbacks(heartbeatCheck)
        mainUiHandler.removeCallbacks(startupTimeout)
        recoveryView?.dispose()
        if (!coreReady) {
            destroyAdaptiveWebView()
            telemetryExecutor.shutdownNow()
            appsExecutor.shutdownNow()
            super.onDestroy()
            return
        }
        unregisterPackageReceiver()
        finishFakeHomeReset()
        anrWatchdog.release()
        if (::appUpdateController.isInitialized) {
            appUpdateController.release()
        }
        telemetryExecutor.shutdownNow()
        appsExecutor.shutdownNow()
        pendingFileChooserCallback?.let { cb ->
            pendingFileChooserCallback = null
            try {
                cb.onReceiveValue(null)
            } catch (_: Exception) {
            }
        }
        wakeLockController.releaseAll(window)
        wakeLockController.detachCrashSafetyHandler()
        obdManager.release()
        bleTpmsManager.release()
        bluetoothController.release()
        headUnitBtBridge.release()
        mcuMonitor.release()
        if (musicReceiverRegistered) { runCatching { unregisterReceiver(musicVolumeReceiver) }; musicReceiverRegistered = false }
        if (::musicPlayer.isInitialized) musicPlayer.release()
        if (::musicLibrary.isInitialized) musicLibrary.release()
        mediaController.release()
        locationController.stop()
        lightSensorController.release()
        phoneController.release()
        destroyAdaptiveWebView()
        super.onDestroy()
    }

    private fun readAnrTelemetryConfig(): Pair<String, Boolean> {
        val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val url = prefs.getString(PREF_ANR_ENDPOINT, "")?.trim().orEmpty()
        val auto = prefs.getBoolean(PREF_ANR_AUTO_UPLOAD, false)
        return url to auto
    }

    private fun saveAnrTelemetryConfig(endpointUrl: String, autoUpload: Boolean) {
        getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(PREF_ANR_ENDPOINT, endpointUrl.trim())
            .putBoolean(PREF_ANR_AUTO_UPLOAD, autoUpload)
            .apply()
    }

    private fun buildAnrDeviceInfoJson(): JSONObject {
        val appVer = try {
            val info = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                packageManager.getPackageInfo(packageName, PackageManager.PackageInfoFlags.of(0))
            } else {
                @Suppress("DEPRECATION")
                packageManager.getPackageInfo(packageName, 0)
            }
            info.versionName ?: ""
        } catch (_: Throwable) {
            ""
        }
        return JSONObject().apply {
            put("appVersion", appVer)
            put("packageName", packageName)
            put("manufacturer", Build.MANUFACTURER ?: "")
            put("model", Build.MODEL ?: "")
            put("androidRelease", Build.VERSION.RELEASE ?: "")
            put("sdkInt", Build.VERSION.SDK_INT)
        }
    }

    private fun maybeAutoUploadAnrTelemetry() {
        val (endpoint, autoUpload) = readAnrTelemetryConfig()
        if (!autoUpload || !AnrTelemetryStore.isValidHttpsEndpoint(endpoint)) return
        val now = SystemClock.elapsedRealtime()
        if (lastAutoAnrUploadAtMs > 0L && now - lastAutoAnrUploadAtMs < ANR_AUTO_UPLOAD_COOLDOWN_MS) {
            return
        }
        lastAutoAnrUploadAtMs = now
        uploadAnrTelemetry(endpoint, null, isAuto = true)
    }

    private fun uploadAnrTelemetry(
        endpointUrl: String?,
        requestId: String?,
        isAuto: Boolean,
    ): JSONObject {
        val (savedUrl, savedAuto) = readAnrTelemetryConfig()
        val targetUrl = endpointUrl?.trim()?.takeIf { it.isNotEmpty() } ?: savedUrl
        if (!AnrTelemetryStore.isValidHttpsEndpoint(targetUrl)) {
            val rejected = BridgeResult.rejected(
                operation = "uploadAnrTelemetry",
                reason = "Укажите корректный HTTPS URL endpoint для телеметрии ANR",
                code = "INVALID_ENDPOINT_URL",
                requestId = requestId,
            )
            if (!requestId.isNullOrBlank()) {
                eventDispatcher.dispatchOperationResult(rejected)
            }
            return rejected
        }

        if (isDestroyed || isFinishing || telemetryExecutor.isShutdown) {
            return BridgeResult.unavailable(
                operation = "uploadAnrTelemetry",
                reason = "Сервис отправки телеметрии остановлен",
                code = "EXECUTOR_SHUTDOWN",
                requestId = requestId,
            )
        }

        val bundle = anrTelemetryStore.buildExportBundleJson(
            watchdogStats = anrWatchdog.getStatsJson(),
            deviceInfo = buildAnrDeviceInfoJson(),
            recentSystemEvents = systemEventLog.getAllJsonArray(),
        )
        val payloadBytes = bundle.toString().toByteArray(Charsets.UTF_8)

        try {
            telemetryExecutor.execute {
            var conn: HttpURLConnection? = null
            try {
                conn = (URL(targetUrl).openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    connectTimeout = 10_000
                    readTimeout = 10_000
                    doOutput = true
                    setRequestProperty("Content-Type", "application/json; charset=utf-8")
                    setRequestProperty("Accept", "application/json")
                    setFixedLengthStreamingMode(payloadBytes.size)
                }
                conn.outputStream.use { out ->
                    out.write(payloadBytes)
                }
                val code = conn.responseCode
                val ok = code in 200..299
                val msg = if (ok) {
                    "Телеметрия ANR отправлена (HTTP $code)"
                } else {
                    "Endpoint ответил ошибкой HTTP $code"
                }
                anrTelemetryStore.recordUploadOutcome(ok, msg)
                systemEventLog.record(
                    level = if (ok) SystemEventLog.LEVEL_INFO else SystemEventLog.LEVEL_WARN,
                    category = "watchdog",
                    code = if (ok) "ANR_TELEMETRY_UPLOADED" else "ANR_TELEMETRY_HTTP_ERROR",
                    operation = if (isAuto) "autoUploadAnrTelemetry" else "uploadAnrTelemetry",
                    status = if (ok) BridgeResult.STATUS_SUCCESS else BridgeResult.STATUS_ERROR,
                    message = msg,
                )
                if (isTrustedOriginLoaded) {
                    eventDispatcher.dispatch(
                        AnrWatchdog.EVENT_ANR_TELEMETRY,
                        anrWatchdog.getTelemetryJson(savedUrl, savedAuto),
                    )
                }
                if (!requestId.isNullOrBlank()) {
                    val opResult = if (ok) {
                        BridgeResult.success(
                            operation = "uploadAnrTelemetry",
                            message = msg,
                            extra = mapOf("httpCode" to code),
                            requestId = requestId,
                        )
                    } else {
                        BridgeResult.error(
                            operation = "uploadAnrTelemetry",
                            reason = msg,
                            code = "HTTP_$code",
                            extra = mapOf("httpCode" to code),
                            requestId = requestId,
                        )
                    }
                    eventDispatcher.dispatchOperationResult(opResult)
                }
            } catch (ex: Exception) {
                val errMsg = ex.message ?: "Ошибка сети при отправке телеметрии ANR"
                anrTelemetryStore.recordUploadOutcome(false, errMsg)
                systemEventLog.record(
                    level = SystemEventLog.LEVEL_WARN,
                    category = "watchdog",
                    code = "ANR_TELEMETRY_NETWORK_ERROR",
                    operation = if (isAuto) "autoUploadAnrTelemetry" else "uploadAnrTelemetry",
                    status = BridgeResult.STATUS_ERROR,
                    message = errMsg,
                )
                if (isTrustedOriginLoaded) {
                    eventDispatcher.dispatch(
                        AnrWatchdog.EVENT_ANR_TELEMETRY,
                        anrWatchdog.getTelemetryJson(savedUrl, savedAuto),
                    )
                }
                if (!requestId.isNullOrBlank()) {
                    eventDispatcher.dispatchOperationResult(
                        BridgeResult.error(
                            operation = "uploadAnrTelemetry",
                            reason = errMsg,
                            code = "NETWORK_ERROR",
                            requestId = requestId,
                        ),
                    )
                }
                } finally {
                    conn?.disconnect()
                }
            }
        } catch (_: RejectedExecutionException) {
            return BridgeResult.unavailable(
                operation = "uploadAnrTelemetry",
                reason = "Сервис отправки телеметрии остановлен",
                code = "EXECUTOR_SHUTDOWN",
                requestId = requestId,
            )
        }

        return if (!requestId.isNullOrBlank()) {
            BridgeResult.pending(
                operation = "uploadAnrTelemetry",
                requestId = requestId,
                message = "Отправка телеметрии ANR…",
            )
        } else {
            BridgeResult.success(
                operation = "uploadAnrTelemetry",
                message = "Отправка телеметрии ANR запущена",
            )
        }
    }

    private fun refreshInstalledApps() {
        if (!::jsBridge.isInitialized || !isTrustedOriginLoaded || !uiReady || webViewDestroyed ||
            isFinishing || isDestroyed || appsExecutor.isShutdown) return
        if (appsRefreshRunning) { appsRefreshPending = true; return }
        appsRefreshRunning = true
        try {
            appsExecutor.execute {
                val apps = runCatching { jsBridge.queryInstalledAppsArray() }.getOrNull()
                runOnUiThread {
                    appsRefreshRunning = false
                    if (!isFinishing && !isDestroyed && isTrustedOriginLoaded && !webViewDestroyed && apps != null) {
                        eventDispatcher.dispatch("moondrive:apps", JSONObject().put("apps", apps))
                    }
                    if (appsRefreshPending) { appsRefreshPending = false; refreshInstalledApps() }
                }
            }
        } catch (_: RejectedExecutionException) { appsRefreshRunning = false }
    }

    private fun readAdaptiveFailure(): AdaptiveRecoveryPolicy.Failure {
        val prefs = getSharedPreferences("moondrive_adaptive_recovery", MODE_PRIVATE)
        return AdaptiveRecoveryPolicy.Failure(prefs.getInt("count", 0), prefs.getLong("at", 0L))
    }

    private fun registerAdaptiveFailure(): AdaptiveRecoveryPolicy.Failure {
        val failure = AdaptiveRecoveryPolicy.record(readAdaptiveFailure(), System.currentTimeMillis())
        getSharedPreferences("moondrive_adaptive_recovery", MODE_PRIVATE).edit()
            .putInt("count", failure.count).putLong("at", failure.atMs).apply()
        return failure
    }

    private fun scheduleAdaptiveTimeout() {
        mainUiHandler.removeCallbacks(startupTimeout)
        if (automotiveLifecycle.active && !uiReady && recoveryView == null && !webViewDestroyed) {
            mainUiHandler.postDelayed(startupTimeout, 25_000L)
        }
    }

    private fun onAdaptiveUiReady() {
        if (uiReady || recoveryView != null || webViewDestroyed || isFinishing || isDestroyed) return
        uiReady = true
        resetHeartbeat()
        mainUiHandler.removeCallbacks(startupTimeout)
        eventDispatcher.flushPending()
        eventDispatcher.dispatch("moondrive:lifecycle", JSONObject().put("foreground", automotiveLifecycle.active))
        pushPermissionsSync()
        pushHardwareStateSync()
        locationController.pushCurrentState()
        lightSensorController.pushCurrentState()
        if (automotiveLifecycle.active) {
            refreshInstalledApps()
            maybeAutoRequestRuntimePermissions()
        }
    }

    private fun destroyAdaptiveWebView() {
        if (webViewDestroyed || !::webView.isInitialized) return
        webViewDestroyed = true
        mainUiHandler.removeCallbacks(heartbeatCheck)
        uiReady = false
        mainUiHandler.removeCallbacks(startupTimeout)
        if (::eventDispatcher.isInitialized) eventDispatcher.detach()
        runCatching { revokeBridgeTrust(webView) }
        runCatching { webView.stopLoading() }
        runCatching { (webView.parent as? ViewGroup)?.removeView(webView) }
        runCatching { webView.destroy() }
    }

    private fun showAdaptiveRecovery() {
        if (recoveryView != null || isFinishing || isDestroyed) return
        mainUiHandler.removeCallbacks(startupTimeout)
        destroyAdaptiveWebView()
        if (coreReady) reconcileAutomotiveState("webview_recovery", force = true)
        if (::wakeLockController.isInitialized) wakeLockController.releaseOnError("adaptive_recovery")
        val nativeView = AdaptiveRecoveryView(this, appsExecutor) {
            getSharedPreferences("moondrive_adaptive_recovery", MODE_PRIVATE).edit().clear().apply()
            recreate()
        }
        recoveryView = nativeView
        rootContainer.addView(nativeView)
    }

    private fun registerPackageReceiver() {
        if (packageReceiverRegistered) return
        val filter = IntentFilter().apply {
            addAction(Intent.ACTION_PACKAGE_ADDED)
            addAction(Intent.ACTION_PACKAGE_REMOVED)
            addAction(Intent.ACTION_PACKAGE_REPLACED)
            addAction(Intent.ACTION_PACKAGE_CHANGED)
            addDataScheme("package")
        }
        ContextCompat.registerReceiver(
            this,
            packageChangeReceiver,
            filter,
            ContextCompat.RECEIVER_EXPORTED,
        )
        packageReceiverRegistered = true
    }

    private fun unregisterPackageReceiver() {
        if (!packageReceiverRegistered) return
        try {
            unregisterReceiver(packageChangeReceiver)
        } catch (_: IllegalArgumentException) {
            // Already unregistered
        }
        packageReceiverRegistered = false
    }

    private fun launchRuntimePermissionsRequest(keys: List<String>?, requestId: String?): Boolean {
        val missing = permissionManager.getMissingRuntimePermissionsForKeys(keys)
        if (missing.isEmpty()) {
            pushPermissionsSync()
            if (!requestId.isNullOrBlank()) {
                eventDispatcher.dispatchOperationResult(
                    BridgeResult.success(
                        operation = "requestPermission",
                        message = "Разрешения уже выданы",
                        extra = mapOf("granted" to true),
                        requestId = requestId,
                    ),
                )
            }
            return false
        }
        if (!requestId.isNullOrBlank()) {
            pendingRuntimePermReqIds.add(requestId)
        }
        permissionManager.markPermissionsRequested(missing)
        return try {
            runtimePermissionsLauncher.launch(missing)
            true
        } catch (ex: Exception) {
            if (!requestId.isNullOrBlank()) {
                pendingRuntimePermReqIds.remove(requestId)
                eventDispatcher.dispatchOperationResult(
                    BridgeResult.error(
                        operation = "requestPermission",
                        reason = ex.message ?: "Не удалось открыть диалог runtime-разрешений",
                        code = "PERMISSION_LAUNCH_ERROR",
                        requestId = requestId,
                    ),
                )
            }
            systemEventLog.record(
                level = SystemEventLog.LEVEL_ERROR,
                category = "permissions",
                code = "PERMISSION_LAUNCH_ERROR",
                operation = "launchRuntimePermissionsRequest",
                status = BridgeResult.STATUS_ERROR,
                message = ex.message ?: "Не удалось открыть диалог runtime-разрешений",
            )
            false
        }
    }

    private fun launchSpecialPermissionSettings(key: String, requestId: String?): Boolean {
        permissionManager.markPendingSettingsReturn(key)
        if (!requestId.isNullOrBlank()) {
            pendingSettingsReqIds.add(key to requestId)
        }
        val primaryIntent = permissionManager.buildSpecialSettingsIntent(key)
        return try {
            specialSettingsLauncher.launch(primaryIntent)
            true
        } catch (_: ActivityNotFoundException) {
            try {
                specialSettingsLauncher.launch(permissionManager.buildAppDetailsIntent())
                true
            } catch (ex: Exception) {
                permissionManager.consumeSettingsReturn(this)
                if (!requestId.isNullOrBlank()) {
                    pendingSettingsReqIds.removeAll { it.second == requestId }
                    eventDispatcher.dispatchOperationResult(
                        BridgeResult.unavailable(
                            operation = "requestPermission:$key",
                            reason = ex.message ?: "Экран настроек для $key недоступен на прошивке",
                            code = "SETTINGS_INTENT_UNAVAILABLE",
                            requestId = requestId,
                        ),
                    )
                }
                systemEventLog.record(
                    level = SystemEventLog.LEVEL_ERROR,
                    category = "permissions",
                    code = "SETTINGS_INTENT_UNAVAILABLE",
                    operation = "launchSpecialPermissionSettings:$key",
                    status = BridgeResult.STATUS_UNAVAILABLE,
                    message = ex.message ?: "Экран настроек для $key недоступен на прошивке",
                )
                false
            }
        } catch (ex: Exception) {
            permissionManager.consumeSettingsReturn(this)
            if (!requestId.isNullOrBlank()) {
                pendingSettingsReqIds.removeAll { it.second == requestId }
                eventDispatcher.dispatchOperationResult(
                    BridgeResult.error(
                        operation = "requestPermission:$key",
                        reason = ex.message ?: "Ошибка перехода в настройки ($key)",
                        code = "SETTINGS_INTENT_ERROR",
                        requestId = requestId,
                    ),
                )
            }
            systemEventLog.record(
                level = SystemEventLog.LEVEL_ERROR,
                category = "permissions",
                code = "SETTINGS_INTENT_ERROR",
                operation = "launchSpecialPermissionSettings:$key",
                status = BridgeResult.STATUS_ERROR,
                message = ex.message ?: "Ошибка перехода в настройки ($key)",
            )
            false
        }
    }

    private fun maybeAutoRequestRuntimePermissions() {
        if (startupPermissionCheckDone) return
        startupPermissionCheckDone = true
        val prefs = getSharedPreferences("moondrive_prefs", Context.MODE_PRIVATE)
        if (prefs.getBoolean("auto_runtime_perms_prompted_v2", false)) return
        val missing = permissionManager.getMissingRuntimePermissionsForKeys(null)
        if (missing.isEmpty()) return
        prefs.edit().putBoolean("auto_runtime_perms_prompted_v2", true).apply()
        window.decorView.postDelayed({
            if (!isFinishing && !isDestroyed) {
                launchRuntimePermissionsRequest(null, null)
            }
        }, 500L)
    }

    private fun requestHomeLauncherRoleOrChooser(requestId: String?): JSONObject {
        val currentStatus = capabilitiesProvider.getLauncherStatusJson()
        if (currentStatus.optBoolean("isDefaultLauncher", false)) {
            return BridgeResult.success(
                operation = "requestDefaultLauncher",
                message = "MoonDrive уже назначен главным экраном",
                extra = mapOf("isDefaultLauncher" to true, "openedDialog" to false),
                requestId = requestId,
            )
        }

        if (!requestId.isNullOrBlank()) {
            pendingHomeRoleReqIds.add(requestId)
        }

        runOnUiThread {
            if (isFinishing || isDestroyed) return@runOnUiThread

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val roleManager = getSystemService(RoleManager::class.java)
                if (roleManager != null && roleManager.isRoleAvailable(RoleManager.ROLE_HOME)) {
                    try {
                        homeRoleLauncher.launch(roleManager.createRequestRoleIntent(RoleManager.ROLE_HOME))
                        return@runOnUiThread
                    } catch (ex: Exception) {
                        systemEventLog.record(
                            level = SystemEventLog.LEVEL_WARN,
                            category = "launcher",
                            code = "ROLE_HOME_FALLBACK",
                            operation = "requestDefaultLauncher",
                            status = BridgeResult.STATUS_UNAVAILABLE,
                            message = ex.message ?: "RoleManager ROLE_HOME не запустился, переход к системному выбору",
                        )
                    }
                }
            }

            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
                if (FakeHomeActivity.enable(this)) {
                    try {
                        fakeHomeResetPending = true
                        mainUiHandler.removeCallbacks(fakeHomeCleanupRunnable)
                        mainUiHandler.postDelayed(fakeHomeCleanupRunnable, 4500L)
                        systemEventLog.record(
                            level = SystemEventLog.LEVEL_INFO,
                            category = "launcher",
                            code = "FAKE_HOME_CHOOSER",
                            operation = "requestDefaultLauncher",
                            status = BridgeResult.STATUS_SUCCESS,
                            message = "Сброс выбора лаунчера через FakeHome (Android ${Build.VERSION.RELEASE})",
                        )
                        homeRoleLauncher.launch(FakeHomeActivity.createHomeIntent())
                        return@runOnUiThread
                    } catch (ex: Exception) {
                        finishFakeHomeReset()
                        systemEventLog.record(
                            level = SystemEventLog.LEVEL_WARN,
                            category = "launcher",
                            code = "FAKE_HOME_FALLBACK",
                            operation = "requestDefaultLauncher",
                            status = BridgeResult.STATUS_UNAVAILABLE,
                            message = ex.message ?: "FakeHome не запустился, переход к системным настройкам",
                        )
                    }
                }
            }

            val candidates = capabilitiesProvider.openLauncherChooserIntents()
            for (candidate in candidates) {
                try {
                    homeRoleLauncher.launch(candidate)
                    return@runOnUiThread
                } catch (_: Exception) {
                    // Try next chooser candidate (e.g. MANAGE_DEFAULT_APPS -> APP_DETAILS -> CATEGORY_HOME chooser)
                }
            }

            systemEventLog.record(
                level = SystemEventLog.LEVEL_WARN,
                category = "launcher",
                code = "HOME_CHOOSER_UNAVAILABLE",
                operation = "requestDefaultLauncher",
                status = BridgeResult.STATUS_UNAVAILABLE,
                message = "Выбор главного экрана недоступен на этой прошивке",
            )
            if (!requestId.isNullOrBlank()) {
                pendingHomeRoleReqIds.remove(requestId)
                eventDispatcher.dispatchOperationResult(
                    BridgeResult.unavailable(
                        operation = "requestDefaultLauncher",
                        reason = "Выбор главного экрана недоступен на этой прошивке",
                        code = "HOME_CHOOSER_UNAVAILABLE",
                        requestId = requestId,
                    ),
                )
            }
        }

        return if (!requestId.isNullOrBlank()) {
            BridgeResult.pending(
                operation = "requestDefaultLauncher",
                requestId = requestId,
                message = "Открывается выбор главного экрана Android…",
                extra = mapOf("openedDialog" to true),
            )
        } else {
            BridgeResult.success(
                operation = "requestDefaultLauncher",
                message = "Открывается выбор главного экрана Android…",
                extra = mapOf("openedDialog" to true),
            )
        }
    }

    private fun finishFakeHomeReset() {
        mainUiHandler.removeCallbacks(fakeHomeCleanupRunnable)
        fakeHomeResetPending = false
        FakeHomeActivity.disable(this)
    }

    private fun recheckPermissionsAfterSettings() {
        val (checkedKey, updated) = permissionManager.consumeSettingsReturn(this)
        if (updated != null) {
            val changed = updated.optJSONArray("changedKeys")
            systemEventLog.record(
                level = SystemEventLog.LEVEL_INFO,
                category = "permissions",
                code = "PERMISSIONS_RECHECKED",
                operation = "onResumeRecheck",
                status = BridgeResult.STATUS_SUCCESS,
                message = if (changed != null && changed.length() > 0) {
                    "Разрешения обновлены после возврата из настроек: $changed"
                } else {
                    "Повторная проверка разрешений после возврата из настроек выполнена"
                },
            )
            if (isTrustedOriginLoaded) {
                eventDispatcher.dispatch("moondrive:permissions", updated)
            }
        }

        val pendingList: List<Pair<String, String>>
        synchronized(pendingSettingsReqIds) {
            pendingList = pendingSettingsReqIds.toList()
            pendingSettingsReqIds.clear()
        }
        for ((key, reqId) in pendingList) {
            val targetKey = checkedKey ?: key
            val grantedNow = permissionManager.isGranted(targetKey)
            val opRes = if (grantedNow) {
                BridgeResult.success(
                    operation = "requestPermission:$targetKey",
                    message = "Разрешение $targetKey активно после возврата из настроек",
                    extra = mapOf("key" to targetKey, "granted" to true),
                    requestId = reqId,
                )
            } else {
                BridgeResult.rejected(
                    operation = "requestPermission:$targetKey",
                    reason = "Разрешение $targetKey не выдано после возврата из настроек",
                    code = "SETTINGS_NOT_GRANTED",
                    extra = mapOf("key" to targetKey, "granted" to false),
                    requestId = reqId,
                )
            }
            eventDispatcher.dispatchOperationResult(opRes)
        }
    }

    private fun pushPermissionsSync() {
        if (!isTrustedOriginLoaded) return
        eventDispatcher.dispatch(
            "moondrive:permissions",
            permissionManager.getSnapshotJson(this),
        )
    }

    private fun pushHardwareStateSync() {
        if (!isTrustedOriginLoaded) return
        eventDispatcher.dispatch("moondrive:hardware", capabilitiesProvider.getHardwareStateJson())
    }

    private fun pushWifiStateSync() {
        if (!isTrustedOriginLoaded) return
        eventDispatcher.dispatch("moondrive:wifi", capabilitiesProvider.getWifiStatusJson())
    }

    private fun updateTrustedOriginState(url: String?, targetWebView: WebView?) {
        if (webViewDestroyed || recoveryView != null) return
        val trusted = eventDispatcher.isTrustedUrl(url)
        currentMainFrameUrl = if (trusted) url else null
        if (trusted != isTrustedOriginLoaded) cockpitHost?.setActive(trusted && automotiveLifecycle.active)
        isTrustedOriginLoaded = trusted
        if (targetWebView != null) {
            if (trusted && !bridgeAttached) {
                targetWebView.addJavascriptInterface(jsBridge, MoonDriveJsBridge.BRIDGE_NAME)
                bridgeAttached = true
            } else if (!trusted && bridgeAttached) {
                targetWebView.removeJavascriptInterface(MoonDriveJsBridge.BRIDGE_NAME)
                bridgeAttached = false
            }
        }
    }

    private fun revokeBridgeTrust(targetWebView: WebView) {
        cockpitHost?.setActive(false)
        isTrustedOriginLoaded = false
        currentMainFrameUrl = null
        if (bridgeAttached) {
            targetWebView.removeJavascriptInterface(MoonDriveJsBridge.BRIDGE_NAME)
            bridgeAttached = false
        }
    }

    private fun configureAutomotiveWindow() {
        // Respect actual head-unit orientation and display configuration; do not force landscape.
        WindowCompat.setDecorFitsSystemWindows(window, false)
        val controller = WindowInsetsControllerCompat(window, window.decorView)
        controller.systemBarsBehavior =
            WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        controller.hide(WindowInsetsCompat.Type.systemBars())
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView(targetWebView: WebView) {
        val assetLoader = WebViewAssetLoader.Builder()
            .setDomain(TRUSTED_HOST)
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        targetWebView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            @Suppress("DEPRECATION")
            databaseEnabled = true

            allowFileAccess = false
            allowContentAccess = true
            @Suppress("DEPRECATION")
            allowFileAccessFromFileURLs = false
            @Suppress("DEPRECATION")
            allowUniversalAccessFromFileURLs = false

            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            javaScriptCanOpenWindowsAutomatically = false
            setSupportMultipleWindows(false)
            mediaPlaybackRequiresUserGesture = false

            // Avoid extra offscreen buffers on low-memory head units.
            val am = getSystemService(Context.ACTIVITY_SERVICE) as? android.app.ActivityManager
            val memory = android.app.ActivityManager.MemoryInfo()
            val constrained = am?.isLowRamDevice == true ||
                runCatching { am?.getMemoryInfo(memory); memory.totalMem in 1L..(1800L * 1048576L) }.getOrDefault(false)
            offscreenPreRaster = !constrained

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                safeBrowsingEnabled = true
            }
        }

        targetWebView.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?,
            ): Boolean {
                if (filePathCallback == null) return false
                if (!isTrustedOriginLoaded) {
                    filePathCallback.onReceiveValue(null)
                    return true
                }

                pendingFileChooserCallback?.let { prev ->
                    pendingFileChooserCallback = null
                    try {
                        prev.onReceiveValue(null)
                    } catch (_: Exception) {
                    }
                }
                pendingFileChooserCallback = filePathCallback

                val allowMultiple = fileChooserParams?.mode == FileChooserParams.MODE_OPEN_MULTIPLE
                val acceptTypes = fileChooserParams?.acceptTypes
                    ?.mapNotNull { it?.trim()?.lowercase() }
                    ?.filter { it.isNotEmpty() }
                    .orEmpty()

                val intent = buildFileChooserIntent(acceptTypes, allowMultiple)
                return try {
                    fileChooserLauncher.launch(intent)
                    true
                } catch (_: ActivityNotFoundException) {
                    val fallbackIntent = Intent(Intent.ACTION_GET_CONTENT).apply {
                        addCategory(Intent.CATEGORY_OPENABLE)
                        type = "*/*"
                        if (allowMultiple) {
                            putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                        }
                    }
                    try {
                        fileChooserLauncher.launch(Intent.createChooser(fallbackIntent, "Выберите файлы"))
                        true
                    } catch (ex: Exception) {
                        pendingFileChooserCallback = null
                        try {
                            filePathCallback.onReceiveValue(null)
                        } catch (_: Exception) {
                        }
                        systemEventLog.record(
                            level = SystemEventLog.LEVEL_ERROR,
                            category = "media",
                            code = "FILE_CHOOSER_UNAVAILABLE",
                            operation = "onShowFileChooser",
                            status = BridgeResult.STATUS_UNAVAILABLE,
                            message = ex.message ?: "Системный выбор файлов недоступен на устройстве",
                        )
                        true
                    }
                } catch (ex: Exception) {
                    pendingFileChooserCallback = null
                    try {
                        filePathCallback.onReceiveValue(null)
                    } catch (_: Exception) {
                    }
                    systemEventLog.record(
                        level = SystemEventLog.LEVEL_ERROR,
                        category = "media",
                        code = "FILE_CHOOSER_ERROR",
                        operation = "onShowFileChooser",
                        status = BridgeResult.STATUS_ERROR,
                        message = ex.message ?: "Ошибка открытия выбора файлов",
                    )
                    true
                }
            }

            override fun onPermissionRequest(request: PermissionRequest?) {
                if (request == null) return
                if (!eventDispatcher.isTrustedUri(request.origin)) {
                    request.deny()
                    return
                }
                super.onPermissionRequest(request)
            }

            override fun onGeolocationPermissionsShowPrompt(
                origin: String?,
                callback: GeolocationPermissions.Callback?,
            ) {
                val allowed = eventDispatcher.isTrustedUrl(origin)
                callback?.invoke(origin, allowed, false)
            }

            override fun onJsAlert(
                view: WebView?,
                url: String?,
                message: String?,
                result: JsResult?,
            ): Boolean {
                if (isTrustedOriginLoaded && eventDispatcher.isTrustedUrl(url) &&
                    message?.startsWith("MoonDrive · ") == true) return false
                result?.cancel()
                return true
            }

            override fun onJsConfirm(
                view: WebView?,
                url: String?,
                message: String?,
                result: JsResult?,
            ): Boolean {
                if (isTrustedOriginLoaded && eventDispatcher.isTrustedUrl(url) &&
                    message?.startsWith("MoonDrive · ") == true) return false
                result?.cancel()
                return true
            }

            override fun onJsPrompt(
                view: WebView?,
                url: String?,
                message: String?,
                defaultValue: String?,
                result: JsPromptResult?,
            ): Boolean {
                result?.cancel()
                return true
            }

            override fun onConsoleMessage(consoleMessage: ConsoleMessage?): Boolean {
                if (consoleMessage != null && consoleMessage.messageLevel() == ConsoleMessage.MessageLevel.ERROR) {
                    val src = consoleMessage.sourceId().substringAfterLast('/').take(60)
                    val line = consoleMessage.lineNumber()
                    val msg = consoleMessage.message()?.take(400) ?: "WebView console error"
                    systemEventLog.record(
                        level = SystemEventLog.LEVEL_ERROR,
                        category = "webview",
                        code = "WEBVIEW_CONSOLE_ERROR",
                        operation = "consoleError",
                        status = BridgeResult.STATUS_ERROR,
                        message = if (src.isNotEmpty()) "$msg ($src:$line)" else msg,
                    )
                }
                return super.onConsoleMessage(consoleMessage)
            }
        }

        targetWebView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest,
            ): WebResourceResponse? {
                val uri = request.url
                val scheme = uri.scheme?.lowercase().orEmpty()
                val host = uri.host?.lowercase().orEmpty()

                if (host == TRUSTED_HOST) {
                    if (!eventDispatcher.isTrustedUri(uri)) {
                        return forbiddenResponse()
                    }
                    return assetLoader.shouldInterceptRequest(uri)
                }

                // Block dangerous schemes and external document/iframe loads completely
                if (scheme != "https") {
                    return forbiddenResponse()
                }
                val secFetchDest = request.requestHeaders["Sec-Fetch-Dest"]?.lowercase()
                if (request.isForMainFrame || secFetchDest == "iframe" || secFetchDest == "document") {
                    return forbiddenResponse()
                }
                return null
            }

            override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                super.onPageStarted(view, url, favicon)
                updateTrustedOriginState(url, view)
                uiReady = false
                mainUiHandler.removeCallbacks(heartbeatCheck)
                eventDispatcher.markPageLoading()
                scheduleAdaptiveTimeout()
                if (!isTrustedOriginLoaded) {
                    systemEventLog.recordInternalOnly(
                        level = SystemEventLog.LEVEL_ERROR,
                        category = "security",
                        code = "UNTRUSTED_PAGE_STARTED",
                        operation = "onPageStarted",
                        status = BridgeResult.STATUS_REJECTED,
                        message = "Загрузка стороннего источника запрещена; возврат в MoonDrive",
                    )
                    view?.stopLoading()
                    view?.loadUrl(ENTRY_URL)
                }
            }

            override fun onPageCommitVisible(view: WebView?, url: String?) {
                super.onPageCommitVisible(view, url)
                updateTrustedOriginState(url, view)
            }

            override fun doUpdateVisitedHistory(view: WebView?, url: String?, isReload: Boolean) {
                super.doUpdateVisitedHistory(view, url, isReload)
                updateTrustedOriginState(url, view)
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                updateTrustedOriginState(url, view)
                if (isTrustedOriginLoaded) {
                    eventDispatcher.dispatch("moondrive:incoming", JSONObject())
                    // Event queue remains gated until notifyUiReady.
                    pushPermissionsSync()
                    pushHardwareStateSync()
                    lightSensorController.pushCurrentState()
                    // Permission prompts are deferred until the real UI-ready handshake.
                }
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?,
            ) {
                super.onReceivedError(view, request, error)
                if (request?.isForMainFrame == true) {
                    wakeLockController.releaseOnError("webview_main_frame_error")
                    systemEventLog.record(
                        level = SystemEventLog.LEVEL_ERROR,
                        category = "webview",
                        code = "WEBVIEW_MAIN_FRAME_ERROR",
                        operation = "onReceivedError",
                        status = BridgeResult.STATUS_ERROR,
                        message = "Ошибка загрузки интерфейса WebView (${error?.errorCode})",
                    )
                    registerAdaptiveFailure()
                    showAdaptiveRecovery()
                }
            }

            override fun onRenderProcessGone(
                view: WebView?,
                detail: RenderProcessGoneDetail?,
            ): Boolean {
                wakeLockController.releaseOnError("webview_render_process_gone")
                systemEventLog.recordInternalOnly(
                    level = SystemEventLog.LEVEL_ERROR,
                    category = "webview",
                    code = "WEBVIEW_RENDER_GONE",
                    operation = "onRenderProcessGone",
                    status = BridgeResult.STATUS_ERROR,
                    message = "Процесс рендеринга WebView аварийно завершился; выполняется перезапуск",
                )
                val failure = registerAdaptiveFailure()
                destroyAdaptiveWebView()
                if (!isFinishing && !isDestroyed) {
                    if (AdaptiveRecoveryPolicy.shouldRecover(failure, System.currentTimeMillis())) showAdaptiveRecovery()
                    else recreate()
                }
                return true
            }

            @Suppress("DEPRECATION")
            override fun shouldOverrideUrlLoading(view: WebView, url: String): Boolean {
                val uri = Uri.parse(url)
                // Older Android WebViews cannot reliably identify the initiating frame.
                return !eventDispatcher.isTrustedUri(uri)
            }

            override fun shouldOverrideUrlLoading(
                view: WebView,
                request: WebResourceRequest,
            ): Boolean {
                val uri = request.url
                if (eventDispatcher.isTrustedUri(uri)) {
                    return false
                }
                // isRedirect есть только с Android 7 (API 24); на более старых считаем переход обычным
                val isRedirect = Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && request.isRedirect
                if (request.isForMainFrame && !isRedirect) {
                    openExternalUriSafely(uri)
                } else {
                    systemEventLog.record(
                        level = SystemEventLog.LEVEL_WARN,
                        category = "security",
                        code = "BLOCKED_WEBVIEW_NAV",
                        operation = "shouldOverrideUrlLoading",
                        status = BridgeResult.STATUS_REJECTED,
                        message = "Заблокирован переход WebView на внешний ресурс (${uri.scheme})",
                    )
                }
                return true
            }
        }

        targetWebView.addJavascriptInterface(jsBridge, MoonDriveJsBridge.BRIDGE_NAME)
        bridgeAttached = true
    }

    private fun forbiddenResponse(): WebResourceResponse {
        return WebResourceResponse(
            "text/plain",
            "UTF-8",
            403,
            "Forbidden",
            mapOf("Cache-Control" to "no-store"),
            ByteArrayInputStream(ByteArray(0)),
        )
    }

    private fun openExternalUriSafely(uri: Uri) {
        val scheme = uri.scheme?.lowercase() ?: return
        if (scheme != "https" && scheme != "tel" && scheme != "geo") return
        try {
            val intent = Intent(Intent.ACTION_VIEW, uri).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            startActivity(intent)
        } catch (ex: Exception) {
            systemEventLog.record(
                level = SystemEventLog.LEVEL_WARN,
                category = "launcher",
                code = "EXTERNAL_URI_UNAVAILABLE",
                operation = "openExternalUriSafely",
                status = BridgeResult.STATUS_UNAVAILABLE,
                message = ex.message ?: "Нет приложения для открытия $scheme",
            )
        }
    }

    private fun setupBackNavigation() {
        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    if (::webView.isInitialized && !webViewDestroyed && recoveryView == null && webView.canGoBack()) {
                        webView.goBack()
                    }
                }
            },
        )
    }

    companion object {
        private const val TRUSTED_HOST = "appassets.androidplatform.net"
        private const val TRUSTED_PATH_PREFIX = "/assets/www/"
        private const val TRUSTED_APP_PREFIX = "https://$TRUSTED_HOST$TRUSTED_PATH_PREFIX"
        private const val ENTRY_URL = "${TRUSTED_APP_PREFIX}index.html"
        private const val PREFS_NAME = "moondrive_prefs"
        private const val PREF_ANR_ENDPOINT = "anr_telemetry_endpoint"
        private const val PREF_ANR_AUTO_UPLOAD = "anr_auto_upload"
        private const val PREF_AUTO_PAUSE_ON_SLEEP = "auto_pause_on_sleep"
        private const val PREF_AUTO_RESUME_ON_WAKE = "auto_resume_on_wake"
        private const val ANR_AUTO_UPLOAD_COOLDOWN_MS = 60_000L
    }
}
