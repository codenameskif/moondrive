package com.moondrive.launcher.bridge

import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.atomic.AtomicLong

/**
 * Потокобезопасный журнал системных событий и ошибок Kotlin Core.
 * Хранит до 150 последних записей и автоматически транслирует новые события в React.
 */
class SystemEventLog(
    private val dispatcher: NativeEventDispatcher,
) {
    private val entries = ArrayDeque<JSONObject>(MAX_ENTRIES)
    private val lock = Any()
    private val seq = AtomicLong(1L)

    fun record(
        level: String,
        category: String,
        code: String,
        operation: String,
        status: String,
        message: String,
        details: JSONObject? = null,
    ): JSONObject {
        val entry = createEntry(level, category, code, operation, status, message, details)
        synchronized(lock) {
            if (entries.size >= MAX_ENTRIES) {
                entries.removeFirst()
            }
            entries.addLast(entry)
        }
        dispatcher.dispatch(NativeEventDispatcher.EVENT_SYSTEM, entry)
        return entry
    }

    fun recordFromResult(
        category: String,
        result: JSONObject,
        defaultLevel: String = LEVEL_INFO,
    ) {
        val status = result.optString("status", BridgeResult.STATUS_ERROR)
        val level = when (status) {
            BridgeResult.STATUS_ERROR -> LEVEL_ERROR
            BridgeResult.STATUS_REJECTED, BridgeResult.STATUS_UNAVAILABLE -> LEVEL_WARN
            else -> defaultLevel
        }
        val operation = result.optString("operation", "operation")
        val code = result.optString("code", status.uppercase())
        val message = result.optString("message")
            .ifBlank { result.optString("reason") }
            .ifBlank { "$operation: $status" }
        record(level, category, code, operation, status, message, result.optJSONObject("data"))
    }

    fun recordInternalOnly(
        level: String,
        category: String,
        code: String,
        operation: String,
        status: String,
        message: String,
    ) {
        val entry = createEntry(level, category, code, operation, status, message, null)
        synchronized(lock) {
            if (entries.size >= MAX_ENTRIES) {
                entries.removeFirst()
            }
            entries.addLast(entry)
        }
    }

    fun getAllJsonArray(): JSONArray {
        val arr = JSONArray()
        synchronized(lock) {
            val list = entries.toList().asReversed()
            for (item in list) {
                arr.put(item)
            }
        }
        return arr
    }

    fun clear() {
        synchronized(lock) {
            entries.clear()
        }
    }

    private fun createEntry(
        level: String,
        category: String,
        code: String,
        operation: String,
        status: String,
        message: String,
        details: JSONObject?,
    ): JSONObject {
        return JSONObject().apply {
            put("id", "sys-${seq.getAndIncrement()}")
            put("timestamp", System.currentTimeMillis())
            put("level", level)
            put("category", category)
            put("code", code)
            put("operation", operation)
            put("status", status)
            put("message", message)
            if (details != null && details.length() > 0) {
                put("details", details)
            }
        }
    }

    companion object {
        const val LEVEL_INFO = "info"
        const val LEVEL_WARN = "warn"
        const val LEVEL_ERROR = "error"
        private const val MAX_ENTRIES = 150
    }
}
