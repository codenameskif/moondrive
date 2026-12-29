package com.moondrive.launcher.obd

import org.junit.Assert.*
import org.junit.Test

class ObdPidSupportTest {
    @Test fun unionsRespondingEcusAndLeavesUnreportedPagesUnknown() {
        val mask = ObdPidSupport.parsePage("41 00 00 18 00 01\r41 00 80 00 00 00", 0)!!
        val pages = mapOf(0 to mask)
        assertTrue(ObdPidSupport.permits(pages, "0101"))
        assertTrue(ObdPidSupport.permits(pages, "010C"))
        assertTrue(ObdPidSupport.permits(pages, "010D"))
        assertFalse(ObdPidSupport.permits(pages, "0105"))
        assertTrue(ObdPidSupport.permits(pages, "0142"))
        assertNull(ObdPidSupport.parsePage("410000000000", 0))
        assertNull(ObdPidSupport.parsePage("NO DATA", 0))
    }
}
