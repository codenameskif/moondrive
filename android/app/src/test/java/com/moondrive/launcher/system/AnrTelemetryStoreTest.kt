package com.moondrive.launcher.system

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AnrTelemetryStoreTest {
    @Test
    fun acceptsOnlyValidHttpsTelemetryEndpoints() {
        assertTrue(AnrTelemetryStore.isValidHttpsEndpoint("https://telemetry.example.com/anr"))
        assertTrue(AnrTelemetryStore.isValidHttpsEndpoint("  https://api.moondrive.io:8443/v1/anr?env=prod  "))

        assertFalse(AnrTelemetryStore.isValidHttpsEndpoint(null))
        assertFalse(AnrTelemetryStore.isValidHttpsEndpoint(""))
        assertFalse(AnrTelemetryStore.isValidHttpsEndpoint("   "))
        assertFalse(AnrTelemetryStore.isValidHttpsEndpoint("http://telemetry.example.com/anr"))
        assertFalse(AnrTelemetryStore.isValidHttpsEndpoint("ftp://telemetry.example.com/anr"))
        assertFalse(AnrTelemetryStore.isValidHttpsEndpoint("javascript:alert(1)"))
        assertFalse(AnrTelemetryStore.isValidHttpsEndpoint("https://"))
    }

    @Test
    fun formatsIsoUtcTimestamp() {
        val iso = AnrTelemetryStore.formatIsoUtc(1700000000000L)
        assertTrue(iso.startsWith("2023-11-14T22:13:20"))
        assertTrue(iso.endsWith("Z"))
    }
}
