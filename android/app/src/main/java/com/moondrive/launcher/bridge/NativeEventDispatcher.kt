package com.moondrive.launcher.bridge

import android.os.Handler
import android.os.Looper
import android.webkit.WebView
import org.json.JSONObject
import java.lang.ref.WeakReference

/**
 * Потокобезопасный диспетчер событий и ошибок из Kotlin в React WebView.
 * Буферизует ранние события до завершения загрузки доверенного origin и
 * фиксирует ошибки доставки в SystemEventLog.
 */
class NativeEventDispatcher(
    webView: WebView,
    private val trustedOriginPrefix: String,
) {
    private val webViewRef = WeakReference(webView)
    private val mainHandler = Handler(Looper.getMainLooper())
    private val bufferLock = Any()
    private val pendingBuffer = ArrayDeque<Pair<String, String>>(MAX_BUFFERED_EVENTS)

    @Volatile
    private var eventLog: SystemEventLog? = null

    fun attachEventLog(log: SystemEventLog) {
        eventLog = log
    }

    fun dispatch(eventName: String, payload: JSONObject) {
        val serializedPayload = payload.toString()
        val quotedEvent = JSONObject.quote(eventName)
        mainHandler.post {
            val wv = webViewRef.get() ?: return@post
            val currentUrl = wv.url
            if (currentUrl == null || !currentUrl.startsWith(trustedOriginPrefix)) {
                enqueueEarlyEvent(eventName, serializedPayload)
                return@post
            }
            sendScript(wv, quotedEvent, serializedPayload, eventName)
        }
    }

    fun flushPending() {
        mainHandler.post {
            val wv = webViewRef.get() ?: return@post
            val currentUrl = wv.url ?: return@post
            if (!currentUrl.startsWith(trustedOriginPrefix)) return@post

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
        private const val MAX_BUFFERED_EVENTS = 40
    }
}
