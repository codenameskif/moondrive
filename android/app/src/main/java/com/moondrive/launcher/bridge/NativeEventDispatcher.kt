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
    private val bufferLock = Any()
    private val pendingBuffer = ArrayDeque<Pair<String, String>>(MAX_BUFFERED_EVENTS)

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
        if (detached) return
        val serializedPayload = payload.toString()
        val quotedEvent = JSONObject.quote(eventName)
        mainHandler.post {
            if (detached) return@post
            val wv = webViewRef.get() ?: return@post
            if (!isTrustedUrl(wv.url)) {
                enqueueEarlyEvent(eventName, serializedPayload)
                return@post
            }
            sendScript(wv, quotedEvent, serializedPayload, eventName)
        }
    }

    fun dispatchOperationResult(result: JSONObject) {
        dispatch(EVENT_OPERATION, result)
    }

    fun detach() {
        detached = true
        webViewRef.clear()
        clearPending()
    }

    fun clearPending() {
        synchronized(bufferLock) {
            pendingBuffer.clear()
        }
    }

    fun flushPending() {
        mainHandler.post {
            if (detached) return@post
            val wv = webViewRef.get() ?: return@post
            if (!isTrustedUrl(wv.url)) return@post

            val toSend: List<Pair<String, String>>
            synchronized(bufferLock) {
                if (pendingBuffer.isEmpty()) return@post
                toSend = pendingBuffer.toList()
                pendingBuffer.clear()
            }
            for ((eventName, serializedPayload) in toSend) {
                sendScript(wv, JSONObject.quote(eventName), serializedPayload, eventName)
            }
        }
    }

    private fun enqueueEarlyEvent(eventName: String, serializedPayload: String) {
        synchronized(bufferLock) {
            if (pendingBuffer.size >= MAX_BUFFERED_EVENTS) {
                pendingBuffer.removeFirst()
            }
            pendingBuffer.addLast(eventName to serializedPayload)
        }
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
        private const val MAX_BUFFERED_EVENTS = 64
    }
}
