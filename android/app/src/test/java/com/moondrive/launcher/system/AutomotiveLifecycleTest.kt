package com.moondrive.launcher.system

import org.junit.Assert.*
import org.junit.Test

class AutomotiveLifecycleTest {
    @Test fun independentAccAndAndroidSignals() {
        val life = AutomotiveLifecycle()
        assertTrue(life.update(host = true, reason = "resume"))
        assertTrue(life.active)
        assertTrue(life.update(sleeping = true, reason = "acc_off"))
        assertFalse(life.active)
        assertFalse(life.update(host = false, reason = "pause"))
        assertFalse(life.update(host = true, reason = "resume"))
        assertFalse(life.update(screen = true, reason = "screen_on"))
        assertTrue(life.update(sleeping = false, reason = "acc_on"))
        assertEquals(1, life.wakeCount)
    }

    @Test fun screenAndDuplicateEvents() {
        val life = AutomotiveLifecycle()
        life.update(host = true, reason = "resume")
        assertTrue(life.update(screen = false, reason = "screen_off"))
        repeat(50) { assertFalse(life.update(screen = false, reason = "duplicate")) }
        assertTrue(life.update(host = true, screen = true, reason = "screen_on"))
        assertEquals(3, life.transitions)
    }
}
