package com.moondrive.launcher.bridge

/**
 * Потокобезопасный LRU-кэш base64-иконок установленных приложений.
 * Ограничивает число хранимых data-URL и позволяет сбрасывать/подрезать кэш
 * при нехватке памяти на головном устройстве.
 */
class AppIconLruCache(
    val maxEntries: Int = DEFAULT_MAX_ENTRIES,
) {
    data class CacheStats(
        val size: Int,
        val maxEntries: Int,
        val hits: Long,
        val misses: Long,
        val evictions: Long,
    )

    private val lock = Any()
    private var hits = 0L
    private var misses = 0L
    private var evictions = 0L

    private val map = object : LinkedHashMap<String, String>(
        16,
        0.75f,
        true,
    ) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, String>?): Boolean {
            val shouldEvict = size > maxEntries.coerceAtLeast(1)
            if (shouldEvict) {
                evictions += 1L
            }
            return shouldEvict
        }
    }

    operator fun get(key: String): String? {
        synchronized(lock) {
            val value = map[key]
            if (value != null) {
                hits += 1L
            } else {
                misses += 1L
            }
            return value
        }
    }

    operator fun set(key: String, value: String) {
        put(key, value)
    }

    fun put(key: String, value: String): String? {
        synchronized(lock) {
            return map.put(key, value)
        }
    }

    fun remove(key: String): String? {
        synchronized(lock) {
            return map.remove(key)
        }
    }

    fun trimToSize(targetMaxEntries: Int): Int {
        val safeTarget = targetMaxEntries.coerceAtLeast(0)
        synchronized(lock) {
            if (map.size <= safeTarget) return 0
            var removed = 0
            val iterator = map.entries.iterator()
            while (map.size > safeTarget && iterator.hasNext()) {
                iterator.next()
                iterator.remove()
                removed += 1
            }
            evictions += removed.toLong()
            return removed
        }
    }

    fun clear(): Int {
        synchronized(lock) {
            val prevSize = map.size
            map.clear()
            return prevSize
        }
    }

    fun size(): Int {
        synchronized(lock) {
            return map.size
        }
    }

    fun stats(): CacheStats {
        synchronized(lock) {
            return CacheStats(
                size = map.size,
                maxEntries = maxEntries,
                hits = hits,
                misses = misses,
                evictions = evictions,
            )
        }
    }

    companion object {
        const val DEFAULT_MAX_ENTRIES = 150
        const val LOW_MEMORY_TRIM_ENTRIES = 50
    }
}
