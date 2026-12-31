package com.moondrive.launcher.bridge

import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ResolveInfo
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.drawable.BitmapDrawable
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.util.Base64
import android.view.Window
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.core.content.FileProvider
import java.io.ByteArrayOutputStream
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import com.moondrive.launcher.media.NativeMediaController
import com.moondrive.launcher.media.NativeMusicLibrary
import com.moondrive.launcher.media.NativeMusicPlayer
import com.moondrive.launcher.obd.BleTpmsManager
import com.moondrive.launcher.obd.ObdConnectionManager
import com.moondrive.launcher.system.AnrTelemetryStore
import com.moondrive.launcher.system.AnrWatchdog
import com.moondrive.launcher.system.AppUpdateController
import com.moondrive.launcher.system.BluetoothProfileController
import com.moondrive.launcher.system.DeviceFeatureChecker
import com.moondrive.launcher.system.HeadUnitMcuMonitor
import com.moondrive.launcher.system.NativeLightSensorController
import com.moondrive.launcher.system.NativeLocationController
import com.moondrive.launcher.system.NativePhoneController
import com.moondrive.launcher.system.PermissionManager
import com.moondrive.launcher.system.SystemAudioController
import com.moondrive.launcher.system.SystemBrightnessController
import com.moondrive.launcher.system.SystemCapabilitiesProvider
import com.moondrive.launcher.storage.LocalTelemetryDb
import com.moondrive.launcher.storage.TomTomCredentialStore
import com.moondrive.launcher.system.WakeLockController
import org.json.JSONArray
import org.json.JSONObject
import java.lang.ref.WeakReference

