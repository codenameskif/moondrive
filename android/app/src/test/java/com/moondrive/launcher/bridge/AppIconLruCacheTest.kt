package com.moondrive.launcher.bridge

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class AppIconLruCacheTest {
    @Test
    fun evictsLeastRecentlyUsedWhenExceedingLimit() {
        val cache = AppIconLruCache(maxEntries = 150)
        for (i in 1..200) {
            cache["com.example.app$i"] = "data:image/png;base64,icon$i"
        }

        assertEquals(150, cache.size())
        assertNull(cache["com.example.app1"])
        assertNull(cache["com.example.app50"])
        assertEquals("data:image/png;base64,icon51", cache["com.example.app51"])
        assertEquals("data:image/png;base64,icon200", cache["com.example.app200"])
        assertEquals(50L, cache.stats().evictions)
    }

    @Test
    fun accessPromotesEntryAndPreventsEviction() {
        val cache = AppIconLruCache(maxEntries = 3)
        cache["pkg.a"] = "a"
        cache["pkg.b"] = "b"
        cache["pkg.c"] = "c"

        // Touch pkg.a so pkg.b becomes the least recently used
        assertEquals("a", cache["pkg.a"])
        cache["pkg.d"] = "d"

        assertEquals("a", cache["pkg.a"])
        assertNull(cache["pkg.b"])
        assertEquals("c", cache["pkg.c"])
        assertEquals("d", cache["pkg.d"])
    }

    @Test
    fun trimToSizeAndClearRespectLowMemoryCleanup() {
        val cache = AppIconLruCache(maxEntries = 150)
        for (i in 1..100) {
            cache["pkg.$i"] = "val$i"
        }

        val trimmed = cache.trimToSize(40)
        assertEquals(60, trimmed)
        assertEquals(40, cache.size())
        assertNull(cache["pkg.1"])
        assertEquals("val100", cache["pkg.100"])

        val cleared = cache.clear()
        assertEquals(40, cleared)
        assertEquals(0, cache.size())
    }
}
