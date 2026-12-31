package com.moondrive.launcher.obd

import kotlin.math.abs

/**
 * Адаптивная политика опроса OBD-II:
 * - при движении / разгоне / перегазовке опрашивает быстро (~650-850 мс);
 * - при простое на светофоре (хол. ход) снижает частоту до ~3 с;
 * - при заглушенном двигателе уходит в режим 7.5-9 с
 *   и минимизирует число PID'ов, чтобы не разряжать BLE-адаптер и не держать CPU/wakelock.
 */
object ObdPollingPolicy {
    enum class ActivityTier {
        ACTIVE,
        IDLE,
        PARKED,
    }

    data class PollInput(
        val speedKmh: Double? = null,
        val rpm: Double? = null,
        val throttlePct: Double? = null,
        val prevSpeedKmh: Double? = null,
        val prevRpm: Double? = null,
        val coolantTempC: Double? = null,
        val voltage12v: Double? = null,
        val stationaryDurationMs: Long = 0L,
        val isBleTransport: Boolean = false,
        val cycle: Int = 0,
    )

    data class PollPlan(
        val tier: ActivityTier,
        val nextDelayMs: Long,
        val queryThrottle: Boolean,
        val queryCoolant: Boolean,
        val queryVoltage: Boolean,
        val slowPidKeys: List<String>,
    )

    private val ALL_SLOW_PID_KEYS = listOf("load", "iat", "fuel", "out", "maf", "oil", "ltft", "stft", "map", "fuelRate", "baro", "adv")

    // Load anchors the comparison bins. Keep one slow request per BLE cycle at most.
    private val BLE_ROTATION = listOf(
        "load", "stft", "ltft", "adv", "fuelRate", "load", "maf", "map", "iat", "fuel",
        "load", "stft", "ltft", "adv", "fuelRate", "load", "baro", "oil", "out", "maf",
    )
    private val IDLE_ROTATION = listOf(
        "load", "stft", "ltft", "adv", "fuelRate", "maf", "fuel", "iat",
        "load", "stft", "ltft", "adv", "fuelRate", "map", "out", "oil", "baro",
    )

    const val SPEED_MOVING_THRESHOLD_KMH = 3.0
    const val RPM_ACTIVE_THRESHOLD = 1350.0
    const val RPM_RUNNING_MIN = 400.0
    const val THROTTLE_ACTIVE_PCT = 18.0
    const val RPM_JUMP_DELTA = 220.0
    const val SPEED_JUMP_DELTA = 2.0

    const val ACTIVE_DELAY_SERIAL_MS = 650L
    const val ACTIVE_DELAY_BLE_MS = 850L
    const val IDLE_DELAY_SERIAL_MS = 3_000L
    const val IDLE_DELAY_BLE_MS = 3_000L
    const val PARKED_DELAY_SERIAL_MS = 7_500L
    const val PARKED_DELAY_BLE_MS = 9_000L

    fun classifyTier(input: PollInput): ActivityTier {
        val moving = input.speedKmh != null && input.speedKmh >= SPEED_MOVING_THRESHOLD_KMH
        val highRpm = input.rpm != null && input.rpm >= RPM_ACTIVE_THRESHOLD
        val pedalPressed = input.throttlePct != null && input.throttlePct >= THROTTLE_ACTIVE_PCT
        val rpmSpike = input.rpm != null && input.prevRpm != null &&
            abs(input.rpm - input.prevRpm) >= RPM_JUMP_DELTA
        val speedJump = input.speedKmh != null && input.prevSpeedKmh != null &&
            abs(input.speedKmh - input.prevSpeedKmh) >= SPEED_JUMP_DELTA

        if (moving || highRpm || pedalPressed || rpmSpike || speedJump) {
            return ActivityTier.ACTIVE
        }

        val engineRunning = input.rpm != null && input.rpm >= RPM_RUNNING_MIN
        if (engineRunning) {
            return ActivityTier.IDLE
        }

        return ActivityTier.PARKED
    }

    fun isVehicleStationary(speedKmh: Double?, rpm: Double?, throttlePct: Double?): Boolean {
        val moving = speedKmh != null && speedKmh >= SPEED_MOVING_THRESHOLD_KMH
        val revving = rpm != null && rpm >= RPM_ACTIVE_THRESHOLD
        val pedalPressed = throttlePct != null && throttlePct >= THROTTLE_ACTIVE_PCT
        return !moving && !revving && !pedalPressed
    }

    fun computePlan(input: PollInput): PollPlan {
        val tier = classifyTier(input)
        val cycle = input.cycle.coerceAtLeast(0)
        val coolantHot = input.coolantTempC != null && input.coolantTempC >= 96.0
        val voltageLow = input.voltage12v != null && input.voltage12v <= 12.2

        val delayMs = when (tier) {
            ActivityTier.ACTIVE -> if (input.isBleTransport) ACTIVE_DELAY_BLE_MS else ACTIVE_DELAY_SERIAL_MS
            ActivityTier.IDLE -> if (input.isBleTransport) IDLE_DELAY_BLE_MS else IDLE_DELAY_SERIAL_MS
            ActivityTier.PARKED -> if (input.isBleTransport) PARKED_DELAY_BLE_MS else PARKED_DELAY_SERIAL_MS
        }

        val queryThrottle = when (tier) {
            ActivityTier.ACTIVE -> !input.isBleTransport || cycle % 2 == 0
            ActivityTier.IDLE -> !input.isBleTransport && cycle % 2 == 0
            ActivityTier.PARKED -> false
        }

        val queryCoolant = when (tier) {
            ActivityTier.ACTIVE -> when {
                coolantHot -> true
                input.isBleTransport -> cycle % 3 == 0
                else -> cycle % 2 == 0
            }
            ActivityTier.IDLE -> coolantHot || cycle % 2 == 0
            ActivityTier.PARKED -> coolantHot || cycle % 3 == 0
        }

        val queryVoltage = when (tier) {
            ActivityTier.ACTIVE -> when {
                voltageLow -> true
                input.isBleTransport -> cycle % 3 == 0
                else -> cycle % 2 == 0
            }
            ActivityTier.IDLE -> true
            ActivityTier.PARKED -> true
        }

        val slowPidKeys: List<String> = when (tier) {
            ActivityTier.ACTIVE -> if (input.isBleTransport) {
                if (coolantHot || voltageLow) emptyList()
                else listOf(BLE_ROTATION[cycle % BLE_ROTATION.size])
            } else {
                if (cycle % 3 == 0) List(4) { offset ->
                    ALL_SLOW_PID_KEYS[(cycle / 3 * 4 + offset) % ALL_SLOW_PID_KEYS.size]
                } else emptyList()
            }
            ActivityTier.IDLE -> listOf(IDLE_ROTATION[cycle % IDLE_ROTATION.size])
            ActivityTier.PARKED -> {
                // При длительной стоянке только топливо/уличная температура раз в 4 цикла (~30-36 с)
                if (cycle % 4 == 0) {
                    val idx = (cycle / 4) % 2
                    listOf(if (idx == 0) "fuel" else "out")
                } else {
                    emptyList()
                }
            }
        }

        return PollPlan(
            tier = tier,
            nextDelayMs = delayMs,
            queryThrottle = queryThrottle,
            queryCoolant = queryCoolant,
            queryVoltage = queryVoltage,
            slowPidKeys = slowPidKeys,
        )
    }
}
