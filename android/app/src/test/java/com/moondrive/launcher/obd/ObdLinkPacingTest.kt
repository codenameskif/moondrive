package com.moondrive.launcher.obd

import org.junit.Assert.*
import org.junit.Test

class ObdLinkPacingTest {
    @Test fun pressureReducesSlowRequestsAndRecoversGradually() {
        val p = ObdLinkPacing()
        assertEquals(3, p.slowBudget(3))
        p.observeCycle(2, 3500)
        p.observeCycle(1, 1500)
        assertEquals(0, p.slowBudget(3))
        assertTrue(p.delay(500) > 500)
        repeat(9) { p.observeCycle(0, 400) }
        assertEquals(3, p.slowBudget(3))
        assertEquals(500L, p.delay(500))
    }
    @Test fun constrainedSlowSlotsRotate() {
        val p=ObdLinkPacing()
        p.observeCycle(1,1000)
        val keys=listOf("stft","ltft","fuelRate")
        assertEquals(listOf("stft"),p.pickSlow(keys))
        assertEquals(listOf("ltft"),p.pickSlow(keys))
        assertEquals(listOf("fuelRate"),p.pickSlow(keys))
    }
    @Test fun explicitNoDataIsTemporaryAndTimeoutIsNotUnsupported() {
        val p = ObdLinkPacing()
        repeat(5) { p.observePid("015E", false, false, 1000) }
        assertTrue(p.allow("015E", 1000))
        repeat(3) { p.observePid("015E", false, true, 1000) }
        assertFalse(p.allow("015E", 1001))
        assertTrue(p.allow("015E", 121001))
        p.observePid("015E", true, false, 1200)
        assertTrue(p.allow("015E", 1200))
        p.reset()
        assertTrue(p.allow("015E", 0))
    }
}
