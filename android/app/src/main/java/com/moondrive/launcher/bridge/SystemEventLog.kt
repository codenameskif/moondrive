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
        val safeMessage = if (category == "phone") redactPhoneText(message) else message
        val safeDetails = if (category == "phone" && details != null) sanitizePhoneDetails(details) else details
        return JSONObject().apply {
            put("id", "sys-${seq.getAndIncrement()}")
            put("timestamp", System.currentTimeMillis())
            put("level", level)
            put("category", category)
            put("code", code)
            put("operation", operation)
            put("status", status)
            put("message", safeMessage)
            if (safeDetails != null && safeDetails.length() > 0) {
                put("details", safeDetails)
            }
        }
    }

    private fun sanitizePhoneDetails(details: JSONObject): JSONObject {
        val copy = JSONObject()
        val keys = details.keys()
        while (keys.hasNext()) {
            val k = keys.next()
            if (k == "contacts" || k == "callLogs") continue
            val v = details.opt(k)
            if ((k == "number" || k == "phone") && v is String) {
                copy.put(k, maskPhoneValue(v))
            } else if (v is String) {
                copy.put(k, redactPhoneText(v))
            } else {
                copy.put(k, v)
            }
        }
        return copy
    }

    private fun redactPhoneText(text: String): String {
        return PHONE_PATTERN.replace(text) { match -> maskPhoneValue(match.value) }
    }

    private fun maskPhoneValue(raw: String): String {
        val digits = raw.filter { it.isDigit() }
        if (digits.length <= 3) return "***"
        return "***${digits.takeLast(3)}"
    }

    companion object {
        const val LEVEL_INFO = "info"
        const val LEVEL_WARN = "warn"
        const val LEVEL_ERROR = "error"
        private const val MAX_ENTRIES = 150
        private val PHONE_PATTERN = Regex("\\+?[0-9][0-9\\s\\-()]{2,}[0-9]")
    }
}
