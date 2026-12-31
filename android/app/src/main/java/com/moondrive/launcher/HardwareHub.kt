package com.moondrive.launcher

import android.app.Activity
import android.app.AlertDialog
import android.app.PendingIntent
import android.content.*
import android.hardware.usb.*
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.text.InputType
import android.widget.EditText
import androidx.core.content.ContextCompat
import com.moondrive.launcher.bridge.NativeEventDispatcher
import org.json.JSONObject
import java.util.UUID
import java.util.concurrent.Executors

/** Receive-only peripherals. No CAN initialization, transmit, loopback or bitrate API. */
class HardwareHub(private val host: Activity, private val events: NativeEventDispatcher) {
    @Volatile private var bodyIds: Set<String> = emptySet()
    fun setBodyIds(data: String) {
        bodyIds = runCatching {
            val ids = org.json.JSONArray(data)
            val valid = Regex("(?:[0-7][0-9A-F]{2}|[01][0-9A-F]{7})")
            (0 until minOf(17, ids.length())).map { ids.optString(it) }.filter { valid.matches(it) }.toSet()
        }.getOrDefault(emptySet())
    }
    companion object {
        private const val PREF = "connected-hardware"
        private const val INPUT = "com.moondrive.launcher.TRIGGER"
        private const val OUTPUT = "com.moondrive.launcher.EVENT"
        private val tools = setOf("net.dinglisch.android.taskerm","com.arlosoft.macrodroid","com.llamalab.automate")
        private fun key(d: UsbDevice) = "usb-${d.vendorId}-${d.productId}"
        fun reserved(ctx: Context, d: UsbDevice): Boolean {
            if (ctx.getSharedPreferences(PREF, Context.MODE_PRIVATE).contains(key(d))) return true
            val label = runCatching { d.productName }.getOrNull().orEmpty()
            return d.vendorId == 0x1d50 && d.productId == 0x606f ||
                Regex("CANable|SLCAN|CANtact|CAN bus|TPMS|GPS|GNSS|NMEA", RegexOption.IGNORE_CASE).containsMatchIn(label)
        }
        fun signal(ctx:Context, pkg:String, name:String):Boolean {
            if (pkg !in tools || !Regex("[a-zA-Z0-9_-]{1,48}").matches(name)) return false
            return runCatching { ctx.sendBroadcast(Intent(OUTPUT).setPackage(pkg).putExtra("event",name)); true }.getOrDefault(false)
        }
    }
    private val usb = host.getSystemService(Context.USB_SERVICE) as? UsbManager
    private val prefs = host.getSharedPreferences(PREF,Context.MODE_PRIVATE)
    private val main = Handler(Looper.getMainLooper())
    private val io = Executors.newFixedThreadPool(4)
    private val workers = mutableMapOf<String,Reader>()
    private val asked = mutableSetOf<String>()
    private var live = false
    private var registered = false
    private var last = -10000L
    private val receiver = object: BroadcastReceiver(){
        override fun onReceive(context: Context, intent: Intent) {
            if (!live || intent.action != INPUT) return
            val token = prefs.getString("key",null) ?: return
            val name = runCatching {
                if (intent.getStringExtra("token") != token) return
                intent.getStringExtra("event")
            }.getOrNull() ?: return
            val now = SystemClock.elapsedRealtime()
            if (now-last < 2000 || !Regex("[a-zA-Z0-9_-]{1,48}").matches(name)) return
            last=now
            events.dispatch("moondrive:trigger",JSONObject().put("event",name))
        }
    }
    private fun register(){
        if (registered) { host.unregisterReceiver(receiver); registered=false }
        if (live && prefs.contains("key")) {
            ContextCompat.registerReceiver(host,receiver,IntentFilter(INPUT),ContextCompat.RECEIVER_EXPORTED)
            registered=true
        }
    }
    fun configure(){
        if(host.isFinishing || host.isDestroyed) return
        val devices=usb?.deviceList?.values?.filter { dataPort(it)!=null }.orEmpty()
        val entries=devices.map { key(it)+" · "+prefs.getString(key(it),"—") }+
            listOf("Tasker / MacroDroid / Automate","USB · Reset")
        AlertDialog.Builder(host).setTitle("MoonDrive").setItems(entries.toTypedArray()){ _,index ->
            if(index==devices.size) {
                val secret=prefs.getString("key",null) ?: UUID.randomUUID().toString()
                val field=EditText(host).apply { setText(secret); inputType=InputType.TYPE_CLASS_TEXT; setSingleLine(true); keyListener=null;setTextIsSelectable(true) }
                AlertDialog.Builder(host).setTitle(INPUT).setView(field)
                    .setPositiveButton("ON"){_,_->prefs.edit().putString("key",secret).apply();register()}
                    .setNegativeButton("OFF"){_,_->prefs.edit().remove("key").apply();register()}.show()
            } else if(index>devices.size) {
                val edit=prefs.edit()
                prefs.all.keys.filter{it.startsWith("usb-")}.forEach{edit.remove(it)}
                edit.apply();restart()
            } else {
                val d=devices[index]
                val modes=arrayOf("OFF","NMEA 4800","NMEA 9600","NMEA 38400","NMEA 115200","SLCAN RX","TPMS ASCII","SENSOR ASCII","55AA 9600","55AA 19200","55AA 38400","55AA 115200")
                AlertDialog.Builder(host).setTitle(key(d)).setItems(modes){_,i->
                    if(modes[i].startsWith("55AA")){
                        val ids=EditText(host).apply { hint="FL,FR,RL,RR · 0–255";setSingleLine(true) }
                        AlertDialog.Builder(host).setTitle("55AA · ID").setView(ids)
                            .setPositiveButton(android.R.string.ok){_,_->
                                val parts=ids.text.toString().split(",").map{it.trim().toIntOrNull()?:-1}
                                if(parts.size==4 && parts.distinct().size==4 && parts.all {it in 0..255}){
                                    prefs.edit().putString(key(d),modes[i]+":"+parts.joinToString(",")).apply()
                                    asked.remove(d.deviceName);restart()
                                }else main.post { configure() }
                            }.setNegativeButton(android.R.string.cancel,null).show()
                    }else{
                        val edit=prefs.edit()
                        if(i==0)edit.remove(key(d)) else edit.putString(key(d),modes[i])
                        edit.apply();asked.remove(d.deviceName);restart()
                    }
                }.show()
            }
        }.show()
    }
    private fun restart(){setActive(false);setActive(true)}
    fun setActive(active:Boolean){
        if(live==active)return
        live=active
        register()
        main.removeCallbacks(scan)
        if(active)main.post(scan) else {
            workers.values.forEach { it.stop=true }
            workers.clear()
        }
    }
    fun close(){setActive(false);io.shutdownNow()}
    private fun dataPort(d:UsbDevice):Pair<UsbInterface,UsbEndpoint>? {
        for(i in 0 until d.interfaceCount){
            val port=d.getInterface(i)
            if(port.interfaceClass !in listOf(UsbConstants.USB_CLASS_CDC_DATA,UsbConstants.USB_CLASS_VENDOR_SPEC))continue
            for(j in 0 until port.endpointCount){
                val ep=port.getEndpoint(j)
                if(ep.type==UsbConstants.USB_ENDPOINT_XFER_BULK && ep.direction==UsbConstants.USB_DIR_IN)return port to ep
            }
        }
        return null
    }
    private val scan=object:Runnable{
        override fun run(){
            if(!live)return
            runCatching { discover() }
            main.postDelayed(this,3000)
        }
    }
    private fun discover(){
        val manager=usb?:return
        val all=manager.deviceList
        asked.retainAll(all.keys)
        val storage=all.values.any { d->(0 until d.interfaceCount).any { d.getInterface(it).interfaceClass==UsbConstants.USB_CLASS_MASS_STORAGE } }
        events.dispatch("moondrive:storage",JSONObject().put("connected",storage))
        for((id,reader) in workers.toMap())if(all[id]?.deviceId!=reader.device.deviceId || reader.stop){
            reader.stop=true;workers.remove(id)
            events.dispatch("moondrive:usb",JSONObject().put("mode",reader.mode).put("lost",true))
        }
        val devices = JSONObject()
        for ((id,d) in all) {
            val mode = prefs.getString(key(d),null)?.substringBefore(":") ?: continue
            val state = when {
                !manager.hasPermission(d) -> "permission"
                all.values.count { key(it)==key(d) } != 1 -> "conflict"
                dataPort(d)==null -> "protocol"
                workers[id]?.portReady==true -> "waiting"
                else -> "connecting"
            }
            devices.put(mode,state)
        }
        events.dispatch("md-ports",devices)
        for((id,d) in all){
            val mode=prefs.getString(key(d),null)?:continue
            if(workers.size>=4 || workers.containsKey(id) || all.values.count{key(it)==key(d)}!=1)continue
            if(!manager.hasPermission(d)){
                if(asked.add(id)){
                    val callback=Intent("com.moondrive.launcher.USB_READ").setPackage(host.packageName)
                    manager.requestPermission(d,PendingIntent.getBroadcast(host,d.deviceId,callback,PendingIntent.FLAG_IMMUTABLE))
                    break
                }
                continue
            }
            val reader=Reader(d,mode)
            workers[id]=reader
            io.execute(reader)
        }
    }
    private inner class Reader(val device:UsbDevice,val mode:String):Runnable {
        @Volatile var stop=false
        @Volatile var portReady=false
        override fun run(){
            try{
                if(stop)return
                val (port,ep)=dataPort(device)?:return
                val c=usb?.openDevice(device)?:return
                try {
                    if(!c.claimInterface(port,false))return
                    portReady=true
                    if((mode.startsWith("NMEA") || mode.startsWith("55AA")) && port.interfaceClass==UsbConstants.USB_CLASS_CDC_DATA){
                        val control=(0 until device.interfaceCount).map{device.getInterface(it)}.firstOrNull{it.interfaceClass==UsbConstants.USB_CLASS_COMM}
                        if(control!=null){
                            val baud=mode.substringAfter(" ").substringBefore(":").toInt()
                            val coding=byteArrayOf(baud.toByte(),(baud shr 8).toByte(),(baud shr 16).toByte(),0,0,0,8)
                            c.controlTransfer(0x21,0x20,0,control.id,coding,7,500)
                        }
                    }
                    val binary=if(mode.startsWith("55AA")) TpmsPacket(mode.substringAfter(":").split(",").map{it.toInt()}) else null
                    val data=ByteArray(1024)
                    val line=StringBuilder()
                    var bad=false
                    var sent=0L
                    val lastBody = mutableMapOf<String, Long>()
                    var window=0L
                    var received=0
                    var lastRead=SystemClock.elapsedRealtime()
                    while(!stop && SystemClock.elapsedRealtime()-lastRead<30000){
                        val count=c.bulkTransfer(ep,data,data.size,500)
                        if(count<=0){Thread.sleep(25);continue}
                        lastRead=SystemClock.elapsedRealtime()
                        if(lastRead-window>=1000){window=lastRead;received=0}
                        for(i in 0 until count){
                            val b=data[i].toInt()
                            if(binary!=null){
                                val decoded=binary.accept(b)?:continue
                                if(!stop && received<12){
                                    events.dispatch("moondrive:usb",JSONObject().put("mode","TPMS ASCII").put("line",decoded).put("at",System.currentTimeMillis()))
                                    received++
                                }
                                continue
                            }
                            if(b==10 || b==13){
                                if (!bad && !stop && mode=="SLCAN RX" && bodyIds.isNotEmpty() && line.length>=5) {
                                    val n = when(line[0]) { 't' -> 3; 'T' -> 8; else -> 0 }
                                    if (n>0 && line.length>=n+2) {
                                        val id=line.substring(1,n+1).uppercase()
                                        if (id in bodyIds && lastRead-(lastBody[id] ?: -250L)>=250L) {
                                            lastBody.keys.retainAll(bodyIds)
                                            lastBody[id]=lastRead
                                            events.dispatch("moondrive:body-can",JSONObject().put("line",line.toString()).put("at",System.currentTimeMillis()))
                                        }
                                    }
                                }
                                if(!bad && received<24 && line.isNotEmpty() && !stop && (mode!="SLCAN RX" || lastRead-sent>=200)){
                                    events.dispatch("moondrive:usb",JSONObject().put("mode",mode).put("line",line.toString()).put("at",System.currentTimeMillis()))
                                    received++;sent=lastRead
                                }
                                bad=false;line.setLength(0)
                            }else if(b in 32..126 && line.length<128)line.append(b.toChar()) else bad=true
                        }
                    }
                }finally{c.close()}
            }catch(_:Exception){ /* disconnected or permission revoked */ }
            finally{stop=true}
        }
    }
}
