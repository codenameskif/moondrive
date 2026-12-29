package com.moondrive.launcher.system

import org.junit.Assert.*
import org.junit.Test

class ApkCompatibilityPolicyTest {
    private fun check(code: Long = 24, version: String? = "1.8.0", minSdk: Int? = 23,
        certs: Set<String> = setOf("a"), pkg: String? = "moon") =
        ApkCompatibilityPolicy.rejection("moon", pkg, 23, code, "v1.8.0", version,
            minSdk, 23, setOf("a"), certs)

    @Test fun validatesNativeLibraryAbi() {
        assertTrue(ApkCompatibilityPolicy.abiCompatible(emptySet(),setOf("armeabi-v7a")))
        assertTrue(ApkCompatibilityPolicy.abiCompatible(setOf("arm64-v8a","armeabi-v7a"),setOf("armeabi-v7a")))
        assertFalse(ApkCompatibilityPolicy.abiCompatible(setOf("arm64-v8a"),setOf("armeabi-v7a")))
    }
    @Test fun allowsSignedUpgrade() { assertNull(check()) }
    @Test fun deniesDowngradeAndReinstall() {
        assertEquals("APK_VERSION_NOT_NEWER", check(code = 22))
        assertEquals("APK_VERSION_NOT_NEWER", check(code = 23))
    }
    @Test fun deniesIncompatibleMetadataAndSigner() {
        assertEquals("APK_VERSION_MISMATCH", check(version = "1.9.0"))
        assertEquals("APK_ANDROID_INCOMPATIBLE", check(minSdk = 24))
        assertEquals("APK_PACKAGE_MISMATCH", check(pkg = "other"))
        assertEquals("APK_SIGNATURE_UNAVAILABLE", check(certs = emptySet()))
        assertEquals("SIGNATURE_MISMATCH", check(certs = setOf("a", "b")))
    }
}
