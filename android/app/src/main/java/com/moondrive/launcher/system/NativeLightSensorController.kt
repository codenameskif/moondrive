package com.moondrive.launcher.system

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import com.moondrive.launcher.bridge.NativeEventDispatcher
import org.json.JSONObject
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * Контроллер аппаратного датчика освещённости (Sensor.TYPE_LIGHT).
 * Считывает уровень освещённости в люксах, сглаживает шум и отправляет
 * обновления в React WebView через событие moondrive:lux и метод getLux().
 */
class NativeLightSensorController(
    context: Context,
    private val eventDispatcher: NativeEventDispatcher,
) {
    private val appContext = context.applicationContext
    private val sensorManager =
        appContext.getSystemService(Context.SENSOR_SERVICE) as? SensorManager
    private val lightSensor: Sensor? =
        sensorManager?.getDefaultSensor(Sensor.TYPE_LIGHT)
    private val mainHandler = Handler(Looper.getMainLooper())

    @Volatile
    private var registered = false

    @Volatile
    private var lastRawLux: Float? = null

    @Volatile
    private var lastRoundedLux: Int? = null

    @Volatile
    private var lastDispatchedLux: Int? = null

    @Volatile
    private var lastDispatchElapsedMs: Long = 0L

    private val sensorListener = object : SensorEventListener {
        override fun onSensorChanged(event: SensorEvent?) {
            val values = event?.values ?: return
            if (values.isEmpty()) return
            val raw = values[0]
            if (!raw.isFinite() || raw < 0f) return

            lastRawLux = raw
            val rounded = raw.roundToInt().coerceAtLeast(0)
            lastRoundedLux = rounded

            val prevDispatched = lastDispatchedLux
            val nowElapsed = SystemClock.elapsedRealtime()
            val minStep = if (prevDispatched == null) 0 else max(2, (prevDispatched * 0.05f).roundToInt())
            val significantDelta = prevDispatched == null || abs(rounded - prevDispatched) >= minStep
            val periodicRefresh = prevDispatched != null &&
                rounded != prevDispatched &&
                (nowElapsed - lastDispatchElapsedMs) >= PERIODIC_DISPATCH_INTERVAL_MS

            if (significantDelta || periodicRefresh) {
                dispatchReading(rounded, nowElapsed)
            }
        }

        override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {
            // No action needed
        }
    }

    fun isSensorAvailable(): Boolean = lightSensor != null

    /**
     * Возвращает текущее значение освещённости в люксах (>= 0)
     * либо -1.0, если датчик отсутствует или ещё не выдал первое показание.
     */
    fun getLuxOrNegative(): Double {
        val lux = lastRoundedLux ?: return -1.0
        return lux.toDouble()
    }

    fun start() {
        val manager = sensorManager ?: return
        val sensor = lightSensor ?: return
        if (registered) return
        try {
            val ok = manager.registerListener(
                sensorListener,
                sensor,
                SensorManager.SENSOR_DELAY_NORMAL,
                mainHandler,
            )
            registered = ok
        } catch (_: Exception) {
            registered = false
        }
    }

    fun stop() {
        if (!registered) return
        try {
            sensorManager?.unregisterListener(sensorListener)
        } catch (_: Exception) {
            // Ignore cleanup errors
        }
        registered = false
    }

    fun release() {
        stop()
    }

    fun pushCurrentState() {
        val sensor = lightSensor
        val current = lastRoundedLux
        if (sensor == null) {
            eventDispatcher.dispatch(
                EVENT_LUX,
                JSONObject().apply {
                    put("available", false)
                    put("lux", JSONObject.NULL)
                },
            )
            return
        }
        if (current != null) {
            dispatchReading(current, SystemClock.elapsedRealtime())
        }
    }

    private fun dispatchReading(roundedLux: Int, elapsedMs: Long) {
        lastDispatchedLux = roundedLux
        lastDispatchElapsedMs = elapsedMs
        eventDispatcher.dispatch(
            EVENT_LUX,
            JSONObject().apply {
                put("available", true)
                put("lux", roundedLux)
            },
        )
    }

    companion object {
        private const val EVENT_LUX = "moondrive:lux"
        private const val PERIODIC_DISPATCH_INTERVAL_MS = 1000L
    }
}
