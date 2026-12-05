package com.moondrive.launcher

import android.annotation.SuppressLint
import android.app.role.RoleManager
import android.content.ActivityNotFoundException
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Bitmap
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.ViewGroup
import android.webkit.RenderProcessGoneDetail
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
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.WebViewAssetLoader
import com.moondrive.launcher.bridge.BridgeResult
import com.moondrive.launcher.bridge.MoonDriveJsBridge
import com.moondrive.launcher.bridge.NativeEventDispatcher
import com.moondrive.launcher.bridge.SystemEventLog
import com.moondrive.launcher.system.DeviceFeatureChecker
import com.moondrive.launcher.system.PermissionManager
import com.moondrive.launcher.system.SystemAudioController
import com.moondrive.launcher.system.SystemBrightnessController
import com.moondrive.launcher.system.SystemCapabilitiesProvider
import com.moondrive.launcher.system.WakeLockController
import org.json.JSONObject

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var eventDispatcher: NativeEventDispatcher
    private lateinit var systemEventLog: SystemEventLog
    private lateinit var permissionManager: PermissionManager
    private lateinit var featureChecker: DeviceFeatureChecker
    private lateinit var audioController: SystemAudioController
    private lateinit var brightnessController: SystemBrightnessController
    private lateinit var wakeLockController: WakeLockController
    private lateinit var capabilitiesProvider: SystemCapabilitiesProvider
    private lateinit var jsBridge: MoonDriveJsBridge

    @Volatile
    private var isTrustedOriginLoaded = false

    private var packageReceiverRegistered = false

    private val packageChangeReceiver = object : BroadcastReceiver() {
        override fun onReceive(ctx: Context?, intent: Intent?) {
            if (!isTrustedOriginLoaded || !::jsBridge.isInitialized) return
            val apps = jsBridge.queryInstalledAppsArray()
            eventDispatcher.dispatch("moondrive:apps", JSONObject().apply { put("apps", apps) })
        }
    }

    private val runtimePermissionsLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions(),
    ) { grants ->
        val resultJson = permissionManager.processRuntimeRequestResult(this, grants)
        val lastReq = resultJson.optJSONObject("lastRequest")
        if (lastReq != null) {
            when {
                lastReq.optBoolean("hasPermanentlyDenied") -> systemEventLog.record(
                    level = SystemEventLog.LEVEL_WARN,
                    category = "permissions",
                    code = "PERMISSION_PERMANENTLY_DENIED",
                    operation = "requestRuntimePermissions",
                    status = BridgeResult.STATUS_REJECTED,
                    message = "Часть runtime-разрешений отклонена без повторного показа диалога",
                )
                lastReq.optBoolean("hasDenied") -> systemEventLog.record(
                    level = SystemEventLog.LEVEL_WARN,
                    category = "permissions",
                    code = "PERMISSION_DENIED",
                    operation = "requestRuntimePermissions",
                    status = BridgeResult.STATUS_REJECTED,
                    message = "Пользователь отклонил запрос runtime-разрешения",
                )
                else -> systemEventLog.record(
                    level = SystemEventLog.LEVEL_INFO,
                    category = "permissions",
                    code = "PERMISSION_GRANTED",
                    operation = "requestRuntimePermissions",
                    status = BridgeResult.STATUS_SUCCESS,
                    message = "Runtime-разрешения выданы",
                )
            }
        }
        if (isTrustedOriginLoaded) {
            eventDispatcher.dispatch("moondrive:permissions", resultJson)
        }
        pushHardwareStateSync()
    }

    private val specialSettingsLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult(),
    ) {
        recheckPermissionsAfterSettings()
        pushHardwareStateSync()
    }

    private val homeRoleLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult(),
    ) {
        val status = capabilitiesProvider.getLauncherStatusJson()
        val isDefault = status.optBoolean("isDefaultLauncher", false)
        systemEventLog.record(
            level = if (isDefault) SystemEventLog.LEVEL_INFO else SystemEventLog.LEVEL_WARN,
            category = "launcher",
            code = if (isDefault) "HOME_LAUNCHER_ASSIGNED" else "HOME_LAUNCHER_NOT_ASSIGNED",
            operation = "requestDefaultLauncher",
            status = if (isDefault) BridgeResult.STATUS_SUCCESS else BridgeResult.STATUS_REJECTED,
            message = if (isDefault) {
                "MoonDrive назначен главным экраном (HOME)"
            } else {
                "MoonDrive не выбран главным экраном"
            },
            details = status,
        )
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

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        configureAutomotiveWindow()

        val rootContainer = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#0B0B0D"))
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
        }

        webView = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#0B0B0D"))
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
            )
        }
        rootContainer.addView(webView)
        setContentView(rootContainer)

        eventDispatcher = NativeEventDispatcher(webView, TRUSTED_APP_PREFIX)
        systemEventLog = SystemEventLog(eventDispatcher).also {
            eventDispatcher.attachEventLog(it)
        }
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

        capabilitiesProvider = SystemCapabilitiesProvider(
            context = this,
            audioController = audioController,
            brightnessController = brightnessController,
            permissionManager = permissionManager,
            featureChecker = featureChecker,
            wakeLockController = wakeLockController,
            eventLog = systemEventLog,
            onExternalSystemStateChanged = { pushHardwareStateSync() },
        )

        jsBridge = MoonDriveJsBridge(
            context = this,
            webView = webView,
            activityProvider = { this },
            windowProvider = { window },
            trustedOriginFlag = { isTrustedOriginLoaded },
            trustedOriginPrefix = TRUSTED_APP_PREFIX,
            permissionManager = permissionManager,
            featureChecker = featureChecker,
            audioController = audioController,
            brightnessController = brightnessController,
            wakeLockController = wakeLockController,
            capabilitiesProvider = capabilitiesProvider,
            eventDispatcher = eventDispatcher,
            systemEventLog = systemEventLog,
            onRequestRuntimePermissions = { keys -> launchRuntimePermissionsRequest(keys) },
            onOpenPermissionSettings = { key -> launchSpecialPermissionSettings(key) },
            onRequestDefaultLauncher = { requestHomeLauncherRoleOrChooser() },
        )

        configureWebView(webView)
        setupBackNavigation()

        systemEventLog.record(
            level = SystemEventLog.LEVEL_INFO,
            category = "system",
            code = "CORE_INITIALIZED",
            operation = "onCreate",
            status = BridgeResult.STATUS_SUCCESS,
            message = "Android Core инициализирован (${Build.MANUFACTURER} ${Build.MODEL}, Android ${Build.VERSION.RELEASE})",
        )

        webView.loadUrl(ENTRY_URL)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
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
        audioController.register()
        brightnessController.registerObserver()
        capabilitiesProvider.registerReceivers()
        registerPackageReceiver()
    }

    override fun onResume() {
        super.onResume()
        wakeLockController.reacquireIfNeeded(window)
        recheckPermissionsAfterSettings()
        pushHardwareStateSync()
    }

    override fun onStop() {
        wakeLockController.releaseOnPauseOrStop(window, isFinishing)
        audioController.unregister()
        brightnessController.unregisterObserver()
        capabilitiesProvider.unregisterReceivers()
        unregisterPackageReceiver()
        super.onStop()
    }

    override fun onDestroy() {
        wakeLockController.releaseAll(window)
        if (::webView.isInitialized) {
            isTrustedOriginLoaded = false
            webView.removeJavascriptInterface(MoonDriveJsBridge.BRIDGE_NAME)
            webView.stopLoading()
            (webView.parent as? ViewGroup)?.removeView(webView)
            webView.destroy()
        }
        super.onDestroy()
    }

    private fun registerPackageReceiver() {
        if (packageReceiverRegistered) return
        val filter = IntentFilter().apply {
            addAction(Intent.ACTION_PACKAGE_ADDED)
            addAction(Intent.ACTION_PACKAGE_REMOVED)
            addAction(Intent.ACTION_PACKAGE_REPLACED)
            addDataScheme("package")
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(packageChangeReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
        } else {
            @Suppress("DEPRECATION")
            registerReceiver(packageChangeReceiver, filter)
        }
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

    private fun launchRuntimePermissionsRequest(keys: List<String>?): Boolean {
        val missing = permissionManager.getMissingRuntimePermissionsForKeys(keys)
        if (missing.isEmpty()) {
            pushPermissionsSync()
            return false
        }
        permissionManager.markPermissionsRequested(missing)
        return try {
            runtimePermissionsLauncher.launch(missing)
            true
        } catch (ex: Exception) {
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

    private fun launchSpecialPermissionSettings(key: String): Boolean {
        permissionManager.markPendingSettingsReturn(key)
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

    private fun requestHomeLauncherRoleOrChooser(): JSONObject {
        val currentStatus = capabilitiesProvider.getLauncherStatusJson()
        if (currentStatus.optBoolean("isDefaultLauncher", false)) {
            return BridgeResult.success(
                operation = "requestDefaultLauncher",
                message = "MoonDrive уже назначен главным экраном",
                extra = mapOf("isDefaultLauncher" to true, "openedDialog" to false),
            )
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val roleManager = getSystemService(RoleManager::class.java)
            if (roleManager != null && roleManager.isRoleAvailable(RoleManager.ROLE_HOME)) {
                return try {
                    val intent = roleManager.createRequestRoleIntent(RoleManager.ROLE_HOME)
                    homeRoleLauncher.launch(intent)
                    BridgeResult.success(
                        operation = "requestDefaultLauncher",
                        message = "Открыт системный запрос назначения главного экрана",
                        extra = mapOf("openedDialog" to true, "method" to "role_manager"),
                    )
                } catch (_: Exception) {
                    launchFallbackHomeChooser()
                }
            }
        }
        return launchFallbackHomeChooser()
    }

    private fun launchFallbackHomeChooser(): JSONObject {
        val intent = capabilitiesProvider.openLauncherChooserIntent()
            ?: return BridgeResult.unavailable(
                operation = "requestDefaultLauncher",
                reason = "Выбор главного экрана недоступен на этой прошивке",
                code = "HOME_CHOOSER_UNAVAILABLE",
            )
        return try {
            homeRoleLauncher.launch(intent)
            BridgeResult.success(
                operation = "requestDefaultLauncher",
                message = "Открыты системные настройки выбора лаунчера",
                extra = mapOf("openedDialog" to true, "method" to "home_settings"),
            )
        } catch (ex: Exception) {
            BridgeResult.error(
                operation = "requestDefaultLauncher",
                reason = ex.message ?: "Не удалось открыть выбор главного экрана",
                code = "HOME_CHOOSER_ERROR",
            )
        }
    }

    private fun recheckPermissionsAfterSettings() {
        val updated = permissionManager.consumeSettingsReturn(this) ?: return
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

    private fun configureAutomotiveWindow() {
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
            allowContentAccess = false
            @Suppress("DEPRECATION")
            allowFileAccessFromFileURLs = false
            @Suppress("DEPRECATION")
            allowUniversalAccessFromFileURLs = false

            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            javaScriptCanOpenWindowsAutomatically = false
            setSupportMultipleWindows(false)
            mediaPlaybackRequiresUserGesture = false

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                safeBrowsingEnabled = true
            }
        }

        targetWebView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest,
            ): WebResourceResponse? {
                return assetLoader.shouldInterceptRequest(request.url)
            }

            override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                super.onPageStarted(view, url, favicon)
                isTrustedOriginLoaded = url?.startsWith(TRUSTED_APP_PREFIX) == true
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                isTrustedOriginLoaded = url?.startsWith(TRUSTED_APP_PREFIX) == true
                if (isTrustedOriginLoaded) {
                    eventDispatcher.flushPending()
                    pushPermissionsSync()
                    pushHardwareStateSync()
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
                isTrustedOriginLoaded = false
                if (!isFinishing && !isDestroyed) {
                    recreate()
                }
                return true
            }

            override fun shouldOverrideUrlLoading(
                view: WebView,
                request: WebResourceRequest,
            ): Boolean {
                val uri = request.url
                val urlStr = uri.toString()
                if (urlStr.startsWith(TRUSTED_APP_PREFIX)) {
                    return false
                }
                openExternalUriSafely(uri)
                return true
            }
        }

        targetWebView.addJavascriptInterface(jsBridge, MoonDriveJsBridge.BRIDGE_NAME)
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
                    if (::webView.isInitialized && webView.canGoBack()) {
                        webView.goBack()
                    }
                }
            },
        )
    }

    companion object {
        private const val TRUSTED_HOST = "appassets.androidplatform.net"
        private const val TRUSTED_APP_PREFIX = "https://$TRUSTED_HOST/assets/www/"
        private const val ENTRY_URL = "${TRUSTED_APP_PREFIX}index.html"
    }
}
