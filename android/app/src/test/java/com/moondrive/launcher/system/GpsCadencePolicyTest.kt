package com.moondrive.launcher.system

import org.junit.Assert.*
import org.junit.Test

class GpsCadencePolicyTest {
    @Test fun economyRequiresReliableStationaryFixAndStopsOnMotion() {
        val stopped = GpsCadencePolicy.update(GpsCadenceState(), 1000, 0f, 12f)
        assertFalse(GpsCadencePolicy.update(stopped, 90_999, 0f, 12f).economy)
        val economy = GpsCadencePolicy.update(stopped, 91_000, 0f, 12f)
        assertTrue(economy.economy)
        assertFalse(GpsCadencePolicy.update(economy, 91_001, 2f, 12f).economy)
        assertFalse(GpsCadencePolicy.update(economy, 91_001, 0f, 80f).economy)
        assertFalse(GpsCadencePolicy.update(economy, 91_001, null, 12f).economy)
    }
}
