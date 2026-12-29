package com.moondrive.launcher.media

import java.io.InputStream
import kotlin.math.pow

/** Optional ReplayGain tag, never amplify a user's audio or infer loudness from a waveform.
 * Unrecognised, missing, unsynchronised or malformed metadata is unity gain. */
internal object TrackGain {
    fun attenuation(raw: String?): Float {
        val value=raw?.trim()?.removeSuffix("dB")?.removeSuffix("db")?.trim()?.toDoubleOrNull() ?: return 1f
        if(!value.isFinite() || value < -60 || value > 60) return 1f
        return 10.0.pow(value.coerceIn(-12.0,0.0)/20.0).toFloat()
    }
    private fun size(bytes: ByteArray, pos: Int, sync: Boolean): Int {
        var result=0L
        for(i in 0..3){
            val b=bytes[pos+i].toInt() and 255
            if(sync&&b>127)return -1
            result=(result shl (if(sync)7 else 8)) or b.toLong()
        }
        return if(result<=2*1024*1024)result.toInt() else -1
    }
    private fun read(input:InputStream,n:Int):ByteArray?{
        if(n<0||n>2*1024*1024)return null
        val out=ByteArray(n);var pos=0
        while(pos<n){val r=input.read(out,pos,n-pos);if(r<=0)return null;pos+=r}
        return out
    }
    fun fromId3(input:InputStream):Float {
        val header=read(input,10)?:return 1f
        val version=header[3].toInt() and 255
        if(String(header,0,3,Charsets.ISO_8859_1)!="ID3"||version !in 3..4||header[5].toInt()!=0)return 1f
        val body=read(input,size(header,6,true))?:return 1f
        var pos=0
        while(pos+10<=body.size){
            val name=String(body,pos,4,Charsets.ISO_8859_1)
            if(!name.matches(Regex("[A-Z0-9]{4}")))break
            val len=size(body,pos+4,version==4)
            if(len<0||len>body.size-pos-10)break
            if(name=="TXXX"&&len in 2..4096&&body[pos+8].toInt()==0&&body[pos+9].toInt()==0){
                val start=pos+10
                val charset=when(body[start].toInt()){0->Charsets.ISO_8859_1;1->Charsets.UTF_16;2->Charsets.UTF_16BE;3->Charsets.UTF_8;else->null}
                if(charset!=null){
                    val text=String(body,start+1,len-1,charset)
                    val parts=text.split('\u0000',limit=2)
                    if(parts.size==2&&parts[0].trim().equals("REPLAYGAIN_TRACK_GAIN",true))return attenuation(parts[1].replace("\u0000","").trim())
                }
            }
            pos+=10+len
        }
        return 1f
    }
}
