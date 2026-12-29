package com.moondrive.launcher.media

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaMetadata
import android.media.MediaMetadataRetriever
import android.media.MediaPlayer
import android.media.audiofx.Equalizer
import android.media.audiofx.Visualizer
import android.content.pm.PackageManager
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.SystemClock
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.util.concurrent.Executors
import kotlin.math.abs

/** Activity-scoped native audio. No foreground service or cold-boot autoplay.
 * All MediaPlayer operations are serialised; UI receives authoritative playback state. */
@Suppress("DEPRECATION")
class NativeMusicPlayer(context: Context, private val library: NativeMusicLibrary, private val changed: () -> Unit) {
    private val app = context.applicationContext
    private val audio = app.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    private val thread = HandlerThread("MoonDriveMusic").apply { start() }
    private val handler = Handler(thread.looper)
    private val metadataWorker = Executors.newSingleThreadExecutor()
    private var metadataTask: java.util.concurrent.Future<*>? = null
    private val session = MediaSession(app, "MoonDriveLocalMusic")
    private val attrs = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build()
    private var player: MediaPlayer? = null
    private var equalizer: Equalizer? = null
    private var visualizer:Visualizer?=null
    private var visualizerFailed=false
    @Volatile private var visualRequestedAt=0L
    @Volatile private var visualSnapshot=""
    private val visualQueued=java.util.concurrent.atomic.AtomicBoolean(false)
    private val visualTick=object:Runnable{
        override fun run(){
            if(closed||!playing||!hostActive||SystemClock.elapsedRealtime()-visualRequestedAt>1800L){releaseVisualizer();visualQueued.set(false);return}
            captureVisualizer()
            handler.postDelayed(this,100)
        }
    }
    fun spectrum():String{
        if(closed||!keySession||app.checkSelfPermission(android.Manifest.permission.RECORD_AUDIO)!=PackageManager.PERMISSION_GRANTED)return ""
        visualRequestedAt=SystemClock.elapsedRealtime()
        if(visualQueued.compareAndSet(false,true)){
            if(!handler.post(visualTick))visualQueued.set(false)
        }
        return visualSnapshot
    }
    private fun releaseVisualizer(){
        runCatching{visualizer?.setEnabled(false)};runCatching{visualizer?.release()};visualizer=null;visualSnapshot=""
    }
    private fun captureVisualizer(){
        if(!ready||visualizerFailed||app.checkSelfPermission(android.Manifest.permission.RECORD_AUDIO)!=PackageManager.PERMISSION_GRANTED)return
        try{
            val sessionId=player?.audioSessionId?:return
            if(sessionId<=0)return
            if(visualizer==null){
                val effect=Visualizer(sessionId)
                try{
                    val range=Visualizer.getCaptureSizeRange()
                    if(effect.setCaptureSize(256.coerceIn(range[0],range[1]))!=Visualizer.SUCCESS)throw IllegalStateException("Capture size")
                    if(effect.setEnabled(true)!=Visualizer.SUCCESS)throw IllegalStateException("Visualizer unavailable");visualizer=effect
                }catch(e:Exception){runCatching{effect.release()};throw e}
            }
            val effect=visualizer?:return
            val fft=ByteArray(effect.captureSize);val wave=ByteArray(effect.captureSize)
            if(effect.getFft(fft)!=Visualizer.SUCCESS||effect.getWaveForm(wave)!=Visualizer.SUCCESS)return
            val magnitudes=ByteArray(fft.size/2)
            magnitudes[0]=kotlin.math.abs(fft[0].toInt()).coerceIn(0,255).toByte()
            for(i in 1 until magnitudes.size){val a=fft[i*2].toDouble();val b=fft[i*2+1].toDouble();magnitudes[i]=(kotlin.math.sqrt(a*a+b*b)*1.8).toInt().coerceIn(0,255).toByte()}
            visualSnapshot=Base64.encodeToString(magnitudes,Base64.NO_WRAP)+":"+Base64.encodeToString(wave,Base64.NO_WRAP)
        }catch(_:Exception){releaseVisualizer();visualizerFailed=true}
    }
    private var track: NativeMusicLibrary.Track? = null
    private var ready = false
    private var wantPlay = false
    private var playing = false
    private var armed = false
    private var pendingSeek = 0
    private var lastKnownPosition = 0
    private var repeat = true
    private var shuffle = false
    private var volume = 1f
    private var trackGain = 1f
    private var pan = 0f
    private var eq = List(5) { 0.0 }
    private var focusDuck = 1f
    private var focused = false
    private var resumeOnFocus = false
    private var resumeOnWake = false
    private var hostActive = false
    private var sleeping = false
    private var metadata: JSONObject? = null
    private var failure = false
    private var prepareTimeout: Runnable? = null
    private val artworkCache=object: LinkedHashMap<String,String>(8,.75f,true){
        override fun removeEldestEntry(eldest:MutableMap.MutableEntry<String,String>?):Boolean=size>8
    }
    private val prefs = app.getSharedPreferences("native_music_resume", Context.MODE_PRIVATE)
    private var lastCheckpoint = 0L
    private var playQueue:List<String> = try{val a=JSONArray(prefs.getString("queue","[]"));(0 until minOf(a.length(),NativeMusicLibrary.MAX_TRACKS)).map{a.optString(it)}.filter{it.startsWith("saf-")}.distinct()}catch(_:Exception){emptyList()}
    @Volatile private var keySession=false
    private var lastKeyAt=0L
    private var lastKey=0
    @Volatile private var progress = "{}"
    @Volatile private var resume = prefs.getString("last", "{}") ?: "{}"
    private var sleepAt = 0L
    private var waitingWake = false
    private var focusRequest: AudioFocusRequest? = null
    @Volatile private var closed = false
    @Volatile private var snapshot = "{}"
    private val focusListener = AudioManager.OnAudioFocusChangeListener { value ->
        handler.post {
            if (closed || !focused || !armed) return@post
            when (value) {
                AudioManager.AUDIOFOCUS_LOSS -> pauseInternal()
                AudioManager.AUDIOFOCUS_LOSS_TRANSIENT -> {
                    resumeOnFocus = playing || wantPlay
                    wantPlay = false; pausePlayer()
                }
                AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK -> { focusDuck = .25f; applyVolume() }
                AudioManager.AUDIOFOCUS_GAIN -> {
                    focusDuck = 1f; applyVolume()
                    val resume = resumeOnFocus && !sleeping
                    resumeOnFocus = false
                    if (resume) start()
                }
            }
            publish()
        }
    }
    private val tick = object : Runnable {
        override fun run() {
            if (closed || !playing) return
            publish(false)
            handler.postDelayed(this, 1000)
        }
    }
    init {
        session.setCallback(object : MediaSession.Callback() {
            override fun onPlay() { if (armed) { wantPlay = true; start() } }
            override fun onPause() { pauseInternal() }
            override fun onStop() { stop() }
            override fun onSkipToNext() { advance(1, true) }
            override fun onSkipToPrevious() { advance(-1, true) }
            override fun onSeekTo(pos: Long) { seek(pos.coerceIn(0, Int.MAX_VALUE.toLong()).toInt()) }
        }, handler)
        session.setFlags(MediaSession.FLAG_HANDLES_MEDIA_BUTTONS or MediaSession.FLAG_HANDLES_TRANSPORT_CONTROLS)
    }
    fun state(): String = snapshot
    fun progress(): String = progress
    fun resume(): String = resume
    fun resumeForSource(source:String):String = if(source=="local"||source=="usb")prefs.getString("last_"+source,"{}")?:"{}" else "{}"
    private fun post(task: () -> Unit): Boolean {
        if (closed) return false
        return handler.post { if (!closed) task() }
    }
    fun command(action: String, id: String, seconds: Double, autoPlay: Boolean): Boolean {
        if (action !in setOf("select","play","pause","stop","seek","next","prev") || !seconds.isFinite()) return false
        if (action == "select" && library.find(id) == null) return false
        return post {
            when (action) {
                "select" -> library.find(id)?.let {
                    val restoredId=runCatching{JSONObject(resume).optString("id")}.getOrDefault("")
                    if(armed||id!=restoredId||id !in playQueue){playQueue=library.queue();saveQueue()}
                    load(it, autoPlay, (seconds.coerceIn(0.0, 86400.0)*1000).toInt())
                }
                "play" -> { wantPlay = true; start() }
                "pause" -> pauseInternal()
                "stop" -> stop()
                "seek" -> seek((seconds.coerceIn(0.0, 86400.0)*1000).toInt())
                "next" -> advance(1, autoPlay)
                "prev" -> advance(-1, autoPlay)
            }
        }
    }
    fun configure(gain: Double, balance: Double, bands: String, loop: Boolean, random: Boolean): Boolean {
        if (!gain.isFinite() || !balance.isFinite() || bands.length > 200) return false
        val values = try { JSONArray(bands).let { a -> List(5) { a.optDouble(it,0.0).takeIf { n -> n.isFinite() }?.coerceIn(-12.0,12.0) ?: 0.0 } } } catch (_: Exception) { return false }
        return post {
            volume = gain.coerceIn(0.0,1.0).toFloat()
            pan = balance.coerceIn(-1.0,1.0).toFloat()
            eq = values; repeat = loop; shuffle = random
            applyVolume(); applyEqualizer()
        }
    }
    fun setHostActive(active: Boolean) { library.setHostActive(active); post {
        hostActive = active
        if(!active){releaseVisualizer();handler.removeCallbacks(visualTick);visualQueued.set(false)}
        if (active && waitingWake && !sleeping) {
            waitingWake = false
            if (SystemClock.elapsedRealtime()-sleepAt <= 15*60_000L) { wantPlay = true; start() }
        }
    } }
    fun sleep(value: Boolean, autoPause: Boolean, autoResume: Boolean) { post {
        if (sleeping == value) return@post
        sleeping = value
        if (value) {
            sleepAt = SystemClock.elapsedRealtime()
            waitingWake = false
            resumeOnWake = autoPause && (playing || wantPlay)
            if (autoPause) { pauseInternal(false); resumeOnFocus = false }
        } else {
            val resume = resumeOnWake && autoResume && armed && SystemClock.elapsedRealtime()-sleepAt <= 15*60_000L
            resumeOnWake = false
            if (resume) { if (hostActive) { wantPlay = true; start() } else waitingWake = true }
        }
    } }
    fun volumeRemoved(path:String?=null) { post {
        val current=track ?: return@post
        if(current.source!="usb")return@post
        val documentId=if(current.uri.authority=="com.android.externalstorage.documents")
            runCatching{android.provider.DocumentsContract.getDocumentId(current.uri)}.getOrNull() else null
        // Unknown volume identity: conservatively pause rather than continue reading a removed drive.
        if(MusicRefreshPolicy.sameVolume(documentId,path)==false)return@post
        pendingSeek=position(); pauseInternal(); releasePlayer(); failure=true; publish()
    } }
    fun externalPlaying() { post { if (playing || wantPlay || resumeOnWake || resumeOnFocus) pauseInternal() } }
    private fun requestFocus(): Boolean {
        if (focused) return true
        if (sleeping || !hostActive) return false
        return try {
            val result = if (Build.VERSION.SDK_INT >= 26) {
                val request = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                    .setAudioAttributes(attrs).setWillPauseWhenDucked(false).setOnAudioFocusChangeListener(focusListener, handler).build()
                focusRequest = request; audio.requestAudioFocus(request)
            } else audio.requestAudioFocus(focusListener, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN)
            focused = result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED
            focused
        } catch (_: Exception) { false }
    }
    private fun abandonFocus() {
        focused = false; focusDuck = 1f
        try {
            if (Build.VERSION.SDK_INT >= 26) focusRequest?.let { audio.abandonAudioFocusRequest(it) }
            else audio.abandonAudioFocus(focusListener)
        } catch (_: Exception) { }
        focusRequest = null
    }
    private fun start() {
        if (!armed || sleeping || (!hostActive && !focused)) { wantPlay = false; publish(); return }
        if (!ready) {
            if (player == null) track?.let { load(it, true, pendingSeek) }
            else wantPlay = true
            return
        }
        if (!requestFocus()) { wantPlay = false; playing = false; publish(); return }
        try {
            player?.start(); playing = true; wantPlay = true
            session.isActive = true
            handler.removeCallbacks(tick); handler.postDelayed(tick, 1000)
        } catch (_: Exception) { fail() }
        publish()
    }
    private fun pausePlayer() {
        if (ready && playing) runCatching { player?.pause() }
        playing = false; handler.removeCallbacks(tick);handler.removeCallbacks(visualTick);visualQueued.set(false);releaseVisualizer()
    }
    private fun pauseInternal(clearWake: Boolean = true) {
        wantPlay = false; resumeOnFocus = false
        if (clearWake) { resumeOnWake = false; waitingWake = false }
        pausePlayer(); abandonFocus(); publish()
    }
    private fun stop() {
        waitingWake = false; pauseInternal(); armed = false; session.isActive = false
        releasePlayer(); track = null; metadata = null; pendingSeek = 0; lastKnownPosition = 0; failure = false; publish()
    }
    private fun releasePlayer() {
        prepareTimeout?.let{handler.removeCallbacks(it)};prepareTimeout=null
        ready = false; playing = false
        handler.removeCallbacks(visualTick);visualQueued.set(false);releaseVisualizer();visualizerFailed=false
        metadataTask?.cancel(true); metadataTask = null
        handler.removeCallbacks(tick)
        runCatching { equalizer?.release() }; equalizer = null
        runCatching { player?.release() }; player = null
    }
    private fun fail() {
        pendingSeek = position()
        wantPlay = false; resumeOnFocus = false; resumeOnWake = false; failure = true
        releasePlayer(); abandonFocus(); publish()
    }
    private fun load(next: NativeMusicLibrary.Track, play: Boolean, offset: Int = 0) {
        checkpoint(true)
        releasePlayer(); if (!play || sleeping) abandonFocus()
        track = next; metadata = null; trackGain=1f; failure = false; armed = true; wantPlay = play
        resumeOnFocus = false; resumeOnWake = false; pendingSeek = offset; lastKnownPosition = offset
        session.isActive = false
        try {
            val mp = MediaPlayer()
            player = mp
            mp.setAudioAttributes(attrs)
            mp.setOnPreparedListener {
                if (player !== it || closed) return@setOnPreparedListener
                prepareTimeout?.let{task->handler.removeCallbacks(task)};prepareTimeout=null
                ready = true
                runCatching { equalizer = Equalizer(0,it.audioSessionId).apply { setEnabled(true) } }
                applyVolume(); applyEqualizer()
                if (pendingSeek > 0) seek(pendingSeek)
                if (wantPlay) start() else publish()
            }
            mp.setOnCompletionListener { if (player === it) { playing = false; advance(1, true, true) } }
            mp.setOnErrorListener { p, _, _ -> if (player === p) fail(); true }
            mp.setDataSource(app, next.uri)
            mp.prepareAsync()
            val timeout=Runnable{if(!closed&&player===mp&&!ready)fail()}
            prepareTimeout=timeout;handler.postDelayed(timeout,20_000L)
            publish()
            runCatching { metadataTask = metadataWorker.submit { if (!Thread.currentThread().isInterrupted) { val info = readMetadata(next); post { if (track?.id == next.id && player === mp) { metadata = info; trackGain=info.optDouble("trackGain",1.0).coerceIn(0.25,1.0).toFloat();applyVolume();publish() } } } } }
        } catch (_: Exception) { fail() }
    }
    private fun readMetadata(item: NativeMusicLibrary.Track): JSONObject {
        val json = item.publicJson()
        val retriever = MediaMetadataRetriever()
        try {
            retriever.setDataSource(app,item.uri)
            listOf("title" to MediaMetadataRetriever.METADATA_KEY_TITLE, "artist" to MediaMetadataRetriever.METADATA_KEY_ARTIST, "album" to MediaMetadataRetriever.METADATA_KEY_ALBUM,"genre" to MediaMetadataRetriever.METADATA_KEY_GENRE).forEach { (key, tag) ->
                retriever.extractMetadata(tag)?.trim()?.takeIf { it.isNotEmpty() }?.let { json.put(key,it.take(250)) }
            }
            if(item.name.endsWith(".mp3",true)){
                runCatching{app.contentResolver.openInputStream(item.uri)?.use{EmbeddedLyrics.read(it)}}.getOrNull()?.let{json.put("lyrics",it)}
                runCatching{app.contentResolver.openInputStream(item.uri)?.use{TrackGain.fromId3(it)}}.getOrNull()?.let{json.put("trackGain",it.toDouble())}
            }
            val key=item.id+":"+item.modified+":"+item.size
            val cached=if(item.modified>0&&item.size>=0)artworkCache[key] else null
            if(cached!=null){json.put("coverArtUrl",cached);return json}
            val raw = retriever.embeddedPicture
            if (raw != null && raw.size <= 4*1024*1024) {
                val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                BitmapFactory.decodeByteArray(raw,0,raw.size,opts)
                var sample = 1
                while (maxOf(opts.outWidth,opts.outHeight)/sample > 512 && sample < 1024) sample *= 2
                val bitmap = BitmapFactory.decodeByteArray(raw,0,raw.size,BitmapFactory.Options().apply { inSampleSize = sample })
                bitmap?.let { b ->
                    val out = ByteArrayOutputStream()
                    try { if (b.compress(Bitmap.CompressFormat.JPEG,75,out) && out.size() <= 160*1024) {
                        val url="data:image/jpeg;base64,"+Base64.encodeToString(out.toByteArray(),Base64.NO_WRAP)
                        json.put("coverArtUrl",url);if(item.modified>0&&item.size>=0)artworkCache[key]=url
                    } } finally { b.recycle() }
                }
            }
        } catch (_: Exception) { } finally { runCatching { retriever.release() } }
        return json
    }
    private fun position(): Int {
        if (!ready) return pendingSeek
        val value = runCatching { player?.currentPosition }.getOrNull()
        if (value != null && value >= 0) lastKnownPosition = value
        return lastKnownPosition
    }
    private fun duration(): Int = if (ready) runCatching { player?.duration ?: 0 }.getOrDefault(0).coerceAtLeast(0) else 0
    private fun seek(ms: Int) {
        pendingSeek = if (duration() > 0) ms.coerceIn(0, duration()) else ms.coerceAtLeast(0)
        lastKnownPosition = pendingSeek
        if (ready) runCatching { player?.seekTo(pendingSeek) }
        publish()
    }
    private fun advance(delta: Int, play: Boolean, completion: Boolean = false) {
        if (!armed) return
        val queue = (playQueue+library.queue()).distinct().filter{library.find(it)!=null}
        val index = queue.indexOf(track?.id ?: return)
        if (index < 0 || queue.isEmpty() || (completion && !repeat && !shuffle && index == queue.lastIndex)) { pauseInternal(); return }
        val next = if (shuffle && delta > 0 && queue.size > 1) (index + kotlin.random.Random.nextInt(1,queue.size)) % queue.size else (index + delta + queue.size) % queue.size
        library.find(queue[next])?.let { load(it, play) }
    }
    private fun saveQueue(){runCatching{prefs.edit().putString("queue",JSONArray(playQueue.take(NativeMusicLibrary.MAX_TRACKS)).toString()).apply()}}
    fun handleMediaKey(code:Int):Boolean {
        if(!keySession)return false
        return post{
            val now=SystemClock.elapsedRealtime()
            if(code==lastKey&&now-lastKeyAt<250)return@post
            lastKey=code;lastKeyAt=now
            when(code){
                android.view.KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE -> if(playing||wantPlay)pauseInternal() else {wantPlay=true;start()}
                android.view.KeyEvent.KEYCODE_MEDIA_PLAY -> {wantPlay=true;start()}
                android.view.KeyEvent.KEYCODE_MEDIA_PAUSE -> pauseInternal()
                android.view.KeyEvent.KEYCODE_MEDIA_NEXT -> advance(1,true)
                android.view.KeyEvent.KEYCODE_MEDIA_PREVIOUS -> advance(-1,true)
            }
        }
    }
    private fun applyVolume() {
        val gain = volume * focusDuck * trackGain
        runCatching { player?.setVolume(gain*(1f-maxOf(0f,pan)),gain*(1f+minOf(0f,pan))) }
    }
    private fun applyEqualizer() {
        val effect = equalizer ?: return
        runCatching {
            val freq = listOf(60,230,910,3600,14000)
            val range = effect.bandLevelRange
            for (i in 0 until effect.numberOfBands.toInt()) {
                val center = effect.getCenterFreq(i.toShort()) / 1000
                val idx = freq.indices.minByOrNull { abs(kotlin.math.ln((center.coerceAtLeast(1)).toDouble()/freq[it])) } ?: 0
                effect.setBandLevel(i.toShort(),(eq[idx]*100).toInt().coerceIn(range[0].toInt(),range[1].toInt()).toShort())
            }
        }
    }
    private fun checkpoint(force: Boolean = false) {
        val id = track?.id ?: return
        if (!ready && !failure) return
        val now = SystemClock.elapsedRealtime()
        if (!force && now-lastCheckpoint < 10_000) return
        lastCheckpoint = now
        val data = JSONObject().put("id",id).put("seconds",position()/1000.0).put("at",System.currentTimeMillis()).toString()
        resume = data
        prefs.edit().putString("last",data).putString("last_"+(track?.source ?: "local"),data).apply()
    }
    private fun publish(notify: Boolean = true) {
        val pos = position()
        val duration = duration()
        keySession=armed&&session.isActive&&!sleeping&&!failure
        progress = JSONObject().put("id",track?.id ?: "").put("positionSec",pos/1000.0).put("playing",playing).toString()
        checkpoint(notify && !playing)
        if (!notify) return
        val info = JSONObject((metadata ?: track?.publicJson() ?: JSONObject()).toString()).put("durationSec",duration/1000)
        val value = JSONObject().put("id",track?.id ?: "").put("playing",playing).put("armed",armed)
            .put("positionSec",pos/1000.0).put("durationSec",duration/1000).put("error",failure).put("track",info)
        snapshot = value.toString()
        runCatching {
            session.setMetadata(MediaMetadata.Builder().putString(MediaMetadata.METADATA_KEY_TITLE,info.optString("title"))
                .putString(MediaMetadata.METADATA_KEY_ARTIST,info.optString("artist"))
                .putString(MediaMetadata.METADATA_KEY_ALBUM,info.optString("album")).putLong(MediaMetadata.METADATA_KEY_DURATION,duration.toLong()).build())
            val state = if (!armed) PlaybackState.STATE_STOPPED else if (failure) PlaybackState.STATE_ERROR else if (playing) PlaybackState.STATE_PLAYING else if (wantPlay && !ready) PlaybackState.STATE_BUFFERING else PlaybackState.STATE_PAUSED
            session.setPlaybackState(PlaybackState.Builder().setActions(PlaybackState.ACTION_PLAY or PlaybackState.ACTION_PAUSE or PlaybackState.ACTION_PLAY_PAUSE or PlaybackState.ACTION_SKIP_TO_NEXT or PlaybackState.ACTION_SKIP_TO_PREVIOUS or PlaybackState.ACTION_SEEK_TO or PlaybackState.ACTION_STOP)
                .setState(state,pos.toLong(),if (playing) 1f else 0f,SystemClock.elapsedRealtime()).build())
        }
        if (notify && !closed) changed()
    }
    fun release() {
        closed = true; metadataWorker.shutdownNow()
        handler.removeCallbacksAndMessages(null)
        handler.post { checkpoint(true); releasePlayer(); abandonFocus(); session.release(); thread.quitSafely() }
    }
}
