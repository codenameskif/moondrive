package com.moondrive.launcher.media

import java.util.Locale

/** Local playlist lines only; no network, absolute paths, traversal or ungranted documents. */
internal object NativePlaylistPolicy {
    fun relativePath(line: String): String? {
        val value = line.trim().removePrefix("\uFEFF").trim().replace('\\', '/')
        if (value.isEmpty() || value.startsWith("#") || value.startsWith("/") || ':' in value || value.length > 1000 || value.any { it.code < 32 }) return null
        val parts = value.split('/').filter { it != "." && it.isNotEmpty() }
        if (parts.isEmpty() || parts.any { it == ".." }) return null
        return parts.joinToString("/")
    }
    fun orderedPaths(content: String, directory: String, paths: Map<String,String>): List<String> {
        val exact = paths
        val folded = paths.entries.groupBy { it.key.lowercase(Locale.ROOT) }
        val out = LinkedHashSet<String>()
        content.lineSequence().take(10000).forEach { line ->
            val ref = relativePath(line) ?: return@forEach
            val key = if (directory.isEmpty()) ref else "$directory/$ref"
            val match = exact[key] ?: folded[key.lowercase(Locale.ROOT)]?.singleOrNull()?.value
            if (match != null) out.add(match)
        }
        return out.toList()
    }
}
