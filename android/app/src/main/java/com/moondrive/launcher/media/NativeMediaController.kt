package com.moondrive.launcher.media

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.drawable.BitmapDrawable
import android.graphics.drawable.Drawable
import android.media.MediaMetadata
import android.media.session.MediaController
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Base64
import com.moondrive.launcher.bridge.BridgeResult
import com.moondrive.launcher.bridge.NativeEventDispatcher
import com.moondrive.launcher.bridge.SystemEventLog
import com.moondrive.launcher.system.PermissionManager
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.lang.ref.WeakReference
import java.util.concurrent.ConcurrentHashMap

internal object NativeMediaControllerRegistry {
    @Volatile
    private var controllerRef: WeakReference<NativeMediaController>? = null

    fun attach(controller: NativeMediaController) {
        controllerRef = WeakReference(controller)
    }

    fun detach(controller: NativeMediaController) {
        if (controllerRef?.get() === controller) {
            controllerRef = null
        }
    }

    fun onListenerConnected(context: Context, componentName: ComponentName) {
        controllerRef?.get()?.bindSessions(componentName)
    }

    fun onListenerDisconnected() {
        controllerRef?.get()?.handleListenerDisconnected()
    }

    fun refreshIfBound() {
        controllerRef?.get()?.refreshSessions()
    }
}

/**
 * Полноценная интеграция с Android MediaSessionManager:
 * - отслеживает активные плееры (Яндекс Музыка, Spotify, VK, YouTube Music, Poweramp, AIMP и др.);
 * - извлекает метаданные, позицию, статус play/pause, обложку и иконку приложения;
 * - транслирует события moondrive:media в React и управляет TransportControls.
 */
