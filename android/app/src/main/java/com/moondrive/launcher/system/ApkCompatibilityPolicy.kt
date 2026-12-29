package com.moondrive.launcher.system

/** Archive metadata must independently satisfy upgrade and signing policy. Android's
 * PackageInstaller performs the final platform signature verification. */
internal object ApkCompatibilityPolicy {
    fun abiCompatible(available: Set<String>, supported: Set<String>): Boolean = available.isEmpty() || available.any { it in supported }

    fun rejection(
        expectedPackage: String, actualPackage: String?, installedCode: Long, archiveCode: Long,
        expectedVersion: String?, actualVersion: String?, minSdk: Int?, sdk: Int,
        installedSigners: Set<String>, archiveSigners: Set<String>,
    ): String? {
        if (actualPackage != expectedPackage) return "APK_PACKAGE_MISMATCH"
        if (minSdk != null && minSdk > sdk) return "APK_ANDROID_INCOMPATIBLE"
        if (archiveCode <= installedCode) return "APK_VERSION_NOT_NEWER"
        val version = expectedVersion?.removePrefix("v")?.takeUnless { it == "latest" || it.isBlank() }
        if (version != null && actualVersion?.removePrefix("v") != version) return "APK_VERSION_MISMATCH"
        if (installedSigners.isEmpty() || archiveSigners.isEmpty()) return "APK_SIGNATURE_UNAVAILABLE"
        // Conservative: do not accept a partial intersection or an unverifiable signing lineage.
        if (installedSigners != archiveSigners) return "SIGNATURE_MISMATCH"
        return null
    }
}
