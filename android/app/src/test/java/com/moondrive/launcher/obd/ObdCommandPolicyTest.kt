package com.moondrive.launcher.obd

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ObdCommandPolicyTest {
    @Test
    fun `allows diagnostic AT commands and preset headers`() {
        val allowedAt = listOf(
            "ATZ",
            "ati",
            "at rv",
            "ATDP",
            "ATDPN",
            "ATE0",
            "ATL0",
            "ATS0",
            "ATH0",
            "ATSP0",
            "AT@1",
            "ATSH7E1",
            "ATSH7E0",
            "ATSH750",
            "ATSH7E4",
            "ATSH7DF",
            "ATSH18DA10F1",
            "ATFCSH7E1",
            "ATFCSH7E0",
            "ATFCSH7DF",
            "ATFCSH18DA10F1",
        )
        for (cmd in allowedAt) {
            assertTrue("Expected AT command allowed: $cmd", ObdCommandPolicy.isAllowed(cmd))
        }
        assertEquals("ATSH7E1", ObdCommandPolicy.normalizeAllowed(" at sh 7e1 "))
        assertEquals("ATFCSH7E1", ObdCommandPolicy.normalizeAllowed(" at fc sh 7e1 "))
    }

    @Test
    fun `allows read services 01 02 03 07 09 0A 19 21 22 and clear DTC 04`() {
        val allowedServices = listOf(
            "0100",
            "0600", "06A2",
            "01 0C",
            "0123",
            "020200",
            "03",
            "04",
            "07",
            "0902",
            "0A",
            "190208",
            "1902FF",
            "2110",
            "221E1C",
            "221470",
            "220105",
        )
        for (cmd in allowedServices) {
            assertTrue("Expected OBD command allowed: $cmd", ObdCommandPolicy.isAllowed(cmd))
        }
        assertEquals("221E1C", ObdCommandPolicy.normalizeAllowed(" 22 1e 1c "))
    }

    @Test
    fun `blocks ATPP ATBR newline injection and ECU write commands`() {
        val blocked = listOf(
            null,
            "",
            "   ",
            "AT",
            "ATPP00",
            "AT PP 0C",
            "ATPPFF",
            "ATBR1",
            "ATBRD23",
            "ATSH",
            "ATSH7E",
            "ATSH1234",
            "ATSHXYZ",
            "ATSH@",
            "ATFCSH",
            "ATFCSH7E",
            "ATFCSH1234",
            "ATFCSHXYZ",
            "ATFCSH@",
            "0100\r2701",
            "ATZ\nATD",
            "0100\t03",
            "0100;2701",
            "1003",
            "06", "062100",
            "1101",
            "2701",
            "2EF190",
            "2F0100",
            "3101",
            "3400",
            "3601",
            "3B01",
            "3D00",
            "8502",
            "01",
        )
        for (cmd in blocked) {
            assertFalse("Expected command blocked: $cmd", ObdCommandPolicy.isAllowed(cmd))
            assertNull("Expected null normalization for: $cmd", ObdCommandPolicy.normalizeAllowed(cmd))
        }
    }
}
