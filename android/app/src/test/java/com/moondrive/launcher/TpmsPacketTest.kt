package com.moondrive.launcher

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class TpmsPacketTest {
    @Test fun validAndDamagedFrames(){
        val decoder=TpmsPacket(listOf(9,3,12,7))
        val body=listOf(85,170,8,3,32,68,0)
        val checksum=body.fold(0){a,b->a xor b}
        body.forEach { assertNull(decoder.accept(it)) }
        assertNull(decoder.accept(checksum xor 1))
        body.forEach { assertNull(decoder.accept(it)) }
        assertEquals("TPMS,FR,2.206,20.0",decoder.accept(checksum))
    }
}
