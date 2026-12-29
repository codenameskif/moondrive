package com.moondrive.launcher.system

import org.junit.Assert.*
import org.junit.Test

class HeartbeatRecoveryPolicyTest {
    @Test fun noReloadDuringSleepOrReverseOrBeforeProbeExpires() {
        assertFalse(HeartbeatRecoveryPolicy.canReload(false,true,false,160000,40000,0,1000000))
        assertFalse(HeartbeatRecoveryPolicy.canReload(true,false,false,160000,40000,0,1000000))
        assertFalse(HeartbeatRecoveryPolicy.canReload(true,true,true,160000,40000,0,1000000))
        assertFalse(HeartbeatRecoveryPolicy.canReload(true,true,false,160000,20000,0,1000000))
        assertTrue(HeartbeatRecoveryPolicy.canReload(true,true,false,160000,40000,0,1000000))
    }
    @Test fun cooldownGuardsRepeatedOrFutureFailures() {
        assertFalse(HeartbeatRecoveryPolicy.canReload(true,true,false,160000,40000,999999,1000000))
        assertFalse(HeartbeatRecoveryPolicy.canReload(true,true,false,160000,40000,1000001,1000000))
        assertTrue(HeartbeatRecoveryPolicy.canReload(true,true,false,160000,40000,1,1000000))
    }
}
