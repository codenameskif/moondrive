package com.moondrive.launcher.bridge

import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.webkit.WebView
import org.json.JSONObject
import java.lang.ref.WeakReference

/**
 * Потокобезопасный диспетчер событий, ошибок и асинхронных результатов операций
 * из Kotlin в React WebView. Отправляет данные только в доверенный origin WebViewAssetLoader.
 */
class NativeEventDispatcher(
    webView: WebView,
    private val trustedHost: String,
    private val trustedPathPrefix: String,
) {
    private val webViewRef = WeakReference(webView)
    private val mainHandler = Handler(Looper.getMainLooper())
    @Volatile private var detached = false
    private val queue = BridgeEventQueue()
    private val scheduleLock = Any()
    @Volatile private var pageReady = false
    private var drainScheduled = false
    private val drainTask = Runnable { drainOnMain() }

    @Volatile
    private var eventLog: SystemEventLog? = null

    fun attachEventLog(log: SystemEventLog) {
        eventLog = log
    }

    fun isTrustedUrl(rawUrl: String?): Boolean {
        if (rawUrl.isNullOrBlank()) return false
        return try {
            val uri = Uri.parse(rawUrl)
            isTrustedUri(uri)
        } catch (_: Exception) {
            false
        }
    }

    fun isTrustedUri(uri: Uri?): Boolean {
        if (uri == null) return false
        val scheme = uri.scheme?.lowercase() ?: return false
        val host = uri.host?.lowercase() ?: return false
        val path = uri.path ?: return false
        if (scheme != "https") return false
        if (host != trustedHost) return false
        if (!uri.userInfo.isNullOrEmpty()) return false
        if (uri.port != -1 && uri.port != 443) return false
        if (path.contains("..")) return false
        return path.startsWith(trustedPathPrefix)
    }

    fun dispatch(eventName: String, payload: JSONObject) {
        synchronized(scheduleLock) {
            if (detached) return
            queue.offer(eventName, payload.toString())
            scheduleDrainLocked()
        }
    }

    fun dispatchOperationResult(result: JSONObject) = dispatch(EVENT_OPERATION, result)

    /** Reset page generation before navigation. No queued commands from the previous document. */
    fun markPageLoading() {
        synchronized(scheduleLock) {
            pageReady = false
            queue.clear()
            mainHandler.removeCallbacks(drainTask)
            drainScheduled = false
        }
    }

    fun detach() {
        synchronized(scheduleLock) {
            detached = true
            pageReady = false
            mainHandler.removeCallbacks(drainTask)
            drainScheduled = false
            webViewRef.clear()
            queue.clear()
        }
    }

    fun clearPending() = queue.clear()

    fun getQueueStats(): JSONObject = queue.stats().let { stats ->
        JSONObject().put("pending", stats.size).put("peak", stats.peak)
            .put("coalesced", stats.coalesced).put("dropped", stats.dropped)
    }

    /** Called only by the trusted React UI-ready acknowledgement, not onPageFinished. */
    fun flushPending() {
        synchronized(scheduleLock) {
            if (detached) return
            pageReady = true
            scheduleDrainLocked()
        }
    }

    private fun scheduleDrainLocked() {
        if (detached || !pageReady || drainScheduled || !queue.hasEvents()) return
        drainScheduled = true
        if (!mainHandler.post(drainTask)) drainScheduled = false
    }

    private fun drainOnMain() {
        val wv = webViewRef.get()
        synchronized(scheduleLock) { drainScheduled = false }
        if (detached || !pageReady || wv == null || !isTrustedUrl(wv.url)) return
        for (event in queue.drain(16)) {
            if (detached || !pageReady || !isTrustedUrl(wv.url)) break
            sendScript(wv, JSONObject.quote(event.name), event.payload, event.name)
        }
        synchronized(scheduleLock) { scheduleDrainLocked() }
    }

    private fun sendScript(
        webView: WebView,
        quotedEvent: String,
        serializedPayload: String,
        rawEventName: String,
    ) {
        try {
            val script =
                "window.dispatchEvent(new CustomEvent($quotedEvent, { detail: $serializedPayload }));"
            webView.evaluateJavascript(script, null)
        } catch (ex: Throwable) {
            if (rawEventName != EVENT_SYSTEM) {
                eventLog?.recordInternalOnly(
                    level = SystemEventLog.LEVEL_ERROR,
                    category = "bridge",
                    code = "JS_EVAL_ERROR",
                    operation = "dispatch:$rawEventName",
                    status = BridgeResult.STATUS_ERROR,
                    message = ex.message ?: "Ошибка отправки события $rawEventName в WebView",
                )
            }
        }
    }

    companion object {
        const val EVENT_SYSTEM = "moondrive:system"
        const val EVENT_OPERATION = "moondrive:operation"
    }
}
