package com.moondrive.launcher.system

import android.os.Debug
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.os.SystemClock
import com.moondrive.launcher.bridge.BridgeResult
import com.moondrive.launcher.bridge.NativeEventDispatcher
import com.moondrive.launcher.bridge.SystemEventLog
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong

/**
 * Watchdog главного (UI) потока для диагностики фризов и ANR на слабых ГУ:
 * - периодически отправляет лёгкий ping на Main Looper;
 * - если поток не отвечает дольше stallThresholdMs (по умолчанию 2.5 с) на активном экране,
 *   снимает stack trace главного потока, записывает событие в SystemEventLog
 *   и сохраняет отчёт в AnrTelemetryStore для экспорта/отправки;
 * - при восстановлении отклика фиксирует фактическую длительность подвисания.
 */
class AnrWatchdog(
    private val systemEventLog: SystemEventLog,
    private val telemetryStore: AnrTelemetryStore? = null,
    private val eventDispatcher: NativeEventDispatcher? = null,
    private val deviceInfoProvider: (() -> JSONObject)? = null,
    private val onStallRecorded: ((JSONObject) -> Unit)? = null,
    private val stallThresholdMs: Long = DEFAULT_STALL_THRESHOLD_MS,
    private val checkIntervalMs: Long = DEFAULT_CHECK_INTERVAL_MS,
    private val minReportCooldownMs: Long = DEFAULT_COOLDOWN_MS,
) {
    private val mainHandler = Handler(Looper.getMainLooper())
    private val running = AtomicBoolean(false)
    private val foregroundActive = AtomicBoolean(false)
    private val pingPending = AtomicBoolean(false)
    private val stallReported = AtomicBoolean(false)

    private val pingSentAtMs = AtomicLong(0L)
    private val lastReportAtMs = AtomicLong(0L)
    private val totalStalls = AtomicInteger(0)
    private val maxStallMs = AtomicLong(0L)

    @Volatile
    private var watchdogThread: Thread? = null

    private val pingRunnable = Runnable {
        val now = SystemClock.elapsedRealtime()
        val sentAt = pingSentAtMs.get()
        val elapsed = if (sentAt > 0L) (now - sentAt).coerceAtLeast(0L) else 0L
        pingPending.set(false)
        if (stallReported.getAndSet(false)) {
            updateMaxStall(elapsed)
            telemetryStore?.recordRecovery(elapsed)
            systemEventLog.record(
                level = SystemEventLog.LEVEL_INFO,
                category = CATEGORY_WATCHDOG,
                code = CODE_RECOVERED,
                operation = OPERATION_NAME,
                status = BridgeResult.STATUS_SUCCESS,
                message = "Главный поток возобновил работу после задержки ${elapsed} мс",
                details = JSONObject().apply {
                    put("durationMs", elapsed)
                    put("totalStalls", totalStalls.get())
                },
            )
            eventDispatcher?.dispatch(EVENT_ANR_TELEMETRY, getTelemetryJson())
        }
    }

    fun start() {
        if (!running.compareAndSet(false, true)) return
        val thread = Thread(
            {
                try {
                    Process.setThreadPriority(Process.THREAD_PRIORITY_BACKGROUND)
                } catch (_: Throwable) {
                }
                runLoop()
            },
            "MoonDrive-AnrWatchdog",
        ).apply {
            isDaemon = true
        }
        watchdogThread = thread
        thread.start()
    }

    fun setForegroundActive(active: Boolean) {
        foregroundActive.set(active)
        if (!active) {
            pingPending.set(false)
            stallReported.set(false)
            mainHandler.removeCallbacks(pingRunnable)
        } else {
            pingPending.set(false)
            stallReported.set(false)
            pingSentAtMs.set(SystemClock.elapsedRealtime())
        }
    }

    fun release() {
        running.set(false)
        foregroundActive.set(false)
        pingPending.set(false)
        stallReported.set(false)
        mainHandler.removeCallbacks(pingRunnable)
        watchdogThread?.interrupt()
        watchdogThread = null
    }

    fun getStatsJson(): JSONObject = JSONObject().apply {
        put("active", running.get() && foregroundActive.get())
        put("thresholdMs", stallThresholdMs)
        put("checkIntervalMs", checkIntervalMs)
        put("totalStalls", totalStalls.get())
        put("maxStallMs", maxStallMs.get())
    }

    fun getTelemetryJson(
        endpointUrl: String? = null,
        autoUpload: Boolean = false,
    ): JSONObject {
        val stats = getStatsJson()
        val store = telemetryStore
        if (store != null) {
            val meta = store.getMetadataSnapshot()
            val keys = meta.keys()
            while (keys.hasNext()) {
                val key = keys.next()
                stats.put(key, meta.opt(key))
            }
            stats.put("reports", store.getReportsJsonArray())
        } else {
            stats.put("persistedCount", 0)
            stats.put("reports", JSONArray())
        }
        if (endpointUrl != null) {
            stats.put("endpointUrl", endpointUrl)
            stats.put("endpointConfigured", AnrTelemetryStore.isValidHttpsEndpoint(endpointUrl))
        }
        stats.put("autoUpload", autoUpload)
        return stats
    }

    private fun runLoop() {
        while (running.get()) {
            if (!sleepInterruptibly(checkIntervalMs)) break
            if (!running.get()) break

            if (!foregroundActive.get() || isDebuggerAttached()) {
                pingPending.set(false)
                stallReported.set(false)
                continue
            }

            if (!pingPending.get()) {
                pingSentAtMs.set(SystemClock.elapsedRealtime())
                pingPending.set(true)
                mainHandler.post(pingRunnable)
            }

            var waited = 0L
            while (running.get() && foregroundActive.get() && pingPending.get() && waited < stallThresholdMs) {
                val slice = minOf(POLL_SLICE_MS, stallThresholdMs - waited)
                if (!sleepInterruptibly(slice)) return
                waited += slice
            }

            if (!running.get() || !foregroundActive.get() || !pingPending.get() || isDebuggerAttached()) {
                continue
            }

            val now = SystemClock.elapsedRealtime()
            val stallDuration = (now - pingSentAtMs.get()).coerceAtLeast(stallThresholdMs)
            val prevReportAt = lastReportAtMs.get()
            if (!stallReported.get() && (prevReportAt == 0L || now - prevReportAt >= minReportCooldownMs)) {
                if (stallReported.compareAndSet(false, true)) {
                    lastReportAtMs.set(now)
                    totalStalls.incrementAndGet()
                    updateMaxStall(stallDuration)
                    reportMainThreadStall(stallDuration)
                }
            }
        }
    }

    private fun reportMainThreadStall(stallDurationMs: Long) {
        val mainThread = Looper.getMainLooper().thread
        val threadState = mainThread.state.name
        val trace = mainThread.stackTrace
        val frameLines = mutableListOf<String>()
        val framesJson = JSONArray()
        var topAppFrame: String? = null

        for (el in trace.take(MAX_STACK_FRAMES)) {
            val line = "${el.className}.${el.methodName}(${el.fileName ?: "?"}:${el.lineNumber})"
            frameLines.add(line)
            framesJson.put(line)
            if (topAppFrame == null && el.className.startsWith("com.moondrive.")) {
                topAppFrame = "${el.className.substringAfterLast('.')}.${el.methodName}:${el.lineNumber}"
            }
        }

        val summaryFrame = topAppFrame ?: frameLines.firstOrNull()?.substringAfterLast('.') ?: threadState
        val stackText = frameLines.joinToString("\n")
        val details = JSONObject().apply {
            put("stallMs", stallDurationMs)
            put("thresholdMs", stallThresholdMs)
            put("threadState", threadState)
            put("topFrame", summaryFrame)
            put("stack", stackText)
            put("frames", framesJson)
        }

        val wallClockTs = System.currentTimeMillis()
        val telemetryReport = JSONObject().apply {
            put("timestamp", wallClockTs)
            put("isoTime", AnrTelemetryStore.formatIsoUtc(wallClockTs))
            put("type", "stall")
            put("stallMs", stallDurationMs)
            put("thresholdMs", stallThresholdMs)
            put("threadState", threadState)
            put("topFrame", summaryFrame)
            put("stack", stackText)
            put("frames", framesJson)
            put("totalStallsSession", totalStalls.get())
            put("maxStallMsSession", maxStallMs.get())
            val dev = deviceInfoProvider?.invoke()
            if (dev != null) {
                put("device", dev)
            }
        }
        val persisted = telemetryStore?.recordStall(telemetryReport) ?: telemetryReport

        systemEventLog.record(
            level = SystemEventLog.LEVEL_ERROR,
            category = CATEGORY_WATCHDOG,
            code = CODE_STALL,
            operation = OPERATION_NAME,
            status = BridgeResult.STATUS_ERROR,
            message = "Обнаружено зависание UI-потока (${stallDurationMs} мс, $threadState): $summaryFrame",
            details = details,
        )
        eventDispatcher?.dispatch(EVENT_ANR_TELEMETRY, getTelemetryJson())
        onStallRecorded?.invoke(persisted)
    }

    private fun updateMaxStall(durationMs: Long) {
        var current = maxStallMs.get()
        while (durationMs > current) {
            if (maxStallMs.compareAndSet(current, durationMs)) break
            current = maxStallMs.get()
        }
    }

    private fun isDebuggerAttached(): Boolean =
        Debug.isDebuggerConnected() || Debug.waitingForDebugger()

    private fun sleepInterruptibly(ms: Long): Boolean {
        return try {
            Thread.sleep(ms)
            true
        } catch (_: InterruptedException) {
            false
        }
    }

    companion object {
        const val EVENT_ANR_TELEMETRY = "moondrive:anr"

        private const val DEFAULT_STALL_THRESHOLD_MS = 2500L
        private const val DEFAULT_CHECK_INTERVAL_MS = 1500L
        private const val DEFAULT_COOLDOWN_MS = 15000L
        private const val POLL_SLICE_MS = 250L
        private const val MAX_STACK_FRAMES = 16

        private const val CATEGORY_WATCHDOG = "watchdog"
        private const val OPERATION_NAME = "anrWatchdog"
        private const val CODE_STALL = "MAIN_THREAD_STALL"
        private const val CODE_RECOVERED = "MAIN_THREAD_RECOVERED"
    }
}
