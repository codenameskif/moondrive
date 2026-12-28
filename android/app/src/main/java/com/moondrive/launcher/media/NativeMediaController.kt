package com.moondrive.launcher.media

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.drawable.BitmapDrawable
import android.graphics.drawable.Drawable
import android.media.AudioManager
import android.media.MediaMetadata
import android.media.session.MediaController
import android.media.session.MediaSession
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Base64
import android.view.KeyEvent
import com.moondrive.launcher.bridge.BridgeResult
import com.moondrive.launcher.bridge.NativeEventDispatcher
import com.moondrive.launcher.bridge.SystemEventLog
import com.moondrive.launcher.system.PermissionManager
import org.json.JSONArray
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
 * Полноценная интеграция с Android MediaSessionManager + AudioManager Media Key fallback:
 * - отслеживает активные плееры (Яндекс Музыка, Spotify, VK, YouTube Music, Poweramp, AIMP и др.);
 * - извлекает метаданные, позицию, статус play/pause, обложку и иконку приложения;
 * - управляет через TransportControls, а при отсутствии MediaSession — через системные Media KeyEvent.
 */
class NativeMediaController(
    context: Context,
    private val permissionManager: PermissionManager,
    private val eventDispatcher: NativeEventDispatcher,
    private val systemEventLog: SystemEventLog,
    private val headUnitBtBridge: HeadUnitBtMediaBridge? = null,
) {
    private val appContext = context.applicationContext
    private val mainHandler = Handler(Looper.getMainLooper())
    private val audioManager =
        appContext.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
    private val mediaSessionManager =
        appContext.getSystemService(Context.MEDIA_SESSION_SERVICE) as? MediaSessionManager
    private val listenerComponent =
        ComponentName(appContext, MoonDriveMediaListenerService::class.java)

    private val iconCache = ConcurrentHashMap<String, String>()
    private val lock = Any()
    private val observedControllers = mutableListOf<MediaController>()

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

        override fun onQueueChanged(queue: MutableList<MediaSession.QueueItem>?) {
            emitCurrentSnapshot()
        }

        override fun onQueueTitleChanged(title: CharSequence?) {
            emitCurrentSnapshot()
        }

        override fun onSessionDestroyed() {
            refreshSessions()
        }
    }

    private val secondaryCallback = object : MediaController.Callback() {
        override fun onPlaybackStateChanged(state: PlaybackState?) {
            refreshSessions()
        }

        override fun onMetadataChanged(metadata: MediaMetadata?) {
            refreshSessions()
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

    fun refreshFromHeadUnitBt() {
        mainHandler.post {
            if (activeController == null) {
                emitCurrentSnapshot()
            }
        }
    }

    fun hasHeadUnitBtSupport(): Boolean = headUnitBtBridge?.isAvailable() == true

    fun bindSessions(component: ComponentName = listenerComponent) {
        val msm = mediaSessionManager
        if (msm == null || !permissionManager.isNotificationListenerEnabled()) {
            unregisterActiveController()
            emitCurrentSnapshot()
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

    @Volatile
    private var sleepToken: MediaSession.Token? = null
    @Volatile private var sleepTrack: String? = null
    @Volatile private var sleepOemPackage: String? = null

    fun isConnected(): Boolean = lastSnapshot.optBoolean("active", false)

    private fun trackIdentity(controller: MediaController): String {
        val meta = controller.metadata
        return listOf(MediaMetadata.METADATA_KEY_MEDIA_ID, MediaMetadata.METADATA_KEY_TITLE,
            MediaMetadata.METADATA_KEY_ARTIST).joinToString("|") { meta?.getString(it).orEmpty() }
    }

    fun pauseIfPlaying(): Boolean {
        if (sleepToken != null || sleepOemPackage != null) return false
        val ctrl = activeController
        if (ctrl != null && isPlaybackPlaying(ctrl.playbackState)) {
            val result = controlSpecificController(ctrl, "pause", null)
            if (result.optString("status") == BridgeResult.STATUS_SUCCESS) {
                sleepToken = ctrl.sessionToken
                sleepTrack = trackIdentity(ctrl)
                return true
            }
            return false
        }
        val oem = headUnitBtBridge?.getActivePackageName()
        if (oem != null && headUnitBtBridge?.pauseIfPlaying() == true) {
            sleepOemPackage = oem
            return true
        }
        // A global pause may be useful but cannot safely be auto-resumed:
        // the active player may be different by the time ACC wakes.
        return audioManager?.isMusicActive == true && dispatchSystemMediaKey(KeyEvent.KEYCODE_MEDIA_PAUSE)
    }

    fun resumeIfPausedBySleep(): Boolean {
        val token = sleepToken
        val track = sleepTrack
        val oem = sleepOemPackage
        sleepToken = null
        sleepTrack = null
        sleepOemPackage = null
        val ctrl = activeController
        if (token != null && ctrl != null && ctrl.sessionToken == token && ctrl.playbackState?.state == PlaybackState.STATE_PAUSED &&
            trackIdentity(ctrl) == track) {
            return controlSpecificController(ctrl, "play", null).optString("status") == BridgeResult.STATUS_SUCCESS
        }
        if (token == null && oem != null && ctrl == null && headUnitBtBridge?.getActivePackageName() == oem) {
            return headUnitBtBridge?.resumeIfPausedBySleep() == true
        }
        return false
    }

    fun clearSleepResume() {
        sleepToken = null
        sleepTrack = null
        sleepOemPackage = null
        headUnitBtBridge?.clearSleepResume()
    }

    fun getExternalMediaStateJson(): JSONObject = JSONObject(lastSnapshot.toString())

    fun getActiveMediaAppJson(): JSONObject {
        val ctrl = activeController
        val pkg = ctrl?.packageName
        if (pkg != null) {
            val label = resolveAppLabel(pkg)
            val icon = resolveAppIconDataUrl(pkg)
            return JSONObject().apply {
                put("packageName", pkg)
                put("name", label)
                if (icon != null) put("iconDataUrl", icon)
            }
        }
        val bridge = headUnitBtBridge
        if (bridge != null && bridge.hasActiveTrack()) {
            val huPkg = bridge.getActivePackageName()
            return JSONObject().apply {
                if (huPkg != null) put("packageName", huPkg)
                put("name", bridge.getActiveAppName())
                if (huPkg != null) {
                    resolveAppIconDataUrl(huPkg)?.let { put("iconDataUrl", it) }
                }
            }
        }
        return JSONObject()
    }

    fun openMediaApp(requestedPackage: String?): JSONObject {
        val targetPkg = requestedPackage?.trim()?.takeIf { it.isNotEmpty() }
            ?: activeController?.packageName
            ?: headUnitBtBridge?.getActivePackageName()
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
        clearSleepResume()
        val cleanAction = action?.trim()?.lowercase().orEmpty()
        if (cleanAction !in setOf("play", "pause", "toggle", "next", "prev", "previous", "seek", "skiptoqueueitem")) {
            return BridgeResult.rejected(
                operation = "mediaControl",
                reason = "Неизвестная команда плеера: $cleanAction",
                code = "INVALID_MEDIA_ACTION",
            )
        }

        // Synchronously refresh active sessions if NotificationListener is enabled so we never act on a stale player
        var targetController: MediaController? = activeController
        if (permissionManager.isNotificationListenerEnabled() && mediaSessionManager != null) {
            try {
                val freshControllers = mediaSessionManager.getActiveSessions(listenerComponent)
                val best = pickBestController(freshControllers)
                if (best != null) {
                    targetController = best
                    if (best.sessionToken != activeController?.sessionToken) {
                        mainHandler.post { selectBestController(freshControllers) }
                    }
                }
            } catch (_: Exception) {
            }
        }

        if (targetController != null) {
            return controlSpecificController(targetController, cleanAction, positionSec)
        }

        if (cleanAction == "skiptoqueueitem") {
            return BridgeResult.unavailable(
                operation = "mediaControl:skipToQueueItem",
                reason = "Переход по очереди требует активной MediaSession",
                code = "NO_ACTIVE_MEDIA_SESSION",
            )
        }

        if (cleanAction != "seek" && headUnitBtBridge != null &&
            (headUnitBtBridge.hasActiveTrack() || headUnitBtBridge.isAvailable())
        ) {
            if (headUnitBtBridge.sendMediaCommand(cleanAction)) {
                mainHandler.postDelayed({ emitCurrentSnapshot() }, 150L)
                return BridgeResult.success(
                    operation = "mediaControl:$cleanAction",
                    message = "Команда $cleanAction передана в Bluetooth-модуль ГУ",
                    extra = mapOf(
                        "action" to cleanAction,
                        "fallback" to "head_unit_bt",
                        "packageName" to (headUnitBtBridge.getActivePackageName() ?: ""),
                    ),
                )
            }
        }

        // Fallback when NotificationListener is not enabled or no MediaSession is exposed:
        // Android AudioManager.dispatchMediaKeyEvent routes directly to active players (Yandex Music, Spotify, etc.).
        if (cleanAction == "seek") {
            return BridgeResult.unavailable(
                operation = "mediaControl:seek",
                reason = "Перемотка требует активной MediaSession (разрешение «Доступ к уведомлениям»)",
                code = "NO_ACTIVE_MEDIA_SESSION",
            )
        }

        val keyCode = when (cleanAction) {
            "play" -> KeyEvent.KEYCODE_MEDIA_PLAY
            "pause" -> KeyEvent.KEYCODE_MEDIA_PAUSE
            "toggle" -> KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE
            "next" -> KeyEvent.KEYCODE_MEDIA_NEXT
            "prev", "previous" -> KeyEvent.KEYCODE_MEDIA_PREVIOUS
            else -> KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE
        }

        return if (dispatchSystemMediaKey(keyCode)) {
            BridgeResult.success(
                operation = "mediaControl:$cleanAction",
                message = "Медиакоманда $cleanAction отправлена через системный AudioManager",
                extra = mapOf("action" to cleanAction, "fallback" to "media_key"),
            )
        } else {
            val res = BridgeResult.unavailable(
                operation = "mediaControl:$cleanAction",
                reason = "Не удалось отправить медиакоманду $cleanAction в активный плеер",
                code = "MEDIA_KEY_DISPATCH_FAILED",
            )
            systemEventLog.recordFromResult("media", res)
            res
        }
    }

    private fun controlSpecificController(
        controller: MediaController,
        cleanAction: String,
        positionSec: Double?,
    ): JSONObject {
        val controls = controller.transportControls
        val actions = controller.playbackState?.actions ?: 0L
        return try {
            when (cleanAction) {
                "play" -> {
                    if (actions != 0L && (actions and PlaybackState.ACTION_PLAY) == 0L &&
                        (actions and PlaybackState.ACTION_PLAY_PAUSE) != 0L
                    ) {
                        if (!dispatchControllerMediaKey(controller, KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE)) {
                            controls.play()
                        }
                    } else {
                        controls.play()
                    }
                }
                "pause" -> {
                    if (actions != 0L && (actions and PlaybackState.ACTION_PAUSE) == 0L &&
                        (actions and PlaybackState.ACTION_PLAY_PAUSE) != 0L
                    ) {
                        if (!dispatchControllerMediaKey(controller, KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE)) {
                            controls.pause()
                        }
                    } else {
                        controls.pause()
                    }
                }
                "toggle" -> {
                    val isPlaying = isPlaybackPlaying(controller.playbackState)
                    if (isPlaying) {
                        if (actions != 0L && (actions and PlaybackState.ACTION_PAUSE) == 0L &&
                            (actions and PlaybackState.ACTION_PLAY_PAUSE) != 0L
                        ) {
                            if (!dispatchControllerMediaKey(controller, KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE)) {
                                controls.pause()
                            }
                        } else {
                            controls.pause()
                        }
                    } else {
                        if (actions != 0L && (actions and PlaybackState.ACTION_PLAY) == 0L &&
                            (actions and PlaybackState.ACTION_PLAY_PAUSE) != 0L
                        ) {
                            if (!dispatchControllerMediaKey(controller, KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE)) {
                                controls.play()
                            }
                        } else {
                            controls.play()
                        }
                    }
                }
                "next" -> {
                    if (actions == 0L || (actions and PlaybackState.ACTION_SKIP_TO_NEXT) != 0L) {
                        controls.skipToNext()
                    } else if (!dispatchControllerMediaKey(controller, KeyEvent.KEYCODE_MEDIA_NEXT)) {
                        dispatchSystemMediaKey(KeyEvent.KEYCODE_MEDIA_NEXT)
                    }
                }
                "prev", "previous" -> {
                    if (actions == 0L || (actions and PlaybackState.ACTION_SKIP_TO_PREVIOUS) != 0L) {
                        controls.skipToPrevious()
                    } else if (!dispatchControllerMediaKey(controller, KeyEvent.KEYCODE_MEDIA_PREVIOUS)) {
                        dispatchSystemMediaKey(KeyEvent.KEYCODE_MEDIA_PREVIOUS)
                    }
                }
                "seek" -> {
                    val safeSec = positionSec?.takeIf { it.isFinite() } ?: 0.0
                    val posMs = (safeSec * 1000.0).toLong().coerceAtLeast(0L)
                    controls.seekTo(posMs)
                    mainHandler.postDelayed({ emitCurrentSnapshot() }, 450L)
                }
                "skiptoqueueitem" -> {
                    val queueId = positionSec?.takeIf { it.isFinite() }?.toLong()
                    if (queueId == null || queueId < 0L) {
                        return BridgeResult.rejected(
                            operation = "mediaControl:skipToQueueItem",
                            reason = "Некорректный идентификатор элемента очереди",
                            code = "INVALID_QUEUE_ID",
                        )
                    }
                    controls.skipToQueueItem(queueId)
                    mainHandler.postDelayed({ emitCurrentSnapshot() }, 300L)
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

    private fun dispatchControllerMediaKey(controller: MediaController, keyCode: Int): Boolean {
        return try {
            val eventTime = SystemClock.uptimeMillis()
            val down = controller.dispatchMediaButtonEvent(
                KeyEvent(eventTime, eventTime, KeyEvent.ACTION_DOWN, keyCode, 0),
            )
            val up = controller.dispatchMediaButtonEvent(
                KeyEvent(eventTime, eventTime, KeyEvent.ACTION_UP, keyCode, 0),
            )
            down || up
        } catch (_: Exception) {
            false
        }
    }

    private fun dispatchSystemMediaKey(keyCode: Int): Boolean {
        val am = audioManager ?: return false
        return try {
            val eventTime = SystemClock.uptimeMillis()
            am.dispatchMediaKeyEvent(KeyEvent(eventTime, eventTime, KeyEvent.ACTION_DOWN, keyCode, 0))
            am.dispatchMediaKeyEvent(KeyEvent(eventTime, eventTime, KeyEvent.ACTION_UP, keyCode, 0))
            true
        } catch (_: Exception) {
            false
        }
    }

    private fun pickBestController(controllers: List<MediaController>?): MediaController? {
        val candidates = controllers
            ?.filter { it.packageName != appContext.packageName }
            .orEmpty()

        return candidates.firstOrNull { isPlaybackPlaying(it.playbackState) && it.metadata != null }
            ?: candidates.firstOrNull { isPlaybackPlaying(it.playbackState) }
            ?: candidates.firstOrNull {
                it.playbackState?.state == PlaybackState.STATE_PAUSED && it.metadata != null
            }
            ?: candidates.firstOrNull { it.metadata != null }
            ?: candidates.firstOrNull()
    }

    private fun selectBestController(controllers: List<MediaController>?) {
        val candidates = controllers
            ?.filter { it.packageName != appContext.packageName }
            .orEmpty()
        val chosen = pickBestController(candidates)

        synchronized(lock) {
            unregisterAllObservedLocked()
            activeController = chosen
            for (ctrl in candidates) {
                try {
                    if (chosen != null && ctrl.sessionToken == chosen.sessionToken) {
                        ctrl.registerCallback(controllerCallback, mainHandler)
                    } else {
                        ctrl.registerCallback(secondaryCallback, mainHandler)
                    }
                    observedControllers.add(ctrl)
                } catch (_: Exception) {
                }
            }
        }
        emitCurrentSnapshot()
    }

    private fun unregisterActiveController() {
        synchronized(lock) {
            unregisterAllObservedLocked()
        }
    }

    private fun unregisterAllObservedLocked() {
        for (ctrl in observedControllers) {
            try {
                ctrl.unregisterCallback(controllerCallback)
            } catch (_: Exception) {
            }
            try {
                ctrl.unregisterCallback(secondaryCallback)
            } catch (_: Exception) {
            }
        }
        observedControllers.clear()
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
        val bridge = headUnitBtBridge
        val snapshot = when {
            controller != null -> buildSnapshotJson(controller)
            bridge != null && bridge.hasActiveTrack() -> {
                val json = bridge.buildSnapshotJson()
                val pkg = json.optString("packageName", "")
                if (pkg.isNotEmpty() && !json.has("iconDataUrl")) {
                    resolveAppIconDataUrl(pkg)?.let { json.put("iconDataUrl", it) }
                }
                json
            }
            else -> inactiveJson()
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
        val activeQueueItemId: Long = playbackState?.activeQueueItemId ?: -1L
        val queueTitle = controller.queueTitle?.toString()?.trim().orEmpty()
        val queueArray = serializeQueue(controller.queue, activeQueueItemId)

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
            if (queueTitle.isNotEmpty()) put("queueTitle", queueTitle)
            if (activeQueueItemId >= 0L) put("activeQueueItemId", activeQueueItemId)
            if (queueArray.length() > 0) put("queue", queueArray)
            put("updatedAt", System.currentTimeMillis())
        }
    }

    private fun serializeQueue(
        rawQueue: List<MediaSession.QueueItem>?,
        activeQueueItemId: Long,
    ): JSONArray {
        val result = JSONArray()
        if (rawQueue.isNullOrEmpty()) return result
        val maxItems = 40
        val startIndex = if (rawQueue.size <= maxItems) {
            0
        } else {
            val activeIdx = if (activeQueueItemId >= 0L) {
                rawQueue.indexOfFirst { it.queueId == activeQueueItemId }
            } else {
                -1
            }
            if (activeIdx >= 0) {
                (activeIdx - maxItems / 2).coerceIn(0, rawQueue.size - maxItems)
            } else {
                0
            }
        }
        val endIndex = (startIndex + maxItems).coerceAtMost(rawQueue.size)
        for (i in startIndex until endIndex) {
            val item = rawQueue[i]
            val desc = item.description
            val itemTitle = desc.title?.toString()?.trim().orEmpty()
            val itemArtist = desc.subtitle?.toString()?.trim().orEmpty()
            val itemAlbum = desc.description?.toString()?.trim().orEmpty()
            if (itemTitle.isEmpty() && itemArtist.isEmpty()) continue
            val itemDurationMs = try {
                desc.extras?.getLong(MediaMetadata.METADATA_KEY_DURATION, 0L) ?: 0L
            } catch (_: Exception) {
                0L
            }
            val itemDurationSec = if (itemDurationMs > 0L) (itemDurationMs / 1000L).toInt() else 0
            result.put(
                JSONObject().apply {
                    put("queueId", item.queueId)
                    put("title", itemTitle.ifEmpty { itemArtist })
                    if (itemArtist.isNotEmpty()) put("artist", itemArtist)
                    if (itemAlbum.isNotEmpty()) put("album", itemAlbum)
                    if (itemDurationSec > 0) put("durationSec", itemDurationSec)
                },
            )
        }
        return result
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
