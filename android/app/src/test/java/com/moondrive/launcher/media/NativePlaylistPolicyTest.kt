package com.moondrive.launcher.media

import org.junit.Assert.*
import org.junit.Test
import java.io.ByteArrayInputStream

class NativePlaylistPolicyTest {
    @Test fun relativePlaylistOnly() {
        val tracks=mapOf("Disc/a.mp3" to "a","Disc/B.mp3" to "b")
        assertEquals(listOf("b","a"),NativePlaylistPolicy.orderedPaths("#EXTM3U\nB.mp3\n./a.mp3\nB.mp3\n../secret.mp3\nhttps://example.invalid/music", "Disc",tracks))
        assertNull(NativePlaylistPolicy.relativePath("C:\\music.mp3"))
        assertNull(NativePlaylistPolicy.relativePath("/etc/passwd"))
    }
    @Test fun boundedUnsynchronisedLyricsFrame() {
        val content=byteArrayOf(3,'e'.code.toByte(),'n'.code.toByte(),'g'.code.toByte(),0)+ "local test".toByteArray()
        val frame="USLT".toByteArray()+byteArrayOf(0,0,0,content.size.toByte(),0,0)+content
        val header="ID3".toByteArray()+byteArrayOf(3,0,0,0,0,0,frame.size.toByte())
        assertEquals("local test",EmbeddedLyrics.read(ByteArrayInputStream(header+frame)))
        assertNull(EmbeddedLyrics.read(ByteArrayInputStream("not a tag".toByteArray())))
    }
}
