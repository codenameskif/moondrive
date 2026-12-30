package com.moondrive.launcher

/** 55 AA 08, one-byte id, PSI, degrees F, reserved, XOR of bytes 0..6. */
internal class TpmsPacket(private val ids: List<Int>) {
    private val packet=IntArray(8)
    private var count=0
    fun accept(byte:Int):String? {
        val b=byte and 255
        if ((count==0 && b!=0x55)||(count==1 && b!=0xaa)||(count==2 && b!=8)){
            count=if(b==0x55)1 else 0
            return null
        }
        packet[count++]=b
        if(count<8)return null
        count=0
        if(packet.fold(0){check,v->check xor v}!=0)return null
        if(ids.size!=4 || ids.distinct().size!=4)return null
        val wheel=listOf("FL","FR","RL","RR").getOrNull(ids.indexOf(packet[3]))?:return null
        val bar=packet[4]*0.0689475729
        val temp=(packet[5]-32)*5.0/9
        if(bar>10)return null
        return String.format(java.util.Locale.US,"TPMS,%s,%.3f,%.1f",wheel,bar,temp)
    }
}
