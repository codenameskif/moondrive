package com.moondrive.launcher.obd

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ObdPollingPolicyTest {
    @Test
    fun `selects fast polling when moving revving or throttle pressed`() {
        val movingPlan = ObdPollingPolicy.computePlan(
            ObdPollingPolicy.PollInput(
                speedKmh = 42.0,
                rpm = 1800.0,
                throttlePct = 22.0,
                isBleTransport = true,
                cycle = 1,
            ),
        )
        assertEquals(ObdPollingPolicy.ActivityTier.ACTIVE, movingPlan.tier)
        assertEquals(ObdPollingPolicy.ACTIVE_DELAY_BLE_MS, movingPlan.nextDelayMs)

        // Stationary but revving (gas pedal / RPM jump) wakes fast polling immediately
        val revPlan = ObdPollingPolicy.computePlan(
            ObdPollingPolicy.PollInput(
                speedKmh = 0.0,
                rpm = 1550.0,
                throttlePct = 10.0,
                isBleTransport = false,
                cycle = 0,
            ),
        )
        assertEquals(ObdPollingPolicy.ActivityTier.ACTIVE, revPlan.tier)
        assertEquals(ObdPollingPolicy.ACTIVE_DELAY_SERIAL_MS, revPlan.nextDelayMs)

        // Sudden RPM spike while stationary wakes ACTIVE tier
        val spikePlan = ObdPollingPolicy.computePlan(
            ObdPollingPolicy.PollInput(
                speedKmh = 0.0,
                rpm = 1100.0,
                prevRpm = 780.0,
                isBleTransport = true,
                cycle = 1,
            ),
        )
        assertEquals(ObdPollingPolicy.ActivityTier.ACTIVE, spikePlan.tier)
    }

    @Test
    fun `keeps long running idle distinct from engine off`() {
        val bleIdle = ObdPollingPolicy.computePlan(
            ObdPollingPolicy.PollInput(
                speedKmh = 0.0,
                rpm = 750.0,
                throttlePct = 4.0,
                stationaryDurationMs = 5_000L,
                isBleTransport = true,
                cycle = 1,
            ),
        )
        assertEquals(ObdPollingPolicy.ActivityTier.IDLE, bleIdle.tier)
        assertEquals(3_000L, bleIdle.nextDelayMs)
        assertFalse(bleIdle.queryThrottle)

        val longIdle = ObdPollingPolicy.computePlan(
            ObdPollingPolicy.PollInput(
                speedKmh = 0.0,
                rpm = 720.0,
                throttlePct = 3.0,
                stationaryDurationMs = 25_000L,
                isBleTransport = true,
                cycle = 1,
            ),
        )
        assertEquals(ObdPollingPolicy.ActivityTier.IDLE, longIdle.tier)
        assertEquals(3_000L, longIdle.nextDelayMs)
        assertEquals(listOf("stft"), longIdle.slowPidKeys)
        val keys = (0..19).flatMap { cycle ->
            val plan = ObdPollingPolicy.computePlan(ObdPollingPolicy.PollInput(
                rpm = 942.0, speedKmh = 0.0, stationaryDurationMs = 180_000L,
                cycle = cycle, isBleTransport = true,
            ))
            assertTrue(plan.slowPidKeys.size <= 1)
            plan.slowPidKeys
        }
        assertTrue(keys.containsAll(listOf("stft", "ltft", "adv", "load", "fuelRate", "maf")))

        val engineOff = ObdPollingPolicy.computePlan(
            ObdPollingPolicy.PollInput(
                speedKmh = 0.0,
                rpm = 0.0,
                isBleTransport = false,
                cycle = 1,
            ),
        )
        assertEquals(ObdPollingPolicy.ActivityTier.PARKED, engineOff.tier)
        assertEquals(7_500L, engineOff.nextDelayMs)
    }

    @Test
    fun `thins BLE slow PIDs to one per cycle and prioritizes hot coolant or low voltage`() {
        val normalBle = ObdPollingPolicy.computePlan(
            ObdPollingPolicy.PollInput(
                speedKmh = 60.0,
                rpm = 2100.0,
                coolantTempC = 88.0,
                voltage12v = 14.1,
                isBleTransport = true,
                cycle = 4,
            ),
        )
        assertEquals(1, normalBle.slowPidKeys.size)

        val criticalBle = ObdPollingPolicy.computePlan(
            ObdPollingPolicy.PollInput(
                speedKmh = 60.0,
                rpm = 2100.0,
                coolantTempC = 101.0,
                voltage12v = 11.9,
                isBleTransport = true,
                cycle = 1,
            ),
        )
        assertTrue(criticalBle.queryCoolant)
        assertTrue(criticalBle.queryVoltage)
        assertTrue(criticalBle.slowPidKeys.isEmpty())
    }
}
