package com.moondrive.launcher.bridge

import org.json.JSONObject

/**
 * Единый стандартный формат результата нативных операций:
 * status: "success" | "rejected" | "unavailable" | "error"
 * Поддерживает синхронные ответы и асинхронные операции с requestId/pending.
 */
object BridgeResult {
    const val STATUS_SUCCESS = "success"
    const val STATUS_REJECTED = "rejected"
    const val STATUS_UNAVAILABLE = "unavailable"
    const val STATUS_ERROR = "error"

    fun success(
        operation: String,
        message: String? = null,
        code: String = "OK",
        extra: Map<String, Any?> = emptyMap(),
        requestId: String? = null,
        pending: Boolean = false,
    ): JSONObject = build(STATUS_SUCCESS, operation, code, message, null, extra, requestId, pending)

    fun pending(
        operation: String,
        requestId: String?,
        message: String? = null,
        extra: Map<String, Any?> = emptyMap(),
    ): JSONObject = build(STATUS_SUCCESS, operation, "PENDING", message, null, extra, requestId, true)

    fun rejected(
        operation: String,
        reason: String,
        code: String = "REJECTED",
        extra: Map<String, Any?> = emptyMap(),
        requestId: String? = null,
    ): JSONObject = build(STATUS_REJECTED, operation, code, reason, reason, extra, requestId, false)

    fun unavailable(
        operation: String,
        reason: String,
        code: String = "UNAVAILABLE",
        extra: Map<String, Any?> = emptyMap(),
        requestId: String? = null,
    ): JSONObject = build(STATUS_UNAVAILABLE, operation, code, reason, reason, extra, requestId, false)

    fun error(
        operation: String,
        reason: String,
        code: String = "ERROR",
        extra: Map<String, Any?> = emptyMap(),
        requestId: String? = null,
    ): JSONObject = build(STATUS_ERROR, operation, code, reason, reason, extra, requestId, false)

    private fun build(
        status: String,
        operation: String,
        code: String,
        message: String?,
        reason: String?,
        extra: Map<String, Any?>,
        requestId: String?,
        pending: Boolean,
    ): JSONObject {
        val dataJson = JSONObject()
        val root = JSONObject().apply {
            put("status", status)
            put("operation", operation)
            put("code", code)
            put("pending", pending)
            put("timestamp", System.currentTimeMillis())
            if (!requestId.isNullOrBlank()) put("requestId", requestId)
            if (message != null) put("message", message)
            if (reason != null) put("reason", reason)
        }
        for ((k, v) in extra) {
            if (v != null) {
                root.put(k, v)
                dataJson.put(k, v)
            }
        }
        if (dataJson.length() > 0) {
            root.put("data", dataJson)
        }
        return root
    }
}