class NativeMediaController(
    context: Context,
    private val permissionManager: PermissionManager,
    private val eventDispatcher: NativeEventDispatcher,
    private val systemEventLog: SystemEventLog,
) {
    private val appContext = context.applicationContext
    private val mainHandler = Handler(Looper.getMainLooper())
    private val mediaSessionManager =
        appContext.getSystemService(Context.MEDIA_SESSION_SERVICE) as? MediaSessionManager
    private val listenerComponent =
        ComponentName(appContext, MoonDriveMediaListenerService::class.java)

    private val iconCache = ConcurrentHashMap<String, String>()
    private val lock = Any()

    @Volatile
    private var sessionsListenerRegistered = false

    @Volatile
    private var activeController: MediaController? = null

    @Volatile
    private var lastSnapshot: JSONObject = inactiveJson()

    private val controllerCallback = object : MediaController.Callback() {
        override fun onPlaybackStateChanged(state: PlaybackState?) {
            emitCurrentSnapshot()
        }

        override fun onMetadataChanged(metadata: MediaMetadata?) {
            emitCurrentSnapshot()
        }

        override fun onSessionDestroyed() {
            refreshSessions()
        }
    }

    private val activeSessionsListener = MediaSessionManager.OnActiveSessionsChangedListener { controllers ->
        selectBestController(controllers)
    }

    fun start() {
        NativeMediaControllerRegistry.attach(this)
        bindSessions(listenerComponent)
    }

    fun refreshOnResume() {
        bindSessions(listenerComponent)
    }

    fun release() {
        NativeMediaControllerRegistry.detach(this)
        unregisterActiveController()
        if (sessionsListenerRegistered && mediaSessionManager != null) {
            try {
                mediaSessionManager.removeOnActiveSessionsChangedListener(activeSessionsListener)
            } catch (_: Exception) {
            }
            sessionsListenerRegistered = false
        }
    }

    fun bindSessions(component: ComponentName = listenerComponent) {
        val msm = mediaSessionManager ?: return
        if (!permissionManager.isNotificationListenerEnabled()) {
            unregisterActiveController()
            if (lastSnapshot.optBoolean("active", false)) {
                lastSnapshot = inactiveJson()
                eventDispatcher.dispatch("moondrive:media", lastSnapshot)
            }
            return
        }

        mainHandler.post {
            try {
                if (!sessionsListenerRegistered) {
                    msm.addOnActiveSessionsChangedListener(activeSessionsListener, component, mainHandler)
                    sessionsListenerRegistered = true
                }
                val controllers = msm.getActiveSessions(component)
                selectBestController(controllers)
            } catch (ex: SecurityException) {
                systemEventLog.record(
                    level = SystemEventLog.LEVEL_WARN,
                    category = "media",
                    code = "MEDIA_SESSION_PERMISSION_DENIED",
                    operation = "MediaSessionManager.getActiveSessions",
                    status = BridgeResult.STATUS_REJECTED,
                    message = ex.message ?: "Нет доступа NotificationListener для чтения MediaSession",
                )
            } catch (ex: Exception) {
                systemEventLog.record(
                    level = SystemEventLog.LEVEL_ERROR,
                    category = "media",
                    code = "MEDIA_SESSION_BIND_ERROR",
                    operation = "MediaSessionManager.bind",
                    status = BridgeResult.STATUS_ERROR,
                    message = ex.message ?: "Ошибка подключения к MediaSessionManager",
                )
            }
        }
    }

    fun refreshSessions() {
        val msm = mediaSessionManager ?: return
        if (!permissionManager.isNotificationListenerEnabled()) return
        mainHandler.post {
            try {
                val controllers = msm.getActiveSessions(listenerComponent)
                selectBestController(controllers)
            } catch (_: Exception) {
            }
        }
    }

    fun handleListenerDisconnected() {
        unregisterActiveController()
        lastSnapshot = inactiveJson()
        eventDispatcher.dispatch("moondrive:media", lastSnapshot)
    }

    fun isConnected(): Boolean = lastSnapshot.optBoolean("active", false)

    fun getExternalMediaStateJson(): JSONObject = JSONObject(lastSnapshot.toString())

    fun getActiveMediaAppJson(): JSONObject {
        val ctrl = activeController
        val pkg = ctrl?.packageName ?: return JSONObject()
        val label = resolveAppLabel(pkg)
        val icon = resolveAppIconDataUrl(pkg)
        return JSONObject().apply {
            put("packageName", pkg)
            put("name", label)
            if (icon != null) put("iconDataUrl", icon)
        }
    }

    fun openMediaApp(requestedPackage: String?): JSONObject {
        val targetPkg = requestedPackage?.trim()?.takeIf { it.isNotEmpty() }
            ?: activeController?.packageName
            ?: return BridgeResult.unavailable(
                operation = "openMediaApp",
                reason = "Активный аудиоплеер не найден",
                code = "NO_MEDIA_APP",
            )
        val launchIntent = appContext.packageManager.getLaunchIntentForPackage(targetPkg)
            ?: return BridgeResult.unavailable(
                operation = "openMediaApp",
                reason = "Приложение $targetPkg не установлено",
                code = "MEDIA_APP_NOT_INSTALLED",
            )
        launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        return try {
            appContext.startActivity(launchIntent)
            BridgeResult.success(
                operation = "openMediaApp",
                message = "Открыто приложение $targetPkg",
                extra = mapOf("packageName" to targetPkg),
            )
        } catch (ex: Exception) {
            val err = BridgeResult.error(
                operation = "openMediaApp",
                reason = ex.message ?: "Не удалось открыть $targetPkg",
                code = "MEDIA_APP_LAUNCH_ERROR",
            )
            systemEventLog.recordFromResult("media", err)
            err
        }
    }

    fun mediaControl(action: String?, positionSec: Double? = null): JSONObject {
        val cleanAction = action?.trim()?.lowercase().orEmpty()
        if (!permissionManager.isNotificationListenerEnabled()) {
            val res = BridgeResult.unavailable(
                operation = "mediaControl:$cleanAction",
                reason = "Выдайте разрешение «Доступ к уведомлениям» для управления внешними плеерами",
                code = "NOTIFICATION_LISTENER_REQUIRED",
            )
            systemEventLog.recordFromResult("media", res)
            return res
        }

        val controller = activeController
        if (controller == null) {
            val res = BridgeResult.unavailable(
                operation = "mediaControl:$cleanAction",
                reason = "Нет активной MediaSession для управления воспроизведением",
                code = "NO_ACTIVE_MEDIA_SESSION",
            )
            systemEventLog.recordFromResult("media", res)
            return res
        }

        val controls = controller.transportControls
        return try {
            when (cleanAction) {
                "play" -> controls.play()
                "pause" -> controls.pause()
                "toggle" -> {
                    val isPlaying = isPlaybackPlaying(controller.playbackState)
                    if (isPlaying) controls.pause() else controls.play()
                }
                "next" -> controls.skipToNext()
                "prev", "previous" -> controls.skipToPrevious()
                "seek" -> {
                    val posMs = ((positionSec ?: 0.0) * 1000.0).toLong().coerceAtLeast(0L)
                    controls.seekTo(posMs)
                }
                else -> {
                    return BridgeResult.rejected(
                        operation = "mediaControl",
                        reason = "Неизвестная команда плеера: $cleanAction",
                        code = "INVALID_MEDIA_ACTION",
                    )
                }
            }
            mainHandler.postDelayed({ emitCurrentSnapshot() }, 120L)
            BridgeResult.success(
                operation = "mediaControl:$cleanAction",
                message = "Команда $cleanAction передана в ${controller.packageName}",
                extra = mapOf("packageName" to controller.packageName, "action" to cleanAction),
            )
        } catch (ex: Exception) {
            val err = BridgeResult.error(
                operation = "mediaControl:$cleanAction",
                reason = ex.message ?: "Ошибка управления MediaController",
                code = "MEDIA_CONTROL_ERROR",
            )
            systemEventLog.recordFromResult("media", err)
            err
        }
    }

    private fun selectBestController(controllers: List<MediaController>?) {
        val candidates = controllers
            ?.filter { it.packageName != appContext.packageName }
            .orEmpty()

        val chosen = candidates.firstOrNull { isPlaybackPlaying(it.playbackState) }
            ?: candidates.firstOrNull { it.metadata != null }
            ?: candidates.firstOrNull()

        synchronized(lock) {
            val currentToken = activeController?.sessionToken
            val chosenToken = chosen?.sessionToken
            if (currentToken != chosenToken) {
                unregisterActiveControllerLocked()
                activeController = chosen
                chosen?.registerCallback(controllerCallback, mainHandler)
            }
        }
        emitCurrentSnapshot()
    }

    private fun unregisterActiveController() {
        synchronized(lock) {
            unregisterActiveControllerLocked()
        }
    }

    private fun unregisterActiveControllerLocked() {
        activeController?.let { ctrl ->
            try {
                ctrl.unregisterCallback(controllerCallback)
            } catch (_: Exception) {
            }
        }
        activeController = null
    }

    private fun emitCurrentSnapshot() {
        val controller = activeController
        val snapshot = if (controller == null) {
            inactiveJson()
        } else {
            buildSnapshotJson(controller)
        }
        lastSnapshot = snapshot
        eventDispatcher.dispatch("moondrive:media", snapshot)
    }

    private fun buildSnapshotJson(controller: MediaController): JSONObject {
        val pkg = controller.packageName
        val appName = resolveAppLabel(pkg)
        val iconDataUrl = resolveAppIconDataUrl(pkg)
        val metadata = controller.metadata
        val playbackState = controller.playbackState

        val title = metadata?.getString(MediaMetadata.METADATA_KEY_DISPLAY_TITLE)
            ?: metadata?.getString(MediaMetadata.METADATA_KEY_TITLE)
            ?: appName
        val artist = metadata?.getString(MediaMetadata.METADATA_KEY_ARTIST)
            ?: metadata?.getString(MediaMetadata.METADATA_KEY_ALBUM_ARTIST)
            ?: appName
        val album = metadata?.getString(MediaMetadata.METADATA_KEY_ALBUM).orEmpty()

        val durationMs = metadata?.getLong(MediaMetadata.METADATA_KEY_DURATION) ?: 0L
        val durationSec = if (durationMs > 0L) (durationMs / 1000L).toInt() else 0

        val isPlaying = isPlaybackPlaying(playbackState)
        val positionSec = computeCurrentPositionSec(playbackState, durationSec)
        val actions = playbackState?.actions ?: 0L
        val canSeek = (actions and PlaybackState.ACTION_SEEK_TO) != 0L
        val artworkDataUrl = encodeMetadataArtwork(metadata)

        return JSONObject().apply {
            put("active", true)
            put("packageName", pkg)
            put("appName", appName)
            if (iconDataUrl != null) put("iconDataUrl", iconDataUrl)
            put("title", title)
            put("artist", artist)
            put("album", album)
            if (artworkDataUrl != null) put("artworkDataUrl", artworkDataUrl)
            put("isPlaying", isPlaying)
            put("durationSec", durationSec)
            put("positionSec", positionSec)
            put("canSeek", canSeek)
            put("updatedAt", System.currentTimeMillis())
        }
    }

    private fun computeCurrentPositionSec(state: PlaybackState?, durationSec: Int): Int {
        if (state == null || state.position < 0L) return 0
        var posMs = state.position
        if (isPlaybackPlaying(state) && state.lastPositionUpdateTime > 0L) {
            val delta = SystemClock.elapsedRealtime() - state.lastPositionUpdateTime
            if (delta > 0L) {
                posMs += (delta * state.playbackSpeed).toLong()
            }
        }
        val sec = (posMs / 1000L).toInt().coerceAtLeast(0)
        return if (durationSec > 0) sec.coerceAtMost(durationSec) else sec
    }

    private fun isPlaybackPlaying(state: PlaybackState?): Boolean {
        val s = state?.state ?: return false
        return s == PlaybackState.STATE_PLAYING || s == PlaybackState.STATE_BUFFERING
    }

    private fun resolveAppLabel(pkg: String): String {
        return try {
            val pm = appContext.packageManager
            val appInfo = pm.getApplicationInfo(pkg, 0)
            pm.getApplicationLabel(appInfo)?.toString()?.take(48) ?: pkg
        } catch (_: PackageManager.NameNotFoundException) {
            pkg
        } catch (_: Exception) {
            pkg
        }
    }

    private fun resolveAppIconDataUrl(pkg: String): String? {
        iconCache[pkg]?.let { return it }
        val encoded = try {
            val drawable = appContext.packageManager.getApplicationIcon(pkg)
            drawableToDataUrl(drawable, 64)
        } catch (_: Exception) {
            null
        }
        if (encoded != null && iconCache.size < 40) {
            iconCache[pkg] = encoded
        }
        return encoded
    }

    private fun encodeMetadataArtwork(metadata: MediaMetadata?): String? {
        if (metadata == null) return null
        val bmp = metadata.getBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART)
            ?: metadata.getBitmap(MediaMetadata.METADATA_KEY_ART)
            ?: metadata.getBitmap(MediaMetadata.METADATA_KEY_DISPLAY_ICON)
            ?: return null
        return bitmapToDataUrl(bmp, 220, jpegQuality = 82)
    }

    private fun drawableToDataUrl(drawable: Drawable, maxSizePx: Int): String? {
        val bitmap = if (drawable is BitmapDrawable && drawable.bitmap != null) {
            drawable.bitmap
        } else {
            val width = drawable.intrinsicWidth.takeIf { it > 0 } ?: maxSizePx
            val height = drawable.intrinsicHeight.takeIf { it > 0 } ?: maxSizePx
            val bmp = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
            val canvas = Canvas(bmp)
            drawable.setBounds(0, 0, width, height)
            drawable.draw(canvas)
            bmp
        }
        return bitmapToDataUrl(bitmap, maxSizePx, jpegQuality = 0)
    }

    private fun bitmapToDataUrl(source: Bitmap, maxEdgePx: Int, jpegQuality: Int): String? {
        return try {
            val maxEdge = maxOf(source.width, source.height).coerceAtLeast(1)
            val scaled = if (maxEdge > maxEdgePx) {
                val scale = maxEdgePx.toFloat() / maxEdge.toFloat()
                val w = (source.width * scale).toInt().coerceAtLeast(1)
                val h = (source.height * scale).toInt().coerceAtLeast(1)
                Bitmap.createScaledBitmap(source, w, h, true)
            } else {
                source
            }
            val out = ByteArrayOutputStream()
            val mime = if (jpegQuality > 0) {
                scaled.compress(Bitmap.CompressFormat.JPEG, jpegQuality, out)
                "image/jpeg"
            } else {
                scaled.compress(Bitmap.CompressFormat.PNG, 100, out)
                "image/png"
            }
            if (scaled !== source && !scaled.isRecycled) {
                scaled.recycle()
            }
            val b64 = Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
            "data:$mime;base64,$b64"
        } catch (_: Throwable) {
            null
        }
    }

    private fun inactiveJson(): JSONObject = JSONObject().apply {
        put("active", false)
        put("updatedAt", System.currentTimeMillis())
    }
}
