package com.moondrive.launcher.obd

import com.moondrive.launcher.obd.BleObdProfileSelector.BleCharDescriptor
import com.moondrive.launcher.obd.BleObdProfileSelector.BleServiceDescriptor
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class BleObdProfileSelectorTest {
    @Test
    fun `matches Vgate 18F0 service with indicate-only RX and dedicated TX`() {
        val services = listOf(
            BleServiceDescriptor(
                uuid = "00001800-0000-1000-8000-00805f9b34fb",
                characteristics = listOf(
                    BleCharDescriptor("00002a00-0000-1000-8000-00805f9b34fb", hasNotify = false),
                ),
            ),
            BleServiceDescriptor(
                uuid = "000018f0-0000-1000-8000-00805f9b34fb",
                characteristics = listOf(
                    BleCharDescriptor(
                        uuid = "00002af0-0000-1000-8000-00805f9b34fb",
                        instanceId = 1,
                        hasIndicate = true,
                    ),
                    BleCharDescriptor(
                        uuid = "00002af1-0000-1000-8000-00805f9b34fb",
                        instanceId = 2,
                        hasWrite = true,
                        hasWriteNoResponse = true,
                    ),
                ),
            ),
        )

        val selected = BleObdProfileSelector.selectUartProfile(services)
        assertNotNull(selected)
        assertEquals("000018f0-0000-1000-8000-00805f9b34fb", selected!!.serviceUuid)
        assertEquals("00002af0-0000-1000-8000-00805f9b34fb", selected.rxCharUuid)
        assertTrue(selected.useIndicate)
        assertEquals("00002af1-0000-1000-8000-00805f9b34fb", selected.txCharUuid)
        assertTrue(selected.preferWriteNoResponse)
        assertEquals("known-service", selected.strategy)
    }

    @Test
    fun `matches HM-10 FFE0 single shared RX TX characteristic`() {
        val services = listOf(
            BleServiceDescriptor(
                uuid = "0000ffe0-0000-1000-8000-00805f9b34fb",
                characteristics = listOf(
                    BleCharDescriptor(
                        uuid = "0000ffe1-0000-1000-8000-00805f9b34fb",
                        instanceId = 7,
                        hasNotify = true,
                        hasWrite = true,
                        hasWriteNoResponse = true,
                    ),
                ),
            ),
        )

        val selected = BleObdProfileSelector.selectUartProfile(services)
        assertNotNull(selected)
        assertEquals("0000ffe1-0000-1000-8000-00805f9b34fb", selected!!.rxCharUuid)
        assertEquals("0000ffe1-0000-1000-8000-00805f9b34fb", selected.txCharUuid)
        assertFalse(selected.useIndicate)
        assertTrue(selected.preferWriteNoResponse)
    }

    @Test
    fun `falls back to unknown vendor GATT service when standard GAP GATT services are ignored`() {
        val services = listOf(
            BleServiceDescriptor(
                uuid = "00001801-0000-1000-8000-00805f9b34fb",
                characteristics = listOf(
                    BleCharDescriptor("00002a05-0000-1000-8000-00805f9b34fb", hasIndicate = true),
                ),
            ),
            BleServiceDescriptor(
                uuid = "12345678-0000-1000-8000-00805f9b34fb",
                characteristics = listOf(
                    BleCharDescriptor("12345679-0000-1000-8000-00805f9b34fb", hasNotify = true),
                    BleCharDescriptor("1234567a-0000-1000-8000-00805f9b34fb", hasWrite = true),
                ),
            ),
        )

        val selected = BleObdProfileSelector.selectUartProfile(services)
        assertNotNull(selected)
        assertEquals("12345678-0000-1000-8000-00805f9b34fb", selected!!.serviceUuid)
        assertEquals("custom-service-fallback", selected.strategy)
        assertFalse(selected.preferWriteNoResponse)
    }

    @Test
    fun `supports cross-service RX and TX fallback and returns null when incomplete`() {
        val splitServices = listOf(
            BleServiceDescriptor(
                uuid = "aaaaaaaa-0000-1000-8000-00805f9b34fb",
                characteristics = listOf(
                    BleCharDescriptor("aaaaaaab-0000-1000-8000-00805f9b34fb", hasNotify = true),
                ),
            ),
            BleServiceDescriptor(
                uuid = "bbbbbbbb-0000-1000-8000-00805f9b34fb",
                characteristics = listOf(
                    BleCharDescriptor("bbbbbbbc-0000-1000-8000-00805f9b34fb", hasWriteNoResponse = true),
                ),
            ),
        )

        val selected = BleObdProfileSelector.selectUartProfile(splitServices)
        assertNotNull(selected)
        assertEquals("cross-service-fallback", selected!!.strategy)
        assertEquals("aaaaaaaa-0000-1000-8000-00805f9b34fb", selected.rxServiceUuid)
        assertEquals("bbbbbbbb-0000-1000-8000-00805f9b34fb", selected.txServiceUuid)

        val incomplete = listOf(
            BleServiceDescriptor(
                uuid = "00001800-0000-1000-8000-00805f9b34fb",
                characteristics = listOf(BleCharDescriptor("00002a00-0000-1000-8000-00805f9b34fb")),
            ),
        )
        assertNull(BleObdProfileSelector.selectUartProfile(incomplete))
    }

    @Test
    fun `recognizes OBD BLE likely names and advertised UUIDs`() {
        assertTrue(BleObdProfileSelector.isObdBleLikely("IOS-Vlink", emptyList()))
        assertTrue(BleObdProfileSelector.isObdBleLikely("Vgate iCar Pro BLE", emptyList()))
        assertTrue(BleObdProfileSelector.isObdBleLikely("KONNWEI KW903", emptyList()))
        assertTrue(BleObdProfileSelector.isObdBleLikely("", listOf("18f0")))
        assertTrue(BleObdProfileSelector.isObdBleLikely("Scanner", listOf("0000fff0-0000-1000-8000-00805f9b34fb")))
        assertFalse(BleObdProfileSelector.isObdBleLikely("Xiaomi Buds 5", listOf("0000180f-0000-1000-8000-00805f9b34fb")))
    }
}
