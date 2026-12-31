package com.moondrive.launcher.obd

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ObdProtocolParserTest {
    @Test
    fun `parses tcp host and port variants and rejects invalid inputs`() {
        assertEquals(
            ObdProtocolParser.DEFAULT_WIFI_OBD_HOST to ObdProtocolParser.DEFAULT_WIFI_OBD_PORT,
            ObdProtocolParser.parseTcpHostPort(null),
        )
        assertEquals(
            ObdProtocolParser.DEFAULT_WIFI_OBD_HOST to ObdProtocolParser.DEFAULT_WIFI_OBD_PORT,
            ObdProtocolParser.parseTcpHostPort("auto"),
        )
        assertEquals(
            "192.168.1.50" to 35000,
            ObdProtocolParser.parseTcpHostPort("tcp://192.168.1.50"),
        )
        assertEquals(
            "10.0.0.12" to 23000,
            ObdProtocolParser.parseTcpHostPort("tcp:10.0.0.12:23000"),
        )
        assertNull(ObdProtocolParser.parseTcpHostPort("192.168.0.10:0"))
        assertNull(ObdProtocolParser.parseTcpHostPort("192.168.0.10:70000"))
        assertNull(ObdProtocolParser.parseTcpHostPort("bad host:35000"))
        assertNull(ObdProtocolParser.parseTcpHostPort("192.168.0.10:abc"))
    }

    @Test
    fun `parses hex bytes for valid ELM327 frames and rejects error responses`() {
        assertEquals(
            listOf(0x0B, 0xB8),
            ObdProtocolParser.parseHexBytes("41 0C 0B B8 \r\n>", "410C"),
        )
        assertNull(ObdProtocolParser.parseHexBytes("NO DATA\r\n>", "410C"))
        assertNull(ObdProtocolParser.parseHexBytes("UNABLE TO CONNECT\r\n>", "410C"))
        assertNull(ObdProtocolParser.parseHexBytes("TIMEOUT", "410C"))
        assertNull(ObdProtocolParser.parseHexBytes("41 05 7B>", "410C"))
    }

    @Test
    fun `decodes ASCII VIN safely including truncated responses`() {
        // "1HGCM82633A004352" encoded in hex with 49 02 01 header
        val hexVin = "1HGCM82633A004352"
            .map { it.code.toString(16).uppercase().padStart(2, '0') }
            .joinToString(" ")
        assertEquals(
            "1HGCM82633A004352",
            ObdProtocolParser.parseVin("49 02 01 $hexVin\r\n>"),
        )
        val numbered = "014\r0:490201575657\r1:5A5A5A314B5A41\r2:4D363933393133>"
        assertEquals("WVWZZZ1KZAM693913", ObdProtocolParser.parseVin(numbered))
        assertEquals("", ObdProtocolParser.parseVin(numbered.replace("1:", "2:")))
        assertEquals("", ObdProtocolParser.parseVin(numbered.dropLast(3)))
        assertEquals("", ObdProtocolParser.parseVin("49 02"))
        assertEquals("", ObdProtocolParser.parseVin("49 02 01 41 42"))
        assertEquals("", ObdProtocolParser.parseVin("NO DATA"))
    }

    @Test
    fun `identifies supported USB OBD serial bridges and Bluetooth adapter names`() {
        assertTrue(ObdProtocolParser.isObdUsbBridge(0x0403)) // FTDI
        assertTrue(ObdProtocolParser.isObdUsbBridge(0x10C4)) // CP210x
        assertTrue(ObdProtocolParser.isObdUsbBridge(0x1A86)) // CH340/CH341
        assertTrue(ObdProtocolParser.isObdUsbBridge(0x067B)) // PL2303
        assertTrue(ObdProtocolParser.isObdUsbBridge(0x2341)) // CDC ACM / Arduino CAN
        assertFalse(ObdProtocolParser.isObdUsbBridge(0x1234))

        assertTrue(ObdProtocolParser.isObdBtName("OBDII"))
        assertTrue(ObdProtocolParser.isObdBtName("CAN-Bus Adapter"))
    }
}
