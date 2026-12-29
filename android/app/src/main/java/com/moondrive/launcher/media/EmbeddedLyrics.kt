package com.moondrive.launcher.media

import java.io.InputStream
import java.nio.charset.Charset

/** Reads only bounded ID3v2.3/v2.4 USLT frames from the user's own file. */
internal object EmbeddedLyrics {
    private fun readExact(input: InputStream, n: Int): ByteArray? {
        if (n < 0 || n > 2*1024*1024) return null
        val result=ByteArray(n);var offset=0
        while(offset<n){val r=input.read(result,offset,n-offset);if(r<=0)return null;offset+=r}
        return result
    }
    private fun size(b:ByteArray, at:Int, sync:Boolean):Int {
        var v=0
        for(i in 0..3){val x=b[at+i].toInt() and 255;if(sync&&x>127)return -1;v=(v shl (if(sync) 7 else 8)) or x}
        return v
    }
    fun read(input: InputStream): String? {
        val header=readExact(input,10)?:return null
        val version=header[3].toInt() and 255
        if(String(header,0,3,Charsets.ISO_8859_1)!="ID3"||version !in 3..4||header[5].toInt()!=0)return null
        val body=readExact(input,size(header,6,true))?:return null
        var at=0
        while(at+10<=body.size){
            val name=String(body,at,4,Charsets.ISO_8859_1)
            if(!name.matches(Regex("[A-Z0-9]{4}")))break
            val len=size(body,at+4,version==4)
            if(len<0||len>body.size-at-10)break
            val flags=body[at+9].toInt() and 255
            if(name=="USLT"&&flags==0&&len in 5..65536){
                val start=at+10;val enc=body[start].toInt() and 255
                val wide=enc==1||enc==2
                val charset:Charset=when(enc){0->Charsets.ISO_8859_1;1->Charsets.UTF_16;2->Charsets.UTF_16BE;3->Charsets.UTF_8;else->return null}
                var pos=start+4
                while(pos+(if(wide) 1 else 0)<start+len){
                    if(body[pos].toInt()==0&&(!wide||body[pos+1].toInt()==0)){
                        val textStart=pos+(if(wide) 2 else 1)
                        return String(body,textStart,start+len-textStart,charset).replace("\u0000","").trim().take(16000).takeIf{it.isNotEmpty()}
                    }
                    pos+=if(wide) 2 else 1
                }
            }
            at+=10+len
        }
        return null
    }
}
