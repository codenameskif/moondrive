package com.moondrive.launcher.bridge

import org.junit.Assert.*
import org.junit.Test

class BridgeEventQueueTest {
    @Test fun coalescesSnapshotsButPreservesCommands() {
        val q = BridgeEventQueue(4)
        q.offer("moondrive:gps", "old")
        q.offer("moondrive:operation", "one")
        q.offer("moondrive:gps", "new")
        q.offer("moondrive:operation", "two")
        assertEquals(1L, q.stats().coalesced)
        assertEquals(3, q.stats().peak)
        assertEquals(listOf("one", "new", "two"), q.drain(16).map { it.payload })
    }

    @Test fun pressurePrefersEvictingSnapshots() {
        val q = BridgeEventQueue(3)
        q.offer("moondrive:operation", "a")
        q.offer("moondrive:gps", "b")
        q.offer("moondrive:operation", "c")
        q.offer("moondrive:operation", "d")
        assertEquals(1L, q.stats().dropped)
        assertEquals(listOf("a", "c"), q.drain(2).map { it.payload })
        assertTrue(q.hasEvents())
        q.clear()
        assertFalse(q.hasEvents())
    }
}
