package com.moondrive.launcher.media

internal object MusicRefreshPolicy {
    /** Providers with unknown timestamps/sizes cannot establish that a file is unchanged. */
    fun reusable(oldModified: Long, modified: Long, oldSize: Long, size: Long, oldName: String, name: String, indexed: Boolean): Boolean =
        indexed && oldModified > 0 && modified == oldModified && size >= 0 && oldSize == size && oldName == name

    /** Android external-storage SAF document IDs begin with the volume identifier.
     * Unknown providers are not claimed to be associated with a particular volume. */
    fun sameVolume(documentId: String?, path: String?): Boolean? {
        val volume = documentId?.substringBefore(':', "")?.takeIf { it.isNotBlank() } ?: return null
        val parts = path?.split('/')?.filter { it.isNotBlank() } ?: return null
        if (parts.isEmpty()) return null
        if (volume.equals("primary", true)) return parts.any { it.equals("emulated", true) || it.equals("primary", true) }
        return parts.any { it.equals(volume, true) }
    }
}
