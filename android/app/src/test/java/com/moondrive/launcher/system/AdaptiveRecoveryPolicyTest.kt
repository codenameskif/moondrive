package com.moondrive.launcher.system
import org.junit.Assert.*
import org.junit.Test
class AdaptiveRecoveryPolicyTest {
    @Test fun oneFailureRetriesButTwoRecentFailuresRecover() {
        val first = AdaptiveRecoveryPolicy.record(AdaptiveRecoveryPolicy.Failure(0,0), 1000)
        assertFalse(AdaptiveRecoveryPolicy.shouldRecover(first,1000))
        val second = AdaptiveRecoveryPolicy.record(first,2000)
        assertTrue(AdaptiveRecoveryPolicy.shouldRecover(second,2000))
    }
    @Test fun staleFailuresAndClockChangesDoNotForceRecovery() {
        val old = AdaptiveRecoveryPolicy.Failure(2,1000)
        assertFalse(AdaptiveRecoveryPolicy.shouldRecover(old,200000))
        assertFalse(AdaptiveRecoveryPolicy.shouldRecover(old,500))
        assertEquals(1,AdaptiveRecoveryPolicy.record(old,200000).count)
    }
}
