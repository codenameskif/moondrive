package com.moondrive.launcher.media

import org.junit.Assert.*
import org.junit.Test
import java.io.ByteArrayInputStream

class MusicRefreshPolicyTest {
    @Test fun unchangedFileRequiresKnownFingerprint() {
        assertTrue(MusicRefreshPolicy.reusable(900,900,1000,1000,"a","a",true))
        assertFalse(MusicRefreshPolicy.reusable(900,900,1000,1001,"a","a",true))
        assertFalse(MusicRefreshPolicy.reusable(0,0,1000,1000,"a","a",true))
        assertFalse(MusicRefreshPolicy.reusable(900,900,1000,1000,"a","a",false))
    }
    @Test fun ejectOnlyIdentifiedVolume() {
        assertEquals(true,MusicRefreshPolicy.sameVolume("ABCD-1234:Music/song.mp3","/storage/ABCD-1234"))
        assertEquals(false,MusicRefreshPolicy.sameVolume("ABCD-1234:Music/song.mp3","/storage/0000-9999"))
        assertNull(MusicRefreshPolicy.sameVolume(null,"/storage/ABCD-1234"))
    }
    @Test fun replayGainAttenuatesOnlyAndRejectsBadTag() {
        assertEquals(1f,TrackGain.attenuation("+5 dB"),.001f)
        assertEquals(.501f,TrackGain.attenuation("-6 dB"),.005f)
        assertEquals(.251f,TrackGain.attenuation("-30 dB"),.005f)
        assertEquals(1f,TrackGain.attenuation("NaN"),.001f)
        assertEquals(1f,TrackGain.fromId3(ByteArrayInputStream(byteArrayOf(0,1))),.001f)
    }
    @Test fun replayGainReadsBoundedId3TextFrame() {
        val data=byteArrayOf(3)+"REPLAYGAIN_TRACK_GAIN\u0000-6.0 dB".toByteArray(Charsets.UTF_8)
        val frame="TXXX".toByteArray()+byteArrayOf(0,0,0,data.size.toByte(),0,0)+data
        val tag="ID3".toByteArray()+byteArrayOf(3,0,0,0,0,0,frame.size.toByte())+frame
        assertEquals(.501f,TrackGain.fromId3(ByteArrayInputStream(tag)),.005f)
    }
}
