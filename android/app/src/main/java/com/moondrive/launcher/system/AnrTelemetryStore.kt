package com.moondrive.launcher.system

import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.net.URI
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.atomic.AtomicLong

/**
 * Персистентное хранилище отчётов ANRWatchdog:
 * - сохраняет обнаруженные зависания UI-потока на диск (выживает после kill/ANR/перезапуска);
 * - ограничивает историю до maxReports (по умолчанию 50);
 * - формирует структурированные JSON/TXT отчёты для экспорта файлом или отправки на HTTPS endpoint.
 */
class AnrTelemetryStore(
    private val storageFile: File? = null,
    private val maxReports: Int = DEFAULT_MAX_REPORTS,
) {
    private val lock = Any()
    private val seq = AtomicLong(1L)
    private val reports = ArrayList<JSONObject>()

    private var lastStallAt: Long? = null
    private var lastStallMs: Long? = null
    private var lastTopFrame: String? = null
    private var lastUploadAt: Long? = null
    private var lastUploadOk: Boolean? = null
    private var lastUploadMessage: String? = null

    init {
        loadFromDisk()
    }

    fun recordStall(report: JSONObject): JSONObject {
        val copy = JSONObject(report.toString())
        val ts = copy.optLong("timestamp", System.currentTimeMillis())
        if (!copy.has("id") || copy.optString("id").isBlank()) {
            copy.put("id", "anr-$ts-${seq.getAndIncrement()}")
        }
        if (!copy.has("isoTime") || copy.optString("isoTime").isBlank()) {
            copy.put("isoTime", formatIsoUtc(ts))
        }
        val stallMs = copy.optLong("stallMs", 0L)
        val topFrame = copy.optString("topFrame").takeIf { it.isNotBlank() }

        synchronized(lock) {
            reports.add(0, copy)
            while (reports.size > maxReports.coerceAtLeast(1)) {
                reports.removeAt(reports.size - 1)
            }
            lastStallAt = ts
            lastStallMs = stallMs
            lastTopFrame = topFrame
            saveToDiskLocked()
        }
        return copy
    }

    fun recordRecovery(durationMs: Long) {
        synchronized(lock) {
            val latest = reports.firstOrNull() ?: return
            if (!latest.has("recoveredDurationMs")) {
                latest.put("recoveredDurationMs", durationMs)
                latest.put("recoveredAt", System.currentTimeMillis())
                saveToDiskLocked()
            }
        }
    }

    fun recordUploadOutcome(ok: Boolean, message: String) {
        synchronized(lock) {
            lastUploadAt = System.currentTimeMillis()
            lastUploadOk = ok
            lastUploadMessage = message.take(240)
            saveToDiskLocked()
        }
    }

    fun getReportsJsonArray(): JSONArray {
        val arr = JSONArray()
        synchronized(lock) {
            for (item in reports) {
                arr.put(JSONObject(item.toString()))
            }
        }
        return arr
    }

    fun getReportCount(): Int {
        synchronized(lock) {
            return reports.size
        }
    }

    fun getMetadataSnapshot(): JSONObject {
        synchronized(lock) {
            return JSONObject().apply {
                put("persistedCount", reports.size)
                if (lastStallAt != null) put("lastStallAt", lastStallAt)
                if (lastStallMs != null) put("lastStallMs", lastStallMs)
                if (lastTopFrame != null) put("lastTopFrame", lastTopFrame)
                if (lastUploadAt != null) put("lastUploadAt", lastUploadAt)
                if (lastUploadOk != null) put("lastUploadOk", lastUploadOk)
                if (lastUploadMessage != null) put("lastUploadMessage", lastUploadMessage)
            }
        }
    }

    fun clear() {
        synchronized(lock) {
            reports.clear()
            lastStallAt = null
            lastStallMs = null
            lastTopFrame = null
            saveToDiskLocked()
        }
    }

    fun buildExportBundleJson(
        watchdogStats: JSONObject,
        deviceInfo: JSONObject,
        recentSystemEvents: JSONArray? = null,
    ): JSONObject {
        val watchdogEvents = JSONArray()
        if (recentSystemEvents != null) {
            for (i in 0 until recentSystemEvents.length()) {
                val ev = recentSystemEvents.optJSONObject(i) ?: continue
                val cat = ev.optString("category")
                if (cat == "watchdog" || cat == "webview" || cat == "system") {
                    watchdogEvents.put(ev)
                }
            }
        }
        val meta = getMetadataSnapshot()
        return JSONObject().apply {
            put("format", "moondrive-anr-telemetry")
            put("schemaVersion", 1)
            put("generatedAt", System.currentTimeMillis())
            put("generatedIso", formatIsoUtc(System.currentTimeMillis()))
            put("device", deviceInfo)
            put(
                "watchdog",
                JSONObject(watchdogStats.toString()).apply {
                    put("persistedCount", meta.optInt("persistedCount", 0))
                    if (meta.has("lastStallAt")) put("lastStallAt", meta.optLong("lastStallAt"))
                    if (meta.has("lastStallMs")) put("lastStallMs", meta.optLong("lastStallMs"))
                    if (meta.has("lastTopFrame")) put("lastTopFrame", meta.optString("lastTopFrame"))
                },
            )
            put("reports", getReportsJsonArray())
            if (watchdogEvents.length() > 0) {
                put("relatedSystemEvents", watchdogEvents)
            }
        }
    }

    fun buildExportReportText(
        watchdogStats: JSONObject,
        deviceInfo: JSONObject,
        recentSystemEvents: JSONArray? = null,
    ): String {
        val sb = StringBuilder()
        val now = System.currentTimeMillis()
        val reportsArr = getReportsJsonArray()

        sb.appendLine("====================================================================")
        sb.appendLine("MoonDrive ANRWatchdog Telemetry Report")
        sb.appendLine("====================================================================")
        sb.appendLine("Generated ISO:   ${formatIsoUtc(now)}")
        sb.appendLine("App Version:     ${deviceInfo.optString("appVersion", "-")}")
        sb.appendLine(
            "Device:          ${deviceInfo.optString("manufacturer", "-")} ${deviceInfo.optString("model", "-")} (Android ${deviceInfo.optString("androidRelease", "-")}, SDK ${deviceInfo.optInt("sdkInt", 0)})",
        )
        sb.appendLine("Watchdog Active: ${watchdogStats.optBoolean("active", false)}")
        sb.appendLine("Threshold (ms):  ${watchdogStats.optLong("thresholdMs", 2500L)}")
        sb.appendLine("Session Stalls:  ${watchdogStats.optInt("totalStalls", 0)}")
        sb.appendLine("Max Stall (ms):  ${watchdogStats.optLong("maxStallMs", 0L)}")
        sb.appendLine("Saved Reports:   ${reportsArr.length()}")
        sb.appendLine()

        sb.appendLine("=== PERSISTED ANR REPORTS (${reportsArr.length()}) ===")
        if (reportsArr.length() == 0) {
            sb.appendLine("(no UI thread stalls recorded)")
        } else {
            for (i in 0 until reportsArr.length()) {
                val r = reportsArr.optJSONObject(i) ?: continue
                sb.appendLine(
                    "[${r.optString("isoTime", "-")}] stall=${r.optLong("stallMs", 0L)}ms state=${r.optString("threadState", "-")} top=${r.optString("topFrame", "-")}" +
                        if (r.has("recoveredDurationMs")) " (recovered=${r.optLong("recoveredDurationMs")}ms)" else "",
                )
                val stack = r.optString("stack")
                if (stack.isNotBlank()) {
                    for (line in stack.lines()) {
                        sb.appendLine("  at $line")
                    }
                }
                sb.appendLine()
            }
        }

        if (recentSystemEvents != null && recentSystemEvents.length() > 0) {
            var count = 0
            val eventLines = mutableListOf<String>()
            for (i in 0 until recentSystemEvents.length()) {
                val ev = recentSystemEvents.optJSONObject(i) ?: continue
                val cat = ev.optString("category")
                if (cat == "watchdog" || cat == "webview") {
                    count += 1
                    val ts = formatIsoUtc(ev.optLong("timestamp", 0L))
                    eventLines.add(
                        "[$ts] [${ev.optString("level").uppercase()}] $cat/${ev.optString("code")}: ${ev.optString("message")}",
                    )
                    if (count >= 40) break
                }
            }
            if (eventLines.isNotEmpty()) {
                sb.appendLine("=== WATCHDOG & WEBVIEW SYSTEM EVENTS (${eventLines.size}) ===")
                for (line in eventLines) {
                    sb.appendLine(line)
                }
            }
        }

        return sb.toString()
    }

    private fun loadFromDisk() {
        val file = storageFile ?: return
        if (!file.exists()) return
        try {
            val raw = file.readText(Charsets.UTF_8)
            if (raw.isBlank()) return
            val root = JSONObject(raw)
            val arr = root.optJSONArray("reports") ?: JSONArray()
            synchronized(lock) {
                reports.clear()
                for (i in 0 until arr.length()) {
                    val item = arr.optJSONObject(i) ?: continue
                    reports.add(item)
                    if (reports.size >= maxReports) break
                }
                val latest = reports.firstOrNull()
                lastStallAt = if (root.has("lastStallAt")) {
                    root.optLong("lastStallAt")
                } else {
                    latest?.optLong("timestamp")?.takeIf { it > 0L }
                }
                lastStallMs = if (root.has("lastStallMs")) {
                    root.optLong("lastStallMs")
                } else {
                    latest?.optLong("stallMs")?.takeIf { it > 0L }
                }
                lastTopFrame = root.optString("lastTopFrame").takeIf { it.isNotBlank() }
                    ?: latest?.optString("topFrame")?.takeIf { it.isNotBlank() }
                if (root.has("lastUploadAt")) lastUploadAt = root.optLong("lastUploadAt")
                if (root.has("lastUploadOk")) lastUploadOk = root.optBoolean("lastUploadOk")
                lastUploadMessage = root.optString("lastUploadMessage").takeIf { it.isNotBlank() }
            }
        } catch (_: Throwable) {
            // Corrupted store should never crash startup
        }
    }

    private fun saveToDiskLocked() {
        val file = storageFile ?: return
        try {
            val parent = file.parentFile
            if (parent != null && !parent.exists()) {
                parent.mkdirs()
            }
            val arr = JSONArray()
            for (item in reports) {
                arr.put(item)
            }
            val root = JSONObject().apply {
                put("version", 1)
                if (lastStallAt != null) put("lastStallAt", lastStallAt)
                if (lastStallMs != null) put("lastStallMs", lastStallMs)
                if (lastTopFrame != null) put("lastTopFrame", lastTopFrame)
                if (lastUploadAt != null) put("lastUploadAt", lastUploadAt)
                if (lastUploadOk != null) put("lastUploadOk", lastUploadOk)
                if (lastUploadMessage != null) put("lastUploadMessage", lastUploadMessage)
                put("reports", arr)
            }
            val tmp = File(file.parentFile ?: file.absoluteFile.parentFile, "${file.name}.tmp")
            tmp.writeText(root.toString(), Charsets.UTF_8)
            if (!tmp.renameTo(file)) {
                file.writeText(root.toString(), Charsets.UTF_8)
                tmp.delete()
            }
        } catch (_: Throwable) {
            // Ignore disk errors on read-only/full storage
        }
    }

    companion object {
        const val DEFAULT_MAX_REPORTS = 50

        fun formatIsoUtc(timestampMs: Long): String {
            val sdf = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
            sdf.timeZone = TimeZone.getTimeZone("UTC")
            return sdf.format(Date(timestampMs))
        }

        fun isValidHttpsEndpoint(rawUrl: String?): Boolean {
            val trimmed = rawUrl?.trim().orEmpty()
            if (trimmed.isEmpty() || trimmed.length > 512) return false
            return try {
                val uri = URI(trimmed)
                uri.scheme.equals("https", ignoreCase = true) && !uri.host.isNullOrBlank()
            } catch (_: Throwable) {
                false
            }
        }
    }
}