class MoonDriveJsBridge(
    context: Context,
    webView: WebView,
    private val activityProvider: () -> Activity?,
    private val windowProvider: () -> Window?,
    private val trustedOriginFlag: () -> Boolean,
    private val currentMainFrameUrlProvider: () -> String?,
    private val permissionManager: PermissionManager,
    private val featureChecker: DeviceFeatureChecker,
    private val audioController: SystemAudioController,
    private val brightnessController: SystemBrightnessController,
    private val wakeLockController: WakeLockController,
    private val capabilitiesProvider: SystemCapabilitiesProvider,
    private val bluetoothController: BluetoothProfileController,
    private val obdManager: ObdConnectionManager,
    private val bleTpmsManager: BleTpmsManager? = null,
    private val mediaController: NativeMediaController,
    private val musicLibrary: NativeMusicLibrary,
    private val musicPlayer: NativeMusicPlayer,
    private val onPickMusic: (String) -> Unit,
    private val onRequestMusicVisualizer: () -> Unit,
    private val locationController: NativeLocationController,
    private val phoneController: NativePhoneController,
    private val eventDispatcher: NativeEventDispatcher,
    private val systemEventLog: SystemEventLog,
    private val mcuMonitor: HeadUnitMcuMonitor? = null,
    private val lightSensorController: NativeLightSensorController? = null,
    private val anrWatchdog: AnrWatchdog? = null,
    private val anrTelemetryStore: AnrTelemetryStore? = null,
    private val anrConfigProvider: (() -> Pair<String, Boolean>)? = null,
    private val onSetAnrTelemetryConfig: ((String, Boolean) -> Unit)? = null,
    private val onUploadAnrTelemetry: ((String?, String?) -> JSONObject)? = null,
    private val appUpdateController: AppUpdateController? = null,
    private val onRequestRuntimePermissions: (List<String>?, String?) -> Boolean,
    private val onOpenPermissionSettings: (String, String?) -> Boolean,
    private val onRequestDefaultLauncher: (String?) -> JSONObject,
    private val onUiReady: () -> Unit = {},
    private val onUiHeartbeat: () -> Unit = {},
    private val automotiveStateProvider: (() -> JSONObject)? = null,
    private val onAppsRefresh: () -> Unit = {},
) {
    private val appContext = context.applicationContext
    private val webViewRef = WeakReference(webView)
    private val mainHandler = Handler(Looper.getMainLooper())
    private val appIconCache = AppIconLruCache(APP_ICON_CACHE_MAX_ENTRIES)
    private val localDb by lazy { LocalTelemetryDb(appContext) }
    private val tomTomCredential by lazy { TomTomCredentialStore(appContext) }
    @JavascriptInterface
    fun requestErase(): Boolean = runIfTrustedOnMain {
        val host = activityProvider() ?: return@runIfTrustedOnMain
        android.app.AlertDialog.Builder(host)
            .setMessage(host.getString(com.moondrive.launcher.R.string.erase_app_data))
            .setNegativeButton(android.R.string.cancel, null)
            .setPositiveButton(android.R.string.ok) { _, _ ->
                val am = appContext.getSystemService(android.content.Context.ACTIVITY_SERVICE) as android.app.ActivityManager
                if (!runCatching { am.clearApplicationUserData() }.getOrDefault(false)) {
                    host.startActivity(Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + appContext.packageName)))
                }
            }.show()
    }
    @JavascriptInterface
    fun wheelKeys(raw: String?, learn: Boolean): Boolean = runIfTrustedOnMain {
        (activityProvider() as? com.moondrive.launcher.MainActivity)?.bindWheel(raw.orEmpty().take(16000), learn)
    }

    @JavascriptInterface
    fun callLevel(percent: Int): Int {
        if (!isCallerTrusted()) return -1
        return runCatching {
            val manager = appContext.getSystemService(android.content.Context.AUDIO_SERVICE) as android.media.AudioManager
            val stream = android.media.AudioManager.STREAM_VOICE_CALL
            val max = manager.getStreamMaxVolume(stream)
            if (max <= 0 || manager.isVolumeFixed) return -1
            if (percent in 0..100) manager.setStreamVolume(stream, (percent * max + 50) / 100, 0)
            manager.getStreamVolume(stream) * 100 / max
        }.getOrDefault(-1)
    }


    @JavascriptInterface
    fun cockpitPanel(action: String?, slot: Int, data: String?): Boolean = runIfTrustedOnMain {
        (activityProvider() as? com.moondrive.launcher.MainActivity)?.panelCommand(
            action.orEmpty().take(16), slot, data.orEmpty().take(1024))
    }

    @JavascriptInterface
    fun configurePeripherals(): Boolean = runIfTrustedOnMain {
        (activityProvider() as? com.moondrive.launcher.MainActivity)?.configurePeripherals()
    }

    @JavascriptInterface
    fun sendAutomationEvent(pkg:String?, name:String?):Boolean =
        isCallerTrusted() && com.moondrive.launcher.HardwareHub.signal(appContext,pkg.orEmpty(),name.orEmpty())

    @JavascriptInterface
    fun takeNavigation(): String = if (isCallerTrusted()) com.moondrive.launcher.ConnectedNav.take() else ""

    @JavascriptInterface
    fun externalGuidance(): String = if (isCallerTrusted()) com.moondrive.launcher.ConnectedNav.current() else "[]"

    @JavascriptInterface
    fun chooseRoute(id: Int, labels: String): Boolean = runIfTrustedOnMain {
        val host = activityProvider() ?: return@runIfTrustedOnMain
        if (!host.isFinishing && !host.isDestroyed && labels.length <= 4096) {
            val rows = runCatching { org.json.JSONArray(labels) }.getOrNull() ?: return@runIfTrustedOnMain
            val items = Array(minOf(rows.length(), 6)) { rows.optString(it).take(300) }
            android.app.AlertDialog.Builder(host).setTitle("MoonDrive")
                .setItems(items) { _, index ->
                    eventDispatcher.dispatch("moondrive:choice", org.json.JSONObject().put("id", id).put("index", index))
                }.setNegativeButton(android.R.string.cancel, null).show()
        }
    }

    @JavascriptInterface
    fun pickNativeMusic(source: String?): Boolean {
        val selected = source ?: return false
        if (selected != "local" && selected != "usb") return false
        return runIfTrustedOnMain { onPickMusic(selected) }
    }

    @JavascriptInterface
    fun requestNativeMusicVisualizer():Boolean=runIfTrustedOnMain { onRequestMusicVisualizer() }

    @JavascriptInterface
    fun getNativeMusicSpectrum():String=if(isCallerTrusted())musicPlayer.spectrum() else ""

    @JavascriptInterface
    fun getNativeMusicPage(offset: Int, size: Int): String =
        if (isCallerTrusted()) musicLibrary.page(offset,size) else "{}"

    @JavascriptInterface
    fun getNativeMusicState(): String = if (isCallerTrusted()) musicPlayer.state() else "{}"

    @JavascriptInterface
    fun getNativeMusicProgress(): String = if (isCallerTrusted()) musicPlayer.progress() else "{}"

    @JavascriptInterface
    fun getNativeMusicResume(): String = if (isCallerTrusted()) musicPlayer.resume() else "{}"

    @JavascriptInterface
    fun getNativeMusicResumeForSource(source:String?):String = if(isCallerTrusted())musicPlayer.resumeForSource(source.orEmpty()) else "{}"

    @JavascriptInterface
    fun nativeMusicCommand(action: String?, id: String?, seconds: Double, play: Boolean): Boolean {
        if (!isCallerTrusted() || action == null || !seconds.isFinite()) return false
        if ((action == "select" && play || action == "play") && mediaController.getExternalMediaStateJson().optBoolean("isPlaying",false)) {
            mediaController.mediaControl("pause", null)
        }
        return musicPlayer.command(action,id.orEmpty(),seconds,play)
    }

    @JavascriptInterface
    fun configureNativeMusic(gain: Double, balance: Double, bands: String?, repeat: Boolean, shuffle: Boolean): Boolean =
        isCallerTrusted() && bands != null && musicPlayer.configure(gain,balance,bands,repeat,shuffle)

    @JavascriptInterface
    fun getTomTomApiKey(): String {
        if (!isCallerTrusted()) return ""
        return tomTomCredential.read().orEmpty()
    }

    @JavascriptInterface
    fun setTomTomApiKey(value: String?): Boolean {
        if (!isCallerTrusted() || value == null) return false
        return tomTomCredential.save(value.trim())
    }

    @JavascriptInterface
    fun openTomTomKeyGuide(): Boolean {
        if (!isCallerTrusted()) return false
        return runIfTrustedOnMain {
            try {
                appContext.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://my.tomtom.com/")).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                })
            } catch (_: Exception) { /* The inline instructions are still available. */ }
        }
    }

    private fun isCallerTrusted(): Boolean {
        if (!trustedOriginFlag()) return false
        val trackedUrl = currentMainFrameUrlProvider()
        if (!eventDispatcher.isTrustedUrl(trackedUrl)) return false
        if (Looper.getMainLooper().isCurrentThread) {
            return eventDispatcher.isTrustedUrl(webViewRef.get()?.url)
        }
        return true
    }

    private inline fun runIfTrustedOnMain(crossinline block: () -> Unit): Boolean {
        if (!isCallerTrusted()) return false
        mainHandler.post {
            if (!trustedOriginFlag()) return@post
            val liveUrl = webViewRef.get()?.url
            if (!eventDispatcher.isTrustedUrl(liveUrl)) return@post
            block()
        }
        return true
    }

    private fun untrustedResult(operation: String, requestId: String? = null): String {
        systemEventLog.record(
            level = SystemEventLog.LEVEL_ERROR,
            category = "security",
            code = "UNTRUSTED_BRIDGE_CALL",
            operation = operation,
            status = BridgeResult.STATUS_REJECTED,
            message = "Вызов нативного моста из недоверенного источника заблокирован",
        )
        return BridgeResult.rejected(
            operation = operation,
            reason = "Недоверенный источник WebView",
            code = "UNTRUSTED_ORIGIN",
            requestId = requestId,
        ).toString()
    }

    // =========================================================================
    // Actual System State, Device Features & Event/Error Log
    // =========================================================================

    @JavascriptInterface
    fun getActualSystemState(): String {
        if (!isCallerTrusted()) return "{}"
        return capabilitiesProvider.getHardwareStateJson().toString()
    }

    @JavascriptInterface
    fun getPerformanceInfo(): String {
        if (!isCallerTrusted()) return "{}"
        return com.moondrive.launcher.system.AdaptiveDeviceInfo.snapshot(appContext).toString()
    }

    @JavascriptInterface
    fun notifyUiReady(): Boolean = runIfTrustedOnMain { onUiReady() }

    @JavascriptInterface
    fun notifyUiHeartbeat(): Boolean = runIfTrustedOnMain { onUiHeartbeat() }

    @JavascriptInterface
    fun getAutomotiveCore(): String {
        if (!isCallerTrusted()) return "{}"
        return runCatching { automotiveStateProvider?.invoke()?.toString() ?: "{}" }.getOrDefault("{}")
    }

    @JavascriptInterface
    fun requestInstalledAppsRefresh(): Boolean = runIfTrustedOnMain { onAppsRefresh() }

    @JavascriptInterface
    fun getDeviceFeatures(): String {
        if (!isCallerTrusted()) return "{}"
        return featureChecker.getDeviceFeaturesJson().toString()
    }

    @JavascriptInterface
    fun getSystemEvents(): String {
        if (!isCallerTrusted()) return "[]"
        return systemEventLog.getAllJsonArray().toString()
    }

    @JavascriptInterface
    fun clearSystemEvents(): String {
        if (!isCallerTrusted()) return untrustedResult("clearSystemEvents")
        systemEventLog.clear()
        return BridgeResult.success("clearSystemEvents", "Журнал системных событий очищен")
            .toString()
    }

    @JavascriptInterface
    fun copyToClipboard(label: String?, text: String?): String {
        if (!isCallerTrusted()) return untrustedResult("copyToClipboard")
        val value = text ?: ""
        if (value.isEmpty()) {
            return BridgeResult.rejected("copyToClipboard", "Пустой текст для копирования", "EMPTY_TEXT")
                .toString()
        }
        return try {
            val cm = appContext.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                ?: return BridgeResult.unavailable("copyToClipboard", "Буфер обмена недоступен", "CLIPBOARD_UNAVAILABLE").toString()
            val safeLabel = (label ?: "MoonDrive").take(48)
            val safeValue = value.take(250_000)
            cm.setPrimaryClip(ClipData.newPlainText(safeLabel, safeValue))
            BridgeResult.success("copyToClipboard", "Скопировано в буфер обмена").toString()
        } catch (ex: Exception) {
            BridgeResult.error("copyToClipboard", ex.message ?: "Ошибка копирования в буфер", "CLIPBOARD_ERROR")
                .toString()
        }
    }

    @JavascriptInterface
    fun saveDiagnosticFile(filename: String?, content: String?): String {
        if (!isCallerTrusted()) return untrustedResult("saveDiagnosticFile")
        val rawName = filename?.trim().orEmpty()
            .substringAfterLast('/')
            .substringAfterLast('\\')
            .replace(Regex("[^a-zA-Z0-9._-]"), "_")
            .replace("..", "_")
        val safeName = if (rawName.length >= 3) rawName.take(80) else "moondrive-logs.txt"
        val payload = (content ?: "").take(2_000_000)
        val mimeType = when {
            safeName.endsWith(".json", ignoreCase = true) -> "application/json"
            safeName.endsWith(".csv", ignoreCase = true) -> "text/csv"
            safeName.endsWith(".gpx", ignoreCase = true) -> "application/gpx+xml"
            else -> "text/plain"
        }

        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val values = ContentValues().apply {
                    put(MediaStore.Downloads.DISPLAY_NAME, safeName)
                    put(MediaStore.Downloads.MIME_TYPE, mimeType)
                    put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/MoonDrive")
                }
                val resolver = appContext.contentResolver
                val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                if (uri != null) {
                    (resolver.openOutputStream(uri) ?: throw java.io.IOException()).use { stream ->
                        stream.write(payload.toByteArray(Charsets.UTF_8))
                    }
                    return BridgeResult.success(
                        operation = "saveDiagnosticFile",
                        message = "Файл сохранён в Загрузки/MoonDrive/$safeName",
                        extra = mapOf("filename" to safeName, "path" to "Download/MoonDrive/$safeName"),
                    ).toString()
                }
            }

            // Legacy Android (6.0 - 9.0): try public Downloads first, fallback to app external Downloads dir
            @Suppress("DEPRECATION")
            val publicDownloads = File(
                Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                "MoonDrive",
            )
            val targetFile: File = try {
                if (!publicDownloads.exists()) publicDownloads.mkdirs()
                val candidate = File(publicDownloads, safeName)
                candidate.writeText(payload, Charsets.UTF_8)
                candidate
            } catch (_: Exception) {
                val appDir = appContext.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS)
                    ?: File(appContext.filesDir, "diagnostics")
                if (!appDir.exists()) appDir.mkdirs()
                val candidate = File(appDir, safeName)
                candidate.writeText(payload, Charsets.UTF_8)
                candidate
            }

            BridgeResult.success(
                operation = "saveDiagnosticFile",
                message = "Файл сохранён: ${targetFile.absolutePath}",
                extra = mapOf("filename" to safeName, "path" to targetFile.absolutePath),
            ).toString()
        } catch (ex: Exception) {
            val err = BridgeResult.error(
                operation = "saveDiagnosticFile",
                reason = ex.message ?: "Не удалось сохранить файл лога",
                code = "DIAGNOSTIC_SAVE_ERROR",
            )
            systemEventLog.recordFromResult("diagnostics", err)
            err.toString()
        }
    }

    @JavascriptInterface
    fun shareDiagnosticText(title: String?, content: String?): String {
        if (!isCallerTrusted()) return untrustedResult("shareDiagnosticText")
        val text = (content ?: "").take(200_000)
        if (text.isEmpty()) {
            return BridgeResult.rejected("shareDiagnosticText", "Лог пуст", "EMPTY_TEXT").toString()
        }
        val safeTitle = (title ?: "MoonDrive Diagnostic Log").take(80)
        return try {
            val sendIntent = Intent(Intent.ACTION_SEND).apply {
                type = "text/plain"
                putExtra(Intent.EXTRA_SUBJECT, safeTitle)
                putExtra(Intent.EXTRA_TEXT, text)
            }
            val chooser = Intent.createChooser(sendIntent, safeTitle).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            appContext.startActivity(chooser)
            BridgeResult.success("shareDiagnosticText", "Открыто окно отправки отчёта").toString()
        } catch (ex: Exception) {
            BridgeResult.error(
                operation = "shareDiagnosticText",
                reason = ex.message ?: "Нет доступного приложения для отправки текста",
                code = "SHARE_UNAVAILABLE",
            ).toString()
        }
    }

    // =========================================================================
    // ANRWatchdog Telemetry, Export & Endpoint Upload
    // =========================================================================

    private fun buildDeviceInfoSnapshot(): JSONObject = JSONObject().apply {
        put("appVersion", getAppVersion())
        put("packageName", appContext.packageName)
        put("manufacturer", Build.MANUFACTURER ?: "")
        put("model", Build.MODEL ?: "")
        put("androidRelease", Build.VERSION.RELEASE ?: "")
        put("sdkInt", Build.VERSION.SDK_INT)
    }

    private fun buildAnrReportContent(format: String?): Pair<String, String> {
        val ext = if (format?.trim().equals("txt", ignoreCase = true)) "txt" else "json"
        val stamp = SimpleDateFormat("yyyy-MM-dd_HH-mm-ss", Locale.US).format(Date())
        val filename = "moondrive-anr-$stamp.$ext"
        val stats = anrWatchdog?.getStatsJson() ?: JSONObject()
        val deviceInfo = buildDeviceInfoSnapshot()
        val events = systemEventLog.getAllJsonArray()
        val store = anrTelemetryStore
        val content = if (ext == "txt") {
            store?.buildExportReportText(stats, deviceInfo, events)
                ?: "MoonDrive ANRWatchdog Telemetry Report\n${stats.toString(2)}"
        } else {
            (store?.buildExportBundleJson(stats, deviceInfo, events) ?: JSONObject().apply {
                put("format", "moondrive-anr-telemetry")
                put("schemaVersion", 1)
                put("device", deviceInfo)
                put("watchdog", stats)
                put("reports", JSONArray())
            }).toString(2)
        }
        return filename to content
    }

    @JavascriptInterface
    fun getAnrTelemetry(): String {
        if (!isCallerTrusted()) return "{}"
        val cfg = anrConfigProvider?.invoke()
        return anrWatchdog?.getTelemetryJson(
            endpointUrl = cfg?.first,
            autoUpload = cfg?.second ?: false,
        )?.toString() ?: "{}"
    }

    @JavascriptInterface
    fun exportAnrReportFile(format: String?): String {
        if (!isCallerTrusted()) return untrustedResult("exportAnrReportFile")
        val (filename, content) = buildAnrReportContent(format)
        return saveDiagnosticFile(filename, content)
    }

    @JavascriptInterface
    fun shareAnrReport(format: String?): String {
        if (!isCallerTrusted()) return untrustedResult("shareAnrReport")
        val (filename, content) = buildAnrReportContent(format)
        val mimeType = if (filename.endsWith(".json")) "application/json" else "text/plain"
        return try {
            val shareDir = File(appContext.cacheDir, "anr_share")
            if (!shareDir.exists()) shareDir.mkdirs()
            // Keep share cache clean (retain only the latest file)
            shareDir.listFiles()?.forEach { old ->
                if (old.name != filename) old.delete()
            }
            val outFile = File(shareDir, filename)
            outFile.writeText(content, Charsets.UTF_8)
            val uri = FileProvider.getUriForFile(
                appContext,
                "${appContext.packageName}.fileprovider",
                outFile,
            )
            val sendIntent = Intent(Intent.ACTION_SEND).apply {
                type = mimeType
                putExtra(Intent.EXTRA_SUBJECT, "MoonDrive ANR Report ($filename)")
                putExtra(Intent.EXTRA_STREAM, uri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            val chooser = Intent.createChooser(sendIntent, "Отправить отчёт ANR").apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            appContext.startActivity(chooser)
            BridgeResult.success(
                operation = "shareAnrReport",
                message = "Открыто окно отправки файла $filename",
                extra = mapOf("filename" to filename),
            ).toString()
        } catch (_: Exception) {
            shareDiagnosticText("MoonDrive ANR Report", content)
        }
    }

    @JavascriptInterface
    fun setAnrTelemetryConfig(endpointUrl: String?, autoUpload: Boolean): String {
        if (!isCallerTrusted()) return untrustedResult("setAnrTelemetryConfig")
        val trimmed = endpointUrl?.trim().orEmpty()
        if (trimmed.isNotEmpty() && !AnrTelemetryStore.isValidHttpsEndpoint(trimmed)) {
            return BridgeResult.rejected(
                operation = "setAnrTelemetryConfig",
                reason = "Укажите корректный HTTPS URL endpoint",
                code = "INVALID_ENDPOINT_URL",
            ).toString()
        }
        onSetAnrTelemetryConfig?.invoke(trimmed, autoUpload)
        return BridgeResult.success(
            operation = "setAnrTelemetryConfig",
            message = "Настройки телеметрии ANR сохранены",
            extra = mapOf("endpointConfigured" to trimmed.isNotEmpty(), "autoUpload" to autoUpload),
        ).toString()
    }

    @JavascriptInterface
    fun uploadAnrTelemetryAsync(endpointUrl: String?, requestId: String?): String {
        if (!isCallerTrusted()) return untrustedResult("uploadAnrTelemetry", requestId)
        val cleanReqId = requestId?.trim()?.takeIf { it.isNotEmpty() }
        val handler = onUploadAnrTelemetry
            ?: return BridgeResult.unavailable(
                operation = "uploadAnrTelemetry",
                reason = "Сервис отправки телеметрии недоступен",
                code = "TELEMETRY_UPLOAD_UNAVAILABLE",
                requestId = cleanReqId,
            ).toString()
        return handler(endpointUrl, cleanReqId).toString()
    }

    @JavascriptInterface
    fun clearAnrReports(): String {
        if (!isCallerTrusted()) return untrustedResult("clearAnrReports")
        anrTelemetryStore?.clear()
        val cfg = anrConfigProvider?.invoke()
        val snapshot = anrWatchdog?.getTelemetryJson(
            endpointUrl = cfg?.first,
            autoUpload = cfg?.second ?: false,
        )
        if (snapshot != null) {
            eventDispatcher.dispatch(AnrWatchdog.EVENT_ANR_TELEMETRY, snapshot)
        }
        return BridgeResult.success("clearAnrReports", "История отчётов ANRWatchdog очищена").toString()
    }

    // =========================================================================
    // Native In-App APK Self-Updater (StradaOS + Aero TV pattern)
    // =========================================================================

    @JavascriptInterface
    fun getAppUpdateState(): String {
        if (!isCallerTrusted()) return "{}"
        return appUpdateController?.getStateJson()?.toString() ?: "{}"
    }

    @JavascriptInterface
    fun downloadAndInstallUpdateAsync(
        apkUrl: String?,
        version: String?,
        expectedSha256: String?,
        requestId: String?,
    ): String {
        if (!isCallerTrusted()) return untrustedResult("downloadUpdate", requestId)
        val controller = appUpdateController
            ?: return BridgeResult.unavailable(
                operation = "downloadUpdate",
                reason = "Модуль обновлений Android недоступен",
                code = "UPDATER_UNAVAILABLE",
                requestId = requestId,
            ).toString()
        return controller.downloadAndInstallAsync(apkUrl, version, expectedSha256, requestId).toString()
    }

    @JavascriptInterface
    fun installDownloadedUpdate(): String {
        if (!isCallerTrusted()) return untrustedResult("installUpdate")
        val controller = appUpdateController
            ?: return BridgeResult.unavailable(
                operation = "installUpdate",
                reason = "Модуль обновлений Android недоступен",
                code = "UPDATER_UNAVAILABLE",
            ).toString()
        return controller.installDownloadedUpdate().toString()
    }

    @JavascriptInterface
    fun cancelUpdateDownload(): String {
        if (!isCallerTrusted()) return untrustedResult("cancelUpdateDownload")
        val controller = appUpdateController
            ?: return BridgeResult.unavailable(
                operation = "cancelUpdateDownload",
                reason = "Модуль обновлений Android недоступен",
                code = "UPDATER_UNAVAILABLE",
            ).toString()
        return controller.cancelDownload().toString()
    }

    // =========================================================================
    // Unified PermissionManager (Runtime & Special System Permissions)
    // =========================================================================

    @JavascriptInterface
    fun getPermissionsState(): String {
        if (!isCallerTrusted()) return "{}"
        return permissionManager.getSnapshotJson(activityProvider()).toString()
    }

    @JavascriptInterface
    fun recheckPermissions(): String {
        if (!isCallerTrusted()) return "{}"
        val snapshot = permissionManager.getSnapshotJson(activityProvider())
        eventDispatcher.dispatch("moondrive:permissions", snapshot)
        eventDispatcher.dispatch("moondrive:hardware", capabilitiesProvider.getHardwareStateJson())
        mediaController.refreshOnResume()
        locationController.syncRegistration()
        phoneController.refreshOnResume()
        return snapshot.toString()
    }

    @JavascriptInterface
    fun requestPermission(key: String?): String = requestPermissionAsync(key, null)

    @JavascriptInterface
    fun requestPermissionAsync(key: String?, requestId: String?): String {
        if (!isCallerTrusted()) return untrustedResult("requestPermission", requestId)
        val safeKey = key?.trim().orEmpty()
        val cleanReqId = requestId?.trim()?.takeIf { it.isNotEmpty() }
        if (safeKey.isEmpty() || safeKey == "all") {
            return requestAllRuntimePermissionsAsync(cleanReqId)
        }
        if (safeKey !in ALLOWED_PERMISSION_KEYS) {
            return BridgeResult.rejected(
                operation = "requestPermission",
                reason = "Неизвестный ключ разрешения: $safeKey",
                code = "INVALID_PERMISSION_KEY",
                requestId = cleanReqId,
            ).toString()
        }

        val isSpecial = safeKey == PermissionManager.KEY_WRITE_SETTINGS ||
            safeKey == PermissionManager.KEY_NOTIFICATION_LISTENER ||
            safeKey == PermissionManager.KEY_APP_SETTINGS ||
            safeKey == PermissionManager.KEY_LOCATION_SOURCE ||
            safeKey == PermissionManager.KEY_BLUETOOTH_SETTINGS

        if (isSpecial) {
            val alreadyGranted =
                (safeKey == PermissionManager.KEY_WRITE_SETTINGS && permissionManager.canWriteSettings()) ||
                    (safeKey == PermissionManager.KEY_NOTIFICATION_LISTENER &&
                        permissionManager.isNotificationListenerEnabled())
            if (alreadyGranted) {
                return BridgeResult.success(
                    operation = "requestPermission:$safeKey",
                    message = "Разрешение уже выдано",
                    extra = mapOf("key" to safeKey, "granted" to true),
                    requestId = cleanReqId,
                ).toString()
            }
            val queued = runIfTrustedOnMain { onOpenPermissionSettings(safeKey, cleanReqId) }
            val result = if (queued) {
                if (cleanReqId != null) {
                    BridgeResult.pending(
                        operation = "requestPermission:$safeKey",
                        requestId = cleanReqId,
                        message = "Открыты системные настройки для $safeKey",
                        extra = mapOf("key" to safeKey, "openedSettings" to true),
                    )
                } else {
                    BridgeResult.success(
                        operation = "requestPermission:$safeKey",
                        message = "Открыты системные настройки для $safeKey",
                        extra = mapOf("key" to safeKey, "openedSettings" to true),
                    )
                }
            } else {
                BridgeResult.error(
                    operation = "requestPermission:$safeKey",
                    reason = "Не удалось открыть настройки для $safeKey",
                    code = "SETTINGS_DISPATCH_FAILED",
                    requestId = cleanReqId,
                )
            }
            systemEventLog.recordFromResult("permissions", result)
            return result.toString()
        }

        if (permissionManager.isGranted(safeKey)) {
            return BridgeResult.success(
                operation = "requestPermission:$safeKey",
                message = "Разрешение уже выдано",
                extra = mapOf("key" to safeKey, "granted" to true),
                requestId = cleanReqId,
            ).toString()
        }

        val snapshotItem = permissionManager.buildSnapshot(activityProvider())
            .firstOrNull { it.key == safeKey }

        if (snapshotItem?.permanentlyDenied == true) {
            val queued = runIfTrustedOnMain { onOpenPermissionSettings(safeKey, cleanReqId) }
            val result = if (queued) {
                BridgeResult.rejected(
                    operation = "requestPermission:$safeKey",
                    reason = "Разрешение заблокировано — открыты настройки приложения",
                    code = "PERMANENTLY_DENIED",
                    extra = mapOf(
                        "key" to safeKey,
                        "permanentlyDenied" to true,
                        "openedSettings" to true,
                    ),
                    requestId = cleanReqId,
                )
            } else {
                BridgeResult.error(
                    operation = "requestPermission:$safeKey",
                    reason = "Не удалось открыть настройки приложения",
                    code = "SETTINGS_DISPATCH_FAILED",
                    requestId = cleanReqId,
                )
            }
            systemEventLog.recordFromResult("permissions", result)
            return result.toString()
        }

        val queued = runIfTrustedOnMain { onRequestRuntimePermissions(listOf(safeKey), cleanReqId) }
        return if (queued) {
            if (cleanReqId != null) {
                BridgeResult.pending(
                    operation = "requestPermission:$safeKey",
                    requestId = cleanReqId,
                    message = "Запрос runtime-разрешения отправлен",
                    extra = mapOf("key" to safeKey, "requested" to true),
                ).toString()
            } else {
                BridgeResult.success(
                    operation = "requestPermission:$safeKey",
                    message = "Запрос runtime-разрешения отправлен",
                    extra = mapOf("key" to safeKey, "requested" to true),
                ).toString()
            }
        } else {
            BridgeResult.error(
                operation = "requestPermission:$safeKey",
                reason = "Не удалось запустить системный запрос",
                code = "RUNTIME_REQUEST_FAILED",
                requestId = cleanReqId,
            ).toString()
        }
    }

    @JavascriptInterface
    fun requestAllRuntimePermissions(): String = requestAllRuntimePermissionsAsync(null)

    @JavascriptInterface
    fun requestAllRuntimePermissionsAsync(requestId: String?): String {
        if (!isCallerTrusted()) return untrustedResult("requestAllRuntimePermissions", requestId)
        val cleanReqId = requestId?.trim()?.takeIf { it.isNotEmpty() }
        val missing = permissionManager.getMissingRuntimePermissionsForKeys(null)
        if (missing.isEmpty()) {
            return BridgeResult.success(
                operation = "requestAllRuntimePermissions",
                message = "Все runtime-разрешения уже выданы",
                extra = mapOf("granted" to true),
                requestId = cleanReqId,
            ).toString()
        }

        val snapshot = permissionManager.buildSnapshot(activityProvider())
        val runtimeDenied = snapshot.filter { it.kind == "runtime" && !it.granted }
        if (runtimeDenied.isNotEmpty() && runtimeDenied.all { it.permanentlyDenied }) {
            val queued = runIfTrustedOnMain {
                onOpenPermissionSettings(PermissionManager.KEY_APP_SETTINGS, cleanReqId)
            }
            val result = BridgeResult.rejected(
                operation = "requestAllRuntimePermissions",
                reason = "Разрешения заблокированы — открыты настройки приложения",
                code = "PERMANENTLY_DENIED",
                extra = mapOf("permanentlyDenied" to true, "openedSettings" to queued),
                requestId = cleanReqId,
            )
            systemEventLog.recordFromResult("permissions", result)
            return result.toString()
        }

        val queued = runIfTrustedOnMain { onRequestRuntimePermissions(null, cleanReqId) }
        return if (queued) {
            if (cleanReqId != null) {
                BridgeResult.pending(
                    operation = "requestAllRuntimePermissions",
                    requestId = cleanReqId,
                    message = "Системный диалог разрешений открыт",
                    extra = mapOf("requested" to true),
                ).toString()
            } else {
                BridgeResult.success(
                    operation = "requestAllRuntimePermissions",
                    message = "Системный диалог разрешений открыт",
                    extra = mapOf("requested" to true),
                ).toString()
            }
        } else {
            BridgeResult.error(
                operation = "requestAllRuntimePermissions",
                reason = "Не удалось запустить системный диалог разрешений",
                requestId = cleanReqId,
            ).toString()
        }
    }

    @JavascriptInterface
    fun requestPermissionsForKeys(keysCsv: String?): String =
        requestPermissionsForKeysAsync(keysCsv, null)

    @JavascriptInterface
    fun requestPermissionsForKeysAsync(keysCsv: String?, requestId: String?): String {
        if (!isCallerTrusted()) return untrustedResult("requestPermissionsForKeys", requestId)
        val cleanReqId = requestId?.trim()?.takeIf { it.isNotEmpty() }
        val keys = keysCsv?.split(',')
            ?.map { it.trim() }
            ?.filter { it.isNotEmpty() && it in RUNTIME_PERMISSION_KEYS }
            ?.distinct()
            .orEmpty()
        if (keys.isEmpty()) {
            return requestAllRuntimePermissionsAsync(cleanReqId)
        }
        val missing = permissionManager.getMissingRuntimePermissionsForKeys(keys)
        if (missing.isEmpty()) {
            return BridgeResult.success(
                operation = "requestPermissionsForKeys",
                message = "Выбранные разрешения уже выданы",
                extra = mapOf("granted" to true, "keys" to keys.joinToString(",")),
                requestId = cleanReqId,
            ).toString()
        }
        val snapshot = permissionManager.buildSnapshot(activityProvider())
        val deniedRequested = snapshot.filter { it.key in keys && it.kind == "runtime" && !it.granted }
        if (deniedRequested.isNotEmpty() && deniedRequested.all { it.permanentlyDenied }) {
            val queued = runIfTrustedOnMain {
                onOpenPermissionSettings(PermissionManager.KEY_APP_SETTINGS, cleanReqId)
            }
            val result = BridgeResult.rejected(
                operation = "requestPermissionsForKeys",
                reason = "Разрешения заблокированы — открыты настройки приложения",
                code = "PERMANENTLY_DENIED",
                extra = mapOf("permanentlyDenied" to true, "openedSettings" to queued),
                requestId = cleanReqId,
            )
            systemEventLog.recordFromResult("permissions", result)
            return result.toString()
        }
        val queued = runIfTrustedOnMain { onRequestRuntimePermissions(keys, cleanReqId) }
        return if (queued) {
            if (cleanReqId != null) {
                BridgeResult.pending(
                    operation = "requestPermissionsForKeys",
                    requestId = cleanReqId,
                    message = "Системный диалог разрешений открыт",
                    extra = mapOf("requested" to true),
                ).toString()
            } else {
                BridgeResult.success(
                    operation = "requestPermissionsForKeys",
                    message = "Системный диалог разрешений открыт",
                    extra = mapOf("requested" to true),
                ).toString()
            }
        } else {
            BridgeResult.error(
                operation = "requestPermissionsForKeys",
                reason = "Не удалось запустить системный запрос разрешений",
                requestId = cleanReqId,
            ).toString()
        }
    }

    @JavascriptInterface
    fun openPermissionSettings(key: String?): Boolean {
        if (!isCallerTrusted()) return false
        val safeKey = key?.trim().orEmpty().ifEmpty { PermissionManager.KEY_APP_SETTINGS }
        if (safeKey !in ALLOWED_PERMISSION_KEYS) return false
        return runIfTrustedOnMain { onOpenPermissionSettings(safeKey, null) }
    }

    // =========================================================================
    // Volume (AudioManager) & Global Brightness (Settings.System)
    // =========================================================================

    @Volatile
    private var pausedMediaByMute = false

    @JavascriptInterface
    fun getVolume(): Int {
        if (!isCallerTrusted()) return -1
        return audioController.getVolumePercent()
    }

    @JavascriptInterface
    fun isMuted(): Boolean {
        if (!isCallerTrusted()) return false
        return audioController.isMuted()
    }

    @JavascriptInterface
    fun setMuted(muted: Boolean): String {
        if (!isCallerTrusted()) return untrustedResult("setMuted")
        val result = audioController.setMuted(muted)
        val status = result.optString("status")
        if (status == BridgeResult.STATUS_SUCCESS) {
            if (!muted && pausedMediaByMute) {
                pausedMediaByMute = false
                mediaController.mediaControl("play", null)
            }
            eventDispatcher.dispatch(
                "moondrive:hardware",
                JSONObject().apply {
                    put("volume", if (muted) 0 else result.optInt("volume"))
                    put("isMuted", result.optBoolean("muted", muted))
                },
            )
            return result.toString()
        }

        // Fixed-volume MCU head units cannot silence STREAM_MUSIC via AudioManager:
        // pause active external playback so the Driving Mode mute button actually silences music.
        if (muted) {
            val mediaRes = mediaController.mediaControl("pause", null)
            if (mediaRes.optString("status") == BridgeResult.STATUS_SUCCESS) {
                pausedMediaByMute = true
                val fallback = BridgeResult.success(
                    operation = "setMuted",
                    message = "Громкость фиксирована на ГУ — воспроизведение поставлено на паузу",
                    extra = mapOf("muted" to true, "pausedPlayback" to true),
                )
                eventDispatcher.dispatch(
                    "moondrive:hardware",
                    JSONObject().apply {
                        put("volume", 0)
                        put("isMuted", true)
                    },
                )
                return fallback.toString()
            }
        } else if (pausedMediaByMute) {
            pausedMediaByMute = false
            mediaController.mediaControl("play", null)
        }

        systemEventLog.recordFromResult("audio", result)
        return result.toString()
    }

    @JavascriptInterface
    fun setVolume(volumePercent: Int): String {
        if (!isCallerTrusted()) return untrustedResult("setVolume")
        val result = audioController.setVolumePercent(volumePercent)
        if (result.optString("status") == BridgeResult.STATUS_SUCCESS) {
            eventDispatcher.dispatch(
                "moondrive:hardware",
                JSONObject().apply {
                    put("volume", result.optInt("volume"))
                    put("isMuted", result.optBoolean("muted", false))
                },
            )
        } else {
            systemEventLog.recordFromResult("audio", result)
        }
        return result.toString()
    }

    @JavascriptInterface
    fun canWriteSettings(): Boolean {
        if (!isCallerTrusted()) return false
        return permissionManager.canWriteSettings()
    }

    @JavascriptInterface
    fun requestWriteSettingsPermission(): Boolean {
        if (!isCallerTrusted()) return false
        return runIfTrustedOnMain {
            onOpenPermissionSettings(PermissionManager.KEY_WRITE_SETTINGS, null)
        }
    }

    @JavascriptInterface
    fun getBrightness(): Int {
        if (!isCallerTrusted()) return -1
        return brightnessController.getBrightnessPercent()
    }

    @JavascriptInterface
    fun setBrightness(brightnessPercent: Int): String {
        if (!isCallerTrusted()) return untrustedResult("setBrightness")
        val result = brightnessController.setBrightnessPercent(brightnessPercent, windowProvider())
        if (result.optString("status") == BridgeResult.STATUS_SUCCESS) {
            eventDispatcher.dispatch(
                "moondrive:hardware",
                JSONObject().apply {
                    put("brightness", result.optInt("brightness"))
                    put("brightnessAutoMode", result.optBoolean("autoMode", false))
                },
            )
        } else {
            systemEventLog.recordFromResult("brightness", result)
        }
        return result.toString()
    }

    // =========================================================================
    // WakeLock (PowerManager)
    // =========================================================================

    @JavascriptInterface
    fun setWakeLock(enabled: Boolean): String {
        if (!isCallerTrusted()) return untrustedResult("setWakeLock")
        return wakeLockController.setEnabled(enabled, windowProvider()).toString()
    }

    @JavascriptInterface
    fun isWakeLockActive(): Boolean {
        if (!isCallerTrusted()) return false
        return wakeLockController.isActive()
    }

    // =========================================================================
    // System Capabilities, Hardware Modules & Bluetooth Profiles (A2DP / HFP)
    // =========================================================================

    @JavascriptInterface
    fun getSystemCapabilities(): String {
        if (!isCallerTrusted()) return "{}"
        return capabilitiesProvider.getCapabilitiesJson().toString()
    }

    @JavascriptInterface
    fun getHardwareState(): String {
        if (!isCallerTrusted()) return "{}"
        return capabilitiesProvider.getHardwareStateJson().toString()
    }

    @JavascriptInterface
    fun setHardwareModule(module: String?, enabled: Boolean): String {
        if (!isCallerTrusted()) return untrustedResult("setHardwareModule")
        val safeModule = module?.trim().orEmpty()
        if (safeModule.length > 40) {
            return BridgeResult.rejected(
                "setHardwareModule",
                "Некорректное имя модуля",
                "INVALID_MODULE_NAME",
            ).toString()
        }
        val result = capabilitiesProvider.setHardwareModule(safeModule, enabled)
        if (result.optString("status") == BridgeResult.STATUS_SUCCESS) {
            eventDispatcher.dispatch("moondrive:hardware", capabilitiesProvider.getHardwareStateJson())
        }
        return result.toString()
    }

    @JavascriptInterface
    fun getBluetoothDevices(): String {
        if (!isCallerTrusted()) return "[]"
        return bluetoothController.getBluetoothDevicesArray().toString()
    }

    @JavascriptInterface
    fun getPairedBluetoothDevices(): String = getBluetoothDevices()

    @JavascriptInterface
    fun connectBluetoothDevice(addressOrId: String?): String =
        connectBluetoothDeviceAsync(addressOrId, null)

    @JavascriptInterface
    fun connectBluetoothDeviceAsync(addressOrId: String?, requestId: String?): String {
        if (!isCallerTrusted()) return untrustedResult("connectBluetoothDevice", requestId)
        val cleanReqId = requestId?.trim()?.takeIf { it.isNotEmpty() }
        return bluetoothController.connectDevice(addressOrId, cleanReqId).toString()
    }

    @JavascriptInterface
    fun disconnectBluetoothDevice(addressOrId: String?): String =
        disconnectBluetoothDeviceAsync(addressOrId, null)

    @JavascriptInterface
    fun disconnectBluetoothDeviceAsync(addressOrId: String?, requestId: String?): String {
        if (!isCallerTrusted()) return untrustedResult("disconnectBluetoothDevice", requestId)
        val cleanReqId = requestId?.trim()?.takeIf { it.isNotEmpty() }
        return bluetoothController.disconnectDevice(addressOrId, cleanReqId).toString()
    }

    @JavascriptInterface
    fun getBluetoothScanState(): String {
        if (!isCallerTrusted()) return "{}"
        return bluetoothController.getScanStateJson().toString()
    }

    @JavascriptInterface
    fun scanBluetoothDevices(): String {
        if (!isCallerTrusted()) return untrustedResult("scanBluetoothDevices")
        return bluetoothController.startDiscovery().toString()
    }

    @JavascriptInterface
    fun stopBluetoothScan(): String {
        if (!isCallerTrusted()) return untrustedResult("stopBluetoothScan")
        return bluetoothController.stopDiscovery().toString()
    }

    @JavascriptInterface
    fun pairBluetoothDevice(addressOrId: String?): String {
        if (!isCallerTrusted()) return untrustedResult("pairBluetoothDevice")
        return bluetoothController.pairDevice(addressOrId).toString()
    }

    @JavascriptInterface
    fun unpairBluetoothDevice(addressOrId: String?): String {
        if (!isCallerTrusted()) return untrustedResult("unpairBluetoothDevice")
        return bluetoothController.unpairDevice(addressOrId).toString()
    }

    @JavascriptInterface
    fun getWifiState(): String {
        if (!isCallerTrusted()) return "{}"
        return capabilitiesProvider.getWifiStatusJson().toString()
    }

    @JavascriptInterface
    fun scanWifiNetworks(): String {
        if (!isCallerTrusted()) return untrustedResult("scanWifiNetworks")
        return capabilitiesProvider.scanWifiNetworks().toString()
    }

    // =========================================================================
    // GPS (Android Location API)
    // =========================================================================

    @JavascriptInterface
    fun getLocation(): String {
        if (!isCallerTrusted()) return "{}"
        return locationController.getLocationJson().toString()
    }

    @JavascriptInterface
    fun setGpsEnabled(enabled: Boolean): String {
        if (!isCallerTrusted()) return untrustedResult("setGpsEnabled")
        return locationController.setGpsTrackingEnabled(enabled).toString()
    }

    // =========================================================================
    // Ambient Light Sensor (Sensor.TYPE_LIGHT)
    // =========================================================================

    @JavascriptInterface
    fun getLux(): Double {
        if (!isCallerTrusted()) return -1.0
        return lightSensorController?.getLuxOrNegative() ?: -1.0
    }

    @JavascriptInterface
    fun isLightSensorAvailable(): Boolean {
        if (!isCallerTrusted()) return false
        return lightSensorController?.isSensorAvailable() == true
    }

    // =========================================================================
    // ELM327 OBD-II Connection & Vehicle Module States
    // =========================================================================

    @JavascriptInterface
    fun getObdStatus(): String {
        if (!isCallerTrusted()) return "{}"
        return obdManager.getStatusJson().toString()
    }

    @JavascriptInterface
    fun getTelemetry(): String {
        if (!isCallerTrusted()) return "{}"
        val json = obdManager.getLatestTelemetryJson()
        val mcu = mcuMonitor
        if (mcu != null) {
            mcu.isHeadlightsOn()?.let { json.put("headlightsOn", it) }
            if (!obdManager.isConnected()) {
                if (!json.has("voltage12v") || json.isNull("voltage12v")) {
                    mcu.getVoltage12v()?.let { json.put("voltage12v", it) }
                }
                if (!json.has("outsideTempC") || json.isNull("outsideTempC")) {
                    mcu.getOutsideTempC()?.let { json.put("outsideTempC", it) }
                }
            }
        }
        return json.toString()
    }

    @JavascriptInterface
    fun getObdAdapters(): String {
        if (!isCallerTrusted()) return "[]"
        return obdManager.getAvailableAdaptersJson().toString()
    }

    @JavascriptInterface
    fun getObdBleScanState(): String {
        if (!isCallerTrusted()) return "{}"
        return obdManager.getObdBleScanStateJson().toString()
    }

    @JavascriptInterface
    fun startObdBleScan(): String {
        if (!isCallerTrusted()) return untrustedResult("startObdBleScan")
        return obdManager.startObdBleScan().toString()
    }

    @JavascriptInterface
    fun stopObdBleScan(): String {
        if (!isCallerTrusted()) return untrustedResult("stopObdBleScan")
        return obdManager.stopObdBleScan().toString()
    }

    @JavascriptInterface
    fun connectObd(transport: String?, addressOrPort: String?): String =
        connectObdAsync(transport, addressOrPort, null)

    @JavascriptInterface
    fun connectObdAsync(transport: String?, addressOrPort: String?, requestId: String?): String {
        if (!isCallerTrusted()) return untrustedResult("connectObd", requestId)
        val cleanReqId = requestId?.trim()?.takeIf { it.isNotEmpty() }
        return obdManager.connect(transport, addressOrPort, cleanReqId).toString()
    }

    @JavascriptInterface
    fun disconnectObd(): String {
        if (!isCallerTrusted()) return untrustedResult("disconnectObd")
        return obdManager.disconnect().toString()
    }

    @JavascriptInterface
    fun setObdAutoReconnect(enabled: Boolean): String {
        if (!isCallerTrusted()) return untrustedResult("setObdAutoReconnect")
        return obdManager.setAutoReconnect(enabled).toString()
    }

    @JavascriptInterface
    fun triggerObdReconnect(): String {
        if (!isCallerTrusted()) return untrustedResult("triggerObdReconnect")
        return obdManager.triggerAutoReconnect().toString()
    }

    @JavascriptInterface
    fun getTpmsStatus(): String {
        if (!isCallerTrusted()) return "{}"
        return bleTpmsManager?.getStatusJson()?.toString() ?: "{}"
    }

    @JavascriptInterface
    fun getTpmsScanState(): String {
        if (!isCallerTrusted()) return "{}"
        return bleTpmsManager?.getScanStateJson()?.toString() ?: "{}"
    }

    @JavascriptInterface
    fun startTpmsBleScan(): String {
        if (!isCallerTrusted()) return untrustedResult("startTpmsBleScan")
        val tpms = bleTpmsManager ?: return BridgeResult.unavailable(
            "startTpmsBleScan",
            "BLE TPMS модуль недоступен",
            "TPMS_UNAVAILABLE",
        ).toString()
        return tpms.startScan().toString()
    }

    @JavascriptInterface
    fun stopTpmsBleScan(): String {
        if (!isCallerTrusted()) return untrustedResult("stopTpmsBleScan")
        val tpms = bleTpmsManager ?: return BridgeResult.unavailable(
            "stopTpmsBleScan",
            "BLE TPMS модуль недоступен",
            "TPMS_UNAVAILABLE",
        ).toString()
        return tpms.stopScan().toString()
    }

    @JavascriptInterface
    fun connectBleTpms(address: String?): String = connectBleTpmsAsync(address, null)

    @JavascriptInterface
    fun connectBleTpmsAsync(address: String?, requestId: String?): String {
        if (!isCallerTrusted()) return untrustedResult("connectBleTpms", requestId)
        val cleanReqId = requestId?.trim()?.takeIf { it.isNotEmpty() }
        val tpms = bleTpmsManager ?: return BridgeResult.unavailable(
            "connectBleTpms",
            "BLE TPMS модуль недоступен",
            "TPMS_UNAVAILABLE",
            requestId = cleanReqId,
        ).toString()
        return tpms.connect(address, cleanReqId).toString()
    }

    @JavascriptInterface
    fun disconnectBleTpms(): String {
        if (!isCallerTrusted()) return untrustedResult("disconnectBleTpms")
        val tpms = bleTpmsManager ?: return BridgeResult.unavailable(
            "disconnectBleTpms",
            "BLE TPMS модуль недоступен",
            "TPMS_UNAVAILABLE",
        ).toString()
        return tpms.disconnect().toString()
    }

    @JavascriptInterface
    fun setTpmsAutoReconnect(enabled: Boolean): String {
        if (!isCallerTrusted()) return untrustedResult("setTpmsAutoReconnect")
        val tpms = bleTpmsManager ?: return BridgeResult.unavailable(
            "setTpmsAutoReconnect",
            "BLE TPMS модуль недоступен",
            "TPMS_UNAVAILABLE",
        ).toString()
        return tpms.setAutoReconnect(enabled).toString()
    }

    @JavascriptInterface
    fun triggerTpmsReconnect(): String {
        if (!isCallerTrusted()) return untrustedResult("triggerTpmsReconnect")
        val tpms = bleTpmsManager ?: return BridgeResult.unavailable(
            "triggerTpmsReconnect",
            "BLE TPMS модуль недоступен",
            "TPMS_UNAVAILABLE",
        ).toString()
        return tpms.triggerAutoReconnect().toString()
    }

    @JavascriptInterface
    fun sendObdRaw(command: String?): String {
        if (!isCallerTrusted()) return "UNTRUSTED_ORIGIN"
        return obdManager.sendObdRawSync(command)
    }

    @JavascriptInterface
    fun sendObdRawAsync(command: String?, requestId: String?): String {
        if (!isCallerTrusted()) return untrustedResult("sendObdRaw", requestId)
        val cleanReqId = requestId?.trim()?.takeIf { it.isNotEmpty() }
        return obdManager.sendObdRawAsync(command, cleanReqId).toString()
    }

    @JavascriptInterface
    fun getCanStatus(): String {
        if (!isCallerTrusted()) return "{}"
        return JSONObject().apply {
            put("available", false)
            put("connected", false)
            put("error", "Прямой MCU CAN-HAL не обнаружен; используйте ELM327")
        }.toString()
    }

    @JavascriptInterface
    fun getModuleStates(): String {
        if (!isCallerTrusted()) return "{}"
        val obdStatus = obdManager.getStatusJson()
        val hasBtConnected = bluetoothController.getBluetoothDevicesArray().let { arr ->
            var any = false
            for (i in 0 until arr.length()) {
                if (arr.optJSONObject(i)?.optBoolean("connected", false) == true) {
                    any = true
                    break
                }
            }
            any
        }
        return JSONObject().apply {
            put("obd", obdStatus)
            put("tpms", bleTpmsManager?.getStatusJson() ?: JSONObject().put("available", false).put("connected", false))
            put("mcu", mcuMonitor?.getSnapshotJson() ?: JSONObject())
            put("can", JSONObject().put("available", false).put("connected", false))
            put("telemetry", JSONObject().put("available", true).put("connected", obdManager.isConnected()))
            put("gps", JSONObject().put("available", permissionManager.isGranted(PermissionManager.KEY_LOCATION)).put("connected", locationController.isConnected()))
            put("bluetooth", JSONObject().put("available", permissionManager.isGranted(PermissionManager.KEY_BLUETOOTH)).put("connected", hasBtConnected))
            put("phone", JSONObject().put("available", phoneController.isAvailable()).put("connected", phoneController.isInCall()))
            put(
                "media",
                JSONObject()
                    .put("available", permissionManager.isNotificationListenerEnabled() || mediaController.hasHeadUnitBtSupport())
                    .put("connected", mediaController.isConnected()),
            )
            put("fm", JSONObject().put("available", false).put("connected", false))
        }.toString()
    }

    // =========================================================================
    // Android Telephony, Dialer, Contacts & Call Log
    // =========================================================================

    @JavascriptInterface
    fun getPhoneState(): String {
        if (!isCallerTrusted()) return "{}"
        return phoneController.getPhoneStateJson().toString()
    }

    @JavascriptInterface
    fun dial(number: String?): String {
        if (!isCallerTrusted()) return untrustedResult("dial")
        return phoneController.dial(number).toString()
    }

    @JavascriptInterface
    fun answerCall(): String {
        if (!isCallerTrusted()) return untrustedResult("answerCall")
        return phoneController.answerCall().toString()
    }

    @JavascriptInterface
    fun endCall(): String {
        if (!isCallerTrusted()) return untrustedResult("endCall")
        return phoneController.endCall().toString()
    }

    @JavascriptInterface
    fun getContacts(): String {
        if (!isCallerTrusted()) return "[]"
        return phoneController.getContactsArray().toString()
    }

    @JavascriptInterface
    fun getCallLogs(): String {
        if (!isCallerTrusted()) return "[]"
        return phoneController.getCallLogsArray().toString()
    }

    @JavascriptInterface
    fun syncPhone(): String {
        if (!isCallerTrusted()) return untrustedResult("syncPhone")
        return phoneController.syncPhone().toString()
    }

    // =========================================================================
    // Android MediaSession Integration
    // =========================================================================

    @JavascriptInterface
    fun getExternalMediaState(): String {
        if (!isCallerTrusted()) return "{}"
        return mediaController.getExternalMediaStateJson().toString()
    }

    @JavascriptInterface
    fun getActiveMediaApp(): String {
        if (!isCallerTrusted()) return "{}"
        return mediaController.getActiveMediaAppJson().toString()
    }

    @JavascriptInterface
    fun mediaControl(action: String?): String {
        if (!isCallerTrusted()) return untrustedResult("mediaControl")
        return mediaController.mediaControl(action, null).toString()
    }

    @JavascriptInterface
    fun mediaControl(action: String?, positionSec: Double): String {
        if (!isCallerTrusted()) return untrustedResult("mediaControl")
        return mediaController.mediaControl(action, positionSec).toString()
    }

    @JavascriptInterface
    fun mediaSeek(positionSec: Double): String {
        if (!isCallerTrusted()) return untrustedResult("mediaSeek")
        return mediaController.mediaControl("seek", positionSec).toString()
    }

    @JavascriptInterface
    fun openMediaApp(packageName: String?): String {
        if (!isCallerTrusted()) return untrustedResult("openMediaApp")
        return mediaController.openMediaApp(packageName).toString()
    }

    @JavascriptInterface
    fun setMcuMediaPolicy(autoPauseOnSleep: Boolean, autoResumeOnWake: Boolean): String {
        if (!isCallerTrusted()) return untrustedResult("setMcuMediaPolicy")
        appContext.getSharedPreferences("moondrive_prefs", Context.MODE_PRIVATE)
            .edit()
            .putBoolean("auto_pause_on_sleep", autoPauseOnSleep)
            .putBoolean("auto_resume_on_wake", autoResumeOnWake)
            .apply()
        return BridgeResult.success(
            operation = "setMcuMediaPolicy",
            message = "Политика сна MCU для медиа сохранена",
            extra = mapOf(
                "autoPauseOnSleep" to autoPauseOnSleep,
                "autoResumeOnWake" to autoResumeOnWake,
            ),
        ).toString()
    }

    // =========================================================================
    // Android HOME Launcher & System Settings
    // =========================================================================

    @JavascriptInterface
    fun getLauncherStatus(): String {
        if (!isCallerTrusted()) return "{}"
        return capabilitiesProvider.getLauncherStatusJson().toString()
    }

    @JavascriptInterface
    fun requestDefaultLauncher(): String = requestDefaultLauncherAsync(null)

    @JavascriptInterface
    fun requestDefaultLauncherAsync(requestId: String?): String {
        if (!isCallerTrusted()) return untrustedResult("requestDefaultLauncher", requestId)
        val cleanReqId = requestId?.trim()?.takeIf { it.isNotEmpty() }
        val result = onRequestDefaultLauncher(cleanReqId)
        systemEventLog.recordFromResult("launcher", result)
        return result.toString()
    }

    @JavascriptInterface
    fun openLauncherChooser(): String = requestDefaultLauncher()

    @JavascriptInterface
    fun openSystemSettings(section: String?): Boolean {
        if (!isCallerTrusted()) return false
        val safeSection = when (section?.trim()) {
            "wifi",
            "internet",
            "hotspot",
            "bluetooth",
            "bt_enable",
            "display",
            "location",
            "battery",
            "battery_optimization",
            "install_packages",
            "unknown_sources",
            "main",
            -> section.trim()
            else -> "main"
        }
        return capabilitiesProvider.openSystemSettings(safeSection)
    }

    @JavascriptInterface
    fun openMediaListenerSettings(): Boolean {
        if (!isCallerTrusted()) return false
        return runIfTrustedOnMain {
            onOpenPermissionSettings(PermissionManager.KEY_NOTIFICATION_LISTENER, null)
        }
    }

    @JavascriptInterface
    fun getAppVersion(): String {
        if (!isCallerTrusted()) return ""
        return try {
            val pm = appContext.packageManager
            val info = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.getPackageInfo(appContext.packageName, PackageManager.PackageInfoFlags.of(0))
            } else {
                @Suppress("DEPRECATION")
                pm.getPackageInfo(appContext.packageName, 0)
            }
            info.versionName ?: ""
        } catch (_: Throwable) {
            ""
        }
    }

    fun invalidateAppIcon(packageName: String?) {
        val pkg = packageName?.trim().orEmpty()
        if (pkg.isNotEmpty()) {
            appIconCache.remove(pkg)
        }
    }

    fun clearAppIconCache(): Int = appIconCache.clear()

    fun trimAppIconCache(targetMaxEntries: Int = APP_ICON_CACHE_TRIM_SIZE): Int =
        appIconCache.trimToSize(targetMaxEntries)

    fun getAppIconCacheStatsJson(): JSONObject {
        val s = appIconCache.stats()
        return JSONObject().apply {
            put("size", s.size)
            put("maxEntries", s.maxEntries)
            put("hits", s.hits)
            put("misses", s.misses)
            put("evictions", s.evictions)
        }
    }

    private fun resolveAppIconDataUrl(pm: PackageManager, info: ResolveInfo, pkg: String): String? {
        appIconCache[pkg]?.let { return it }
        return try {
            val drawable = info.loadIcon(pm) ?: pm.getApplicationIcon(pkg)
            val size = 72
            var tempBitmap: Bitmap? = null
            val bitmap = if (drawable is BitmapDrawable && drawable.bitmap != null) {
                val src = drawable.bitmap
                if (src.width == size && src.height == size) {
                    src
                } else {
                    Bitmap.createScaledBitmap(src, size, size, true).also { scaled ->
                        if (scaled !== src) tempBitmap = scaled
                    }
                }
            } else {
                Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888).also { created ->
                    tempBitmap = created
                    val canvas = Canvas(created)
                    drawable.setBounds(0, 0, canvas.width, canvas.height)
                    drawable.draw(canvas)
                }
            }
            val out = ByteArrayOutputStream()
            bitmap.compress(Bitmap.CompressFormat.PNG, 90, out)
            tempBitmap?.recycle()
            val dataUrl = "data:image/png;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
            appIconCache[pkg] = dataUrl
            dataUrl
        } catch (_: Throwable) {
            null
        }
    }

    fun queryInstalledAppsArray(): JSONArray {
        val pm = appContext.packageManager
        val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        @Suppress("DEPRECATION")
        val resolveInfos = pm.queryIntentActivities(intent, PackageManager.MATCH_ALL)
        val array = JSONArray()
        val seen = HashSet<String>()
        for (info in resolveInfos) {
            val pkg = info.activityInfo?.packageName ?: continue
            if (pkg == appContext.packageName || !seen.add(pkg)) continue
            val label = info.loadLabel(pm)?.toString()?.take(64) ?: pkg
            val iconDataUrl = resolveAppIconDataUrl(pm, info, pkg)
            array.put(
                JSONObject().apply {
                    put("packageName", pkg)
                    put("label", label)
                    put("category", classifyPackage(pkg))
                    if (iconDataUrl != null) {
                        put("iconDataUrl", iconDataUrl)
                    }
                },
            )
        }
        return array
    }

    @JavascriptInterface
    fun getInstalledApps(): String {
        if (!isCallerTrusted()) return "[]"
        return queryInstalledAppsArray().toString()
    }

    @JavascriptInterface
    fun launchApp(packageName: String?): String {
        if (!isCallerTrusted()) return untrustedResult("launchApp")
        val pkg = packageName?.trim().orEmpty()
        if (!PACKAGE_NAME_REGEX.matches(pkg)) {
            return BridgeResult.rejected("launchApp", "Некорректный packageName", "INVALID_PACKAGE")
                .toString()
        }
        val launchIntent = appContext.packageManager.getLaunchIntentForPackage(pkg)
            ?: return BridgeResult.unavailable(
                "launchApp",
                "Приложение $pkg не установлено",
                "PACKAGE_NOT_FOUND",
            ).toString()
        launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        return try {
            appContext.startActivity(launchIntent)
            BridgeResult.success("launchApp", "Запущено приложение $pkg", extra = mapOf("packageName" to pkg))
                .toString()
        } catch (ex: Exception) {
            val err = BridgeResult.error(
                "launchApp",
                ex.message ?: "Не удалось запустить $pkg",
                "LAUNCH_ERROR",
            )
            systemEventLog.recordFromResult("launcher", err)
            err.toString()
        }
    }

    @JavascriptInterface
    fun openNavigation(target: String?, latStr: String?, lonStr: String?) {
        if (!isCallerTrusted()) return
        val lat = latStr?.toDoubleOrNull()
        val lon = lonStr?.toDoubleOrNull()
        val uri = if (lat != null && lon != null && lat in -90.0..90.0 && lon in -180.0..180.0) {
            Uri.parse("geo:$lat,$lon?q=$lat,$lon")
        } else {
            Uri.parse("geo:0,0")
        }
        val mapPkg = when (target?.trim()) {
            "yandex" -> "ru.yandex.yandexmaps"
            "yandexnavi" -> "ru.yandex.yandexnavi"
            "2gis" -> "ru.dublgis.dgismobile"
            "waze" -> "com.waze"
            "google" -> "com.google.android.apps.maps"
            else -> null
        }
        runIfTrustedOnMain {
            val intent = Intent(Intent.ACTION_VIEW, uri).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                if (mapPkg != null && appContext.packageManager.getLaunchIntentForPackage(mapPkg) != null) {
                    setPackage(mapPkg)
                }
            }
            try {
                appContext.startActivity(intent)
            } catch (ex: Exception) {
                systemEventLog.record(
                    level = SystemEventLog.LEVEL_WARN,
                    category = "launcher",
                    code = "NAVIGATION_UNAVAILABLE",
                    operation = "openNavigation",
                    status = BridgeResult.STATUS_UNAVAILABLE,
                    message = ex.message ?: "Навигационное приложение не найдено",
                )
            }
        }
    }

    @JavascriptInterface
    fun openNavigationQuery(target: String?, latStr: String?, lonStr: String?, query: String?) {
        if (!isCallerTrusted()) return
        val lat = latStr?.toDoubleOrNull()
        val lon = lonStr?.toDoubleOrNull()
        val cleanQuery = query?.trim().orEmpty()
        val hasCoords = lat != null && lon != null && lat in -90.0..90.0 && lon in -180.0..180.0
        val uri = when {
            hasCoords && cleanQuery.isNotEmpty() ->
                Uri.parse("geo:$lat,$lon?q=${Uri.encode(cleanQuery)}")
            hasCoords ->
                Uri.parse("geo:$lat,$lon?q=$lat,$lon")
            cleanQuery.isNotEmpty() ->
                Uri.parse("geo:0,0?q=${Uri.encode(cleanQuery)}")
            else ->
                Uri.parse("geo:0,0")
        }
        val mapPkg = when (target?.trim()) {
            "yandex" -> "ru.yandex.yandexmaps"
            "yandexnavi" -> "ru.yandex.yandexnavi"
            "2gis" -> "ru.dublgis.dgismobile"
            "waze" -> "com.waze"
            "google" -> "com.google.android.apps.maps"
            else -> null
        }
        runIfTrustedOnMain {
            val intent = Intent(Intent.ACTION_VIEW, uri).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                if (mapPkg != null && appContext.packageManager.getLaunchIntentForPackage(mapPkg) != null) {
                    setPackage(mapPkg)
                }
            }
            try {
                appContext.startActivity(intent)
            } catch (ex: Exception) {
                systemEventLog.record(
                    level = SystemEventLog.LEVEL_WARN,
                    category = "launcher",
                    code = "NAVIGATION_UNAVAILABLE",
                    operation = "openNavigationQuery",
                    status = BridgeResult.STATUS_UNAVAILABLE,
                    message = ex.message ?: "Навигационное приложение не найдено",
                )
            }
        }
    }

    // =========================================================================
    // Local On-Device SQLite Database (Telemetry Logs & Map Cache)
    // =========================================================================

    @JavascriptInterface
    fun dbAppendTelemetry(jsonPayload: String?): String {
        if (!isCallerTrusted()) return untrustedResult("dbAppendTelemetry")
        return localDb.appendTelemetry(jsonPayload ?: "").toString()
    }

    @JavascriptInterface
    fun dbQueryTelemetry(sinceMs: Double, untilMs: Double, limit: Int): String {
        if (!isCallerTrusted()) return untrustedResult("dbQueryTelemetry")
        val since = if (sinceMs.isFinite() && sinceMs > 0.0) sinceMs.toLong() else null
        val until = if (untilMs.isFinite() && untilMs > 0.0) untilMs.toLong() else null
        return localDb.queryTelemetry(since, until, limit).toString()
    }

    @JavascriptInterface
    fun dbClearTelemetry(): String {
        if (!isCallerTrusted()) return untrustedResult("dbClearTelemetry")
        return localDb.clearTelemetry().toString()
    }

    @JavascriptInterface
    fun dbPutMapCache(key: String?, kind: String?, payloadJson: String?, expiresAtMs: Double): String {
        if (!isCallerTrusted()) return untrustedResult("dbPutMapCache")
        val expires = if (expiresAtMs.isFinite() && expiresAtMs > 0.0) expiresAtMs.toLong() else null
        return localDb.putMapCache(key ?: "", kind ?: "", payloadJson ?: "", expires).toString()
    }

    @JavascriptInterface
    fun dbGetMapCache(key: String?): String {
        if (!isCallerTrusted()) return untrustedResult("dbGetMapCache")
        return localDb.getMapCache(key ?: "").toString()
    }

    @JavascriptInterface
    fun dbDeleteMapCache(key: String?): String {
        if (!isCallerTrusted()) return untrustedResult("dbDeleteMapCache")
        return localDb.deleteMapCache(key ?: "").toString()
    }

    @JavascriptInterface
    fun dbGetStats(): String {
        if (!isCallerTrusted()) return untrustedResult("dbGetStats")
        return localDb.getStats().toString()
    }

    @JavascriptInterface
    fun dbOptimize(force: Boolean): String {
        if (!isCallerTrusted()) return untrustedResult("dbOptimize")
        return localDb.optimize(force).toString()
    }

    private fun classifyPackage(pkg: String): String {
        val lower = pkg.lowercase()
        return when {
            lower.contains("map") || lower.contains("navi") || lower.contains("waze") || lower.contains("2gis") -> "navi"
            lower.contains("music") || lower.contains("spotify") || lower.contains("radio") || lower.contains("audio") -> "media"
            lower.contains("dialer") || lower.contains("phone") || lower.contains("telegram") || lower.contains("whatsapp") -> "comm"
            lower.contains("settings") -> "system"
            else -> "other"
        }
    }

    companion object {
        const val BRIDGE_NAME = "MoonDriveBridge"
        const val APP_ICON_CACHE_MAX_ENTRIES = AppIconLruCache.DEFAULT_MAX_ENTRIES
        const val APP_ICON_CACHE_TRIM_SIZE = AppIconLruCache.LOW_MEMORY_TRIM_ENTRIES
        private val PACKAGE_NAME_REGEX = Regex("^[a-zA-Z0-9_]+(\\.[a-zA-Z0-9_]+)+$")
        private val RUNTIME_PERMISSION_KEYS = setOf(
            PermissionManager.KEY_LOCATION,
            PermissionManager.KEY_BLUETOOTH,
            PermissionManager.KEY_PHONE,
            PermissionManager.KEY_NOTIFICATIONS,
        )
        private val ALLOWED_PERMISSION_KEYS = setOf(
            PermissionManager.KEY_LOCATION,
            PermissionManager.KEY_BLUETOOTH,
            PermissionManager.KEY_PHONE,
            PermissionManager.KEY_NOTIFICATIONS,
            PermissionManager.KEY_WRITE_SETTINGS,
            PermissionManager.KEY_NOTIFICATION_LISTENER,
            PermissionManager.KEY_BATTERY_OPTIMIZATION,
            PermissionManager.KEY_INSTALL_PACKAGES,
            PermissionManager.KEY_APP_SETTINGS,
            PermissionManager.KEY_LOCATION_SOURCE,
            PermissionManager.KEY_BLUETOOTH_SETTINGS,
        )
    }
}
