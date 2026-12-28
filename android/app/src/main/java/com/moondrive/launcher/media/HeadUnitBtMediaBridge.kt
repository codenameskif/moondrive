package com.moondrive.launcher.media

import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.ServiceConnection
import android.content.pm.PackageManager
import android.media.MediaMetadata
import android.media.session.PlaybackState
import android.os.Binder
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.Parcel
import androidx.core.content.ContextCompat
import org.json.JSONObject
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit

/**
 * Нативный мост Bluetooth-музыки для автомобильных ГУ (FYT / Topway / Android AVRCP),
 * работающий как fallback, когда штатный MediaSessionManager не видит внешний поток:
 * - FYT: com.syu.ms (module BT=2) + com.syu.bt (название, артист, альбом, прогресс, play/pause/prev/next);
 * - Topway: ID3 broadcast com.unisound.intent.action.SEND_ID3_INFO + com.tw.service.xt.CommandService;
 * - Стандартный Android AVRCP Controller broadcast (TRACK_EVENT).
 */
class HeadUnitBtMediaBridge(
    context: Context,
    private val onTrackChanged: () -> Unit,
) {
    private val appContext = context.applicationContext
    private val mainHandler = Handler(Looper.getMainLooper())
    private val lock = Any()

    private var workerExecutor: ScheduledExecutorService? = null
    private var started = false
    private var released = false
    private var receiverRegistered = false
    private var fytBound = false
    private var topwayCmdBound = false

    @Volatile
    private var fytInstalled: Boolean =
        isPackageInstalled(FYT_MS_PACKAGE) && isPackageInstalled(FYT_BT_PACKAGE)

    @Volatile
    private var topwayInstalled: Boolean =
        isPackageInstalled(TOPWAY_BT_PACKAGE) || isPackageInstalled(TOPWAY_CMD_PACKAGE)

    @Volatile
    private var mtcInstalled: Boolean =
        isPackageInstalled(MTC_BT_PACKAGE) || isPackageInstalled(MTC_MUSIC_PACKAGE) ||
            isPackageInstalled(MTC_SERVICE_PACKAGE) || isPackageInstalled(MTC_ALT_PACKAGE)

    @Volatile
    private var fytToolkitBinder: IBinder? = null

    @Volatile
    private var fytBtModuleBinder: IBinder? = null

    @Volatile
    private var topwayCmdBinder: IBinder? = null

    @Volatile
    private var activeBackend: String = ""

    @Volatile
    private var trackTitle: String = ""

    @Volatile
    private var trackArtist: String = ""

    @Volatile
    private var trackAlbum: String = ""

    @Volatile
    private var durationSec: Int = 0

    @Volatile
    private var positionSec: Int = 0

    @Volatile
    private var isPlaying: Boolean = false

    @Volatile
    private var pausedBySleep: Boolean = false
    private var sleepTrackKey: String? = null

    @Volatile
    private var btA2dpConnected: Boolean = false

    @Volatile
    private var updatedAtMs: Long = 0L

    private val broadcastReceiver = object : BroadcastReceiver() {
        override fun onReceive(ctx: Context?, intent: Intent?) {
            val action = intent?.action ?: return
            when (action) {
                ACTION_TOPWAY_ID3_INFO -> handleTopwayId3(intent)
                ACTION_TOPWAY_BT_CONNECTED -> handleTopwayBtConnection(intent)
                ACTION_MTC_BT_REPORT, ACTION_MTC_MUSIC_REPORT -> handleMtcReport(intent)
                ACTION_AVRCP_TRACK_EVENT -> handleAvrcpTrackEvent(intent)
            }
        }
    }

    private val fytBtCallback = object : Binder() {
        override fun onTransact(code: Int, data: Parcel, reply: Parcel?, flags: Int): Boolean {
            if (code == INTERFACE_TRANSACTION) {
                reply?.writeString(FYT_DESC_CALLBACK)
                return true
            }
            if (code == TX_FYT_CALLBACK_ON_UPDATE) {
                data.enforceInterface(FYT_DESC_CALLBACK)
                val updateCode = data.readInt()
                val ints = data.createIntArray()
                data.createFloatArray()
                val strs = data.createStringArray()
                handleFytBtUpdate(updateCode, ints, strs)
                return true
            }
            return super.onTransact(code, data, reply, flags)
        }
    }

    private val fytDeathRecipient = IBinder.DeathRecipient {
        synchronized(lock) {
            fytToolkitBinder = null
            fytBtModuleBinder = null
        }
        if (started && !released && fytInstalled) {
            scheduleFytReconnect(2500L)
        }
    }

    private val fytConnection = object : ServiceConnection {
        override fun onServiceConnected(name: ComponentName?, service: IBinder?) {
            if (service == null || released) return
            synchronized(lock) { fytToolkitBinder = service }
            try {
                service.linkToDeath(fytDeathRecipient, 0)
            } catch (_: Exception) {
            }
            submitWorker { subscribeFytBtModule(service) }
        }

        override fun onServiceDisconnected(name: ComponentName?) {
            synchronized(lock) {
                fytToolkitBinder = null
                fytBtModuleBinder = null
            }
            if (started && !released && fytInstalled) {
                scheduleFytReconnect(2500L)
            }
        }
    }

    private val topwayCmdConnection = object : ServiceConnection {
        override fun onServiceConnected(name: ComponentName?, service: IBinder?) {
            if (service == null || released) return
            synchronized(lock) { topwayCmdBinder = service }
        }

        override fun onServiceDisconnected(name: ComponentName?) {
            synchronized(lock) { topwayCmdBinder = null }
        }
    }

    fun start() {
        synchronized(lock) {
            if (released) return
            started = true
            fytInstalled = isPackageInstalled(FYT_MS_PACKAGE) && isPackageInstalled(FYT_BT_PACKAGE)
            topwayInstalled =
                isPackageInstalled(TOPWAY_BT_PACKAGE) || isPackageInstalled(TOPWAY_CMD_PACKAGE)
            mtcInstalled =
                isPackageInstalled(MTC_BT_PACKAGE) || isPackageInstalled(MTC_MUSIC_PACKAGE) ||
                isPackageInstalled(MTC_SERVICE_PACKAGE) || isPackageInstalled(MTC_ALT_PACKAGE)
            if (workerExecutor == null || workerExecutor?.isShutdown == true) {
                workerExecutor = Executors.newSingleThreadScheduledExecutor()
            }
        }
        registerReceivers()
        if (fytInstalled) {
            bindFytService()
        }
        if (topwayInstalled) {
            bindTopwayCmdService()
            requestTopwayId3Info()
        }
    }

    fun stop() {
        synchronized(lock) {
            started = false
        }
        unregisterReceivers()
        unbindFytService()
        unbindTopwayCmdService()
    }

    fun release() {
        synchronized(lock) {
            released = true
            started = false
        }
        unregisterReceivers()
        unbindFytService()
        unbindTopwayCmdService()
        synchronized(lock) {
            workerExecutor?.shutdownNow()
            workerExecutor = null
        }
    }

    fun isAvailable(): Boolean = fytInstalled || topwayInstalled || mtcInstalled || hasActiveTrack()

    fun isTopwayDetected(): Boolean = topwayInstalled || activeBackend == BACKEND_TOPWAY

    fun isFytDetected(): Boolean = fytInstalled || activeBackend == BACKEND_FYT

    fun isMtcDetected(): Boolean = mtcInstalled || activeBackend == BACKEND_MTC

    fun hasActiveTrack(): Boolean {
        val cleanTitle = trackTitle.trim()
        val cleanArtist = trackArtist.trim()
        return (cleanTitle.isNotEmpty() || cleanArtist.isNotEmpty()) &&
            (!fytInstalled || btA2dpConnected || isPlaying || activeBackend != BACKEND_FYT)
    }

    fun pauseIfPlaying(): Boolean {
        if (!isPlaying || !hasActiveTrack()) return false
        val key = "${activeBackend}|${trackTitle}|${trackArtist}"
        val ok = sendMediaCommand("pause")
        if (ok) {
            pausedBySleep = true
            sleepTrackKey = key
        }
        return ok
    }

    fun resumeIfPausedBySleep(): Boolean {
        val allowed = pausedBySleep && !isPlaying && hasActiveTrack() &&
            sleepTrackKey == "${activeBackend}|${trackTitle}|${trackArtist}"
        clearSleepResume()
        return allowed && sendMediaCommand("play")
    }

    fun clearSleepResume() {
        pausedBySleep = false
        sleepTrackKey = null
    }

    fun getActivePackageName(): String? = when (activeBackend) {
        BACKEND_FYT -> FYT_BT_PACKAGE
        BACKEND_TOPWAY -> TOPWAY_BT_PACKAGE
        BACKEND_MTC -> if (isPackageInstalled(MTC_BT_PACKAGE)) MTC_BT_PACKAGE else MTC_MUSIC_PACKAGE
        else -> when {
            fytInstalled -> FYT_BT_PACKAGE
            topwayInstalled -> TOPWAY_BT_PACKAGE
            mtcInstalled -> if (isPackageInstalled(MTC_BT_PACKAGE)) MTC_BT_PACKAGE else MTC_MUSIC_PACKAGE
            else -> null
        }
    }

    fun getActiveAppName(): String = when (activeBackend) {
        BACKEND_FYT -> "Bluetooth Audio (FYT)"
        BACKEND_TOPWAY -> "Bluetooth Audio (Topway)"
        BACKEND_MTC -> "Bluetooth Audio (MTC)"
        BACKEND_AVRCP -> "Bluetooth AVRCP"
        else -> "Bluetooth Audio"
    }

    fun buildSnapshotJson(): JSONObject {
        val pkg = getActivePackageName() ?: "android.bluetooth.a2dp"
        val appName = getActiveAppName()
        return JSONObject().apply {
            put("active", hasActiveTrack())
            put("packageName", pkg)
            put("appName", appName)
            put("title", trackTitle.ifBlank { appName })
            put("artist", trackArtist.ifBlank { appName })
            put("album", trackAlbum)
            put("isPlaying", isPlaying)
            put("durationSec", durationSec.coerceAtLeast(0))
            put("positionSec", positionSec.coerceAtLeast(0))
            put("canSeek", false)
            put("updatedAt", if (updatedAtMs > 0L) updatedAtMs else System.currentTimeMillis())
        }
    }

    fun sendMediaCommand(action: String): Boolean {
        val clean = action.trim().lowercase()
        val fytMod = fytBtModuleBinder
        if (fytMod != null && (activeBackend == BACKEND_FYT || (fytInstalled && activeBackend.isEmpty()))) {
            val code = when (clean) {
                "prev", "previous" -> FYT_CMD_BT_PREV
                "next" -> FYT_CMD_BT_NEXT
                "play" -> if (isPlaying) return true else FYT_CMD_BT_PLAY_PAUSE
                "pause" -> if (!isPlaying) return true else FYT_CMD_BT_PLAY_PAUSE
                "toggle" -> FYT_CMD_BT_PLAY_PAUSE
                else -> return false
            }
            if (sendFytBtCommand(fytMod, code)) {
                if (clean == "play") {
                    isPlaying = true
                    pausedBySleep = false
                }
                if (clean == "pause") isPlaying = false
                if (clean == "toggle") {
                    isPlaying = !isPlaying
                    if (isPlaying) pausedBySleep = false
                }
                notifyChanged()
                return true
            }
        }

        val twBinder = topwayCmdBinder
        if (twBinder != null && (activeBackend == BACKEND_TOPWAY || (topwayInstalled && activeBackend.isEmpty()))) {
            val tx = when (clean) {
                "play" -> if (isPlaying) return true else TX_TOPWAY_PLAY_PAUSE
                "pause" -> if (!isPlaying) return true else TX_TOPWAY_PLAY_PAUSE
                "toggle" -> TX_TOPWAY_PLAY_PAUSE
                "prev", "previous" -> TX_TOPWAY_PREV
                "next" -> TX_TOPWAY_NEXT
                else -> return false
            }
            if (sendTopwayCommand(twBinder, tx)) {
                if (clean == "play") {
                    isPlaying = true
                    pausedBySleep = false
                }
                if (clean == "pause") isPlaying = false
                if (clean == "toggle") {
                    isPlaying = !isPlaying
                    if (isPlaying) pausedBySleep = false
                }
                requestTopwayId3Info()
                notifyChanged()
                return true
            }
        }

        if (activeBackend == BACKEND_MTC || (mtcInstalled && activeBackend.isEmpty())) {
            val mtcCmd = when (clean) {
                "play" -> "play"
                "pause" -> "pause"
                "toggle" -> "pp"
                "prev", "previous" -> "prev"
                "next" -> "next"
                else -> null
            }
            val irKey = when (clean) {
                "play", "pause", "toggle" -> 3
                "prev", "previous" -> 46
                "next" -> 45
                else -> -1
            }
            if (mtcCmd != null) {
                try {
                    appContext.sendBroadcast(
                        Intent(ACTION_MTC_BT_CONTROL).putExtra("cmd", mtcCmd),
                    )
                    if (irKey > 0) {
                        appContext.sendBroadcast(
                            Intent(ACTION_MTC_IRKEY_DOWN).putExtra("keyCode", irKey),
                        )
                    }
                    if (clean == "play") {
                        isPlaying = true
                        pausedBySleep = false
                    }
                    if (clean == "pause") isPlaying = false
                    if (clean == "toggle") {
                        isPlaying = !isPlaying
                        if (isPlaying) pausedBySleep = false
                    }
                    notifyChanged()
                    return true
                } catch (_: Exception) {
                }
            }
        }

        return false
    }

    private fun registerReceivers() {
        if (receiverRegistered) return
        val filter = IntentFilter().apply {
            addAction(ACTION_TOPWAY_ID3_INFO)
            addAction(ACTION_TOPWAY_BT_CONNECTED)
            addAction(ACTION_MTC_BT_REPORT)
            addAction(ACTION_MTC_MUSIC_REPORT)
            addAction(ACTION_AVRCP_TRACK_EVENT)
        }
        try {
            ContextCompat.registerReceiver(
                appContext,
                broadcastReceiver,
                filter,
                ContextCompat.RECEIVER_EXPORTED,
            )
            receiverRegistered = true
        } catch (_: Exception) {
        }
    }

    private fun unregisterReceivers() {
        if (!receiverRegistered) return
        try {
            appContext.unregisterReceiver(broadcastReceiver)
        } catch (_: Exception) {
        }
        receiverRegistered = false
    }

    private fun handleTopwayId3(intent: Intent) {
        val title = intent.getStringExtra("musicTitle")?.trim().orEmpty()
        val artist = intent.getStringExtra("musicArtist")?.trim().orEmpty()
        val album = intent.getStringExtra("musicAlbum")?.trim().orEmpty()
        val progressRaw = intent.extras?.get("musicProgress")
        val durationRaw = intent.extras?.get("musicDuration")
        val posMs = when (progressRaw) {
            is Number -> progressRaw.toLong()
            else -> 0L
        }
        val durMs = when (durationRaw) {
            is Number -> durationRaw.toLong()
            else -> 0L
        }
        activeBackend = BACKEND_TOPWAY
        btA2dpConnected = true
        if (title.isNotEmpty()) trackTitle = title
        if (artist.isNotEmpty() || title.isNotEmpty()) trackArtist = artist
        if (album.isNotEmpty()) trackAlbum = album
        if (durMs > 0L) durationSec = (durMs / 1000L).toInt().coerceAtLeast(0)
        if (posMs >= 0L) positionSec = (posMs / 1000L).toInt().coerceAtLeast(0)
        isPlaying = trackTitle.isNotEmpty()
        updatedAtMs = System.currentTimeMillis()
        notifyChanged()
    }

    private fun handleMtcReport(intent: Intent) {
        val title = (
            intent.getStringExtra("title")
                ?: intent.getStringExtra("music_name")
                ?: intent.getStringExtra("song")
            )?.trim().orEmpty()
        val artist = (
            intent.getStringExtra("artist")
                ?: intent.getStringExtra("singer")
            )?.trim().orEmpty()
        val album = intent.getStringExtra("album")?.trim().orEmpty()
        val stateRaw = intent.getStringExtra("type")?.lowercase().orEmpty()
        val playingExtra = when {
            intent.hasExtra("playing") -> intent.getBooleanExtra("playing", true)
            intent.hasExtra("playstate") -> intent.getIntExtra("playstate", 1) == 1
            stateRaw == "pause" || stateRaw == "stop" -> false
            stateRaw == "play" -> true
            else -> title.isNotEmpty()
        }
        if (title.isEmpty() && artist.isEmpty() && !intent.hasExtra("playstate") && !intent.hasExtra("playing")) {
            return
        }
        activeBackend = BACKEND_MTC
        btA2dpConnected = true
        if (title.isNotEmpty()) trackTitle = title
        if (artist.isNotEmpty() || title.isNotEmpty()) trackArtist = artist
        if (album.isNotEmpty()) trackAlbum = album
        isPlaying = playingExtra
        updatedAtMs = System.currentTimeMillis()
        notifyChanged()
    }

    private fun handleTopwayBtConnection(intent: Intent) {
        val connected = intent.getBooleanExtra("connected", true) &&
            intent.getIntExtra("state", 1) != 0
        if (!connected && activeBackend == BACKEND_TOPWAY) {
            btA2dpConnected = false
            trackTitle = ""
            trackArtist = ""
            trackAlbum = ""
            durationSec = 0
            positionSec = 0
            isPlaying = false
            updatedAtMs = System.currentTimeMillis()
            notifyChanged()
        } else if (connected) {
            btA2dpConnected = true
            requestTopwayId3Info()
        }
    }

    private fun handleAvrcpTrackEvent(intent: Intent) {
        val metadata = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            intent.getParcelableExtra(EXTRA_AVRCP_METADATA, MediaMetadata::class.java)
        } else {
            @Suppress("DEPRECATION")
            intent.getParcelableExtra(EXTRA_AVRCP_METADATA)
        }
        val playback = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            intent.getParcelableExtra(EXTRA_AVRCP_PLAYBACK, PlaybackState::class.java)
        } else {
            @Suppress("DEPRECATION")
            intent.getParcelableExtra(EXTRA_AVRCP_PLAYBACK)
        }
        if (metadata == null && playback == null) return

        activeBackend = BACKEND_AVRCP
        btA2dpConnected = true
        if (metadata != null) {
            val t = metadata.getString(MediaMetadata.METADATA_KEY_DISPLAY_TITLE)
                ?: metadata.getString(MediaMetadata.METADATA_KEY_TITLE)
                ?: ""
            val a = metadata.getString(MediaMetadata.METADATA_KEY_ARTIST)
                ?: metadata.getString(MediaMetadata.METADATA_KEY_ALBUM_ARTIST)
                ?: ""
            val alb = metadata.getString(MediaMetadata.METADATA_KEY_ALBUM) ?: ""
            val durMs = metadata.getLong(MediaMetadata.METADATA_KEY_DURATION)
            if (t.isNotBlank()) trackTitle = t.trim()
            if (a.isNotBlank() || t.isNotBlank()) trackArtist = a.trim()
            trackAlbum = alb.trim()
            if (durMs > 0L) durationSec = (durMs / 1000L).toInt().coerceAtLeast(0)
        }
        if (playback != null) {
            val state = playback.state
            isPlaying = state == PlaybackState.STATE_PLAYING || state == PlaybackState.STATE_BUFFERING
            if (playback.position >= 0L) {
                positionSec = (playback.position / 1000L).toInt().coerceAtLeast(0)
            }
        }
        updatedAtMs = System.currentTimeMillis()
        notifyChanged()
    }

    private fun requestTopwayId3Info() {
        if (!topwayInstalled) return
        try {
            appContext.sendBroadcast(
                Intent(ACTION_TOPWAY_GET_ID3).setPackage(TOPWAY_BT_PACKAGE),
            )
        } catch (_: Exception) {
        }
    }

    private fun bindFytService() {
        synchronized(lock) {
            if (fytBound || released || !started || !fytInstalled) return
        }
        val candidates = listOf(
            Intent(FYT_TOOLKIT_ACTION).setPackage(FYT_MS_PACKAGE),
            Intent().setComponent(ComponentName(FYT_MS_PACKAGE, FYT_TOOLKIT_CLASS)),
        )
        for (intent in candidates) {
            try {
                if (appContext.bindService(intent, fytConnection, Context.BIND_AUTO_CREATE)) {
                    synchronized(lock) { fytBound = true }
                    return
                }
            } catch (_: Exception) {
            }
        }
    }

    private fun unbindFytService() {
        val btMod: IBinder?
        val toolkit: IBinder?
        val wasBound: Boolean
        synchronized(lock) {
            btMod = fytBtModuleBinder
            toolkit = fytToolkitBinder
            wasBound = fytBound
            fytBtModuleBinder = null
            fytToolkitBinder = null
            fytBound = false
        }
        if (toolkit != null) {
            try {
                toolkit.unlinkToDeath(fytDeathRecipient, 0)
            } catch (_: Exception) {
            }
        }
        submitWorker {
            for (code in FYT_BT_CODES) {
                unregisterFytBtCode(btMod, code)
            }
        }
        if (wasBound) {
            try {
                appContext.unbindService(fytConnection)
            } catch (_: Exception) {
            }
        }
    }

    private fun bindTopwayCmdService() {
        synchronized(lock) {
            if (topwayCmdBound || released || !started || !topwayInstalled) return
        }
        val intent = Intent(TOPWAY_CMD_ACTION).apply {
            setClassName(TOPWAY_CMD_PACKAGE, TOPWAY_CMD_CLASS)
        }
        try {
            if (appContext.bindService(intent, topwayCmdConnection, Context.BIND_AUTO_CREATE)) {
                synchronized(lock) { topwayCmdBound = true }
            }
        } catch (_: Exception) {
        }
    }

    private fun unbindTopwayCmdService() {
        val wasBound: Boolean
        synchronized(lock) {
            wasBound = topwayCmdBound
            topwayCmdBound = false
            topwayCmdBinder = null
        }
        if (wasBound) {
            try {
                appContext.unbindService(topwayCmdConnection)
            } catch (_: Exception) {
            }
        }
    }

    private fun scheduleFytReconnect(delayMs: Long) {
        synchronized(lock) {
            val exec = workerExecutor
            if (released || !started || exec == null || exec.isShutdown) return
            try {
                exec.schedule(
                    {
                        if (!released && started) {
                            unbindFytService()
                            mainHandler.post { bindFytService() }
                        }
                    },
                    delayMs,
                    TimeUnit.MILLISECONDS,
                )
            } catch (_: Exception) {
            }
        }
    }

    private fun submitWorker(task: () -> Unit) {
        synchronized(lock) {
            val exec = workerExecutor ?: return
            if (exec.isShutdown) return
            try {
                exec.execute(task)
            } catch (_: Exception) {
            }
        }
    }

    private fun subscribeFytBtModule(toolkit: IBinder) {
        val btMod = getFytRemoteModule(toolkit, FYT_MODULE_BT) ?: return
        synchronized(lock) { fytBtModuleBinder = btMod }
        for (code in FYT_BT_CODES) {
            registerFytBtCode(btMod, code)
        }
    }

    private fun handleFytBtUpdate(updateCode: Int, ints: IntArray?, strs: Array<String?>?) {
        var changed = false
        when (updateCode) {
            FYT_BT_CODE_TITLE -> {
                val next = strs?.firstOrNull()?.trim().orEmpty()
                if (next != trackTitle) {
                    trackTitle = next
                    activeBackend = BACKEND_FYT
                    changed = true
                }
            }
            FYT_BT_CODE_ARTIST -> {
                val next = strs?.firstOrNull()?.trim().orEmpty()
                if (next != trackArtist) {
                    trackArtist = next
                    activeBackend = BACKEND_FYT
                    changed = true
                }
            }
            FYT_BT_CODE_ALBUM -> {
                val next = strs?.firstOrNull()?.trim().orEmpty()
                if (next != trackAlbum) {
                    trackAlbum = next
                    activeBackend = BACKEND_FYT
                    changed = true
                }
            }
            FYT_BT_CODE_DURATION -> {
                val ms = ints?.firstOrNull() ?: 0
                val nextSec = if (ms > 0) (ms / 1000).coerceAtLeast(0) else 0
                if (nextSec != durationSec) {
                    durationSec = nextSec
                    changed = true
                }
            }
            FYT_BT_CODE_POSITION -> {
                val ms = ints?.firstOrNull() ?: 0
                val nextSec = if (ms >= 0) (ms / 1000).coerceAtLeast(0) else 0
                if (nextSec != positionSec) {
                    positionSec = nextSec
                    changed = true
                }
            }
            FYT_BT_CODE_PLAY_STATE -> {
                val playing = (ints?.firstOrNull() ?: 0) == 1
                if (playing != isPlaying) {
                    isPlaying = playing
                    activeBackend = BACKEND_FYT
                    changed = true
                }
            }
            FYT_BT_CODE_A2DP_STATE -> {
                val state = ints?.firstOrNull() ?: 0
                val nextConnected = state == 2
                if (state == 0) {
                    btA2dpConnected = false
                    trackTitle = ""
                    trackArtist = ""
                    trackAlbum = ""
                    durationSec = 0
                    positionSec = 0
                    isPlaying = false
                    changed = true
                } else if (nextConnected != btA2dpConnected) {
                    btA2dpConnected = nextConnected
                    activeBackend = BACKEND_FYT
                    changed = true
                }
            }
        }
        if (changed) {
            updatedAtMs = System.currentTimeMillis()
            notifyChanged()
        }
    }

    private fun notifyChanged() {
        mainHandler.post {
            if (!released) {
                onTrackChanged()
            }
        }
    }

    private fun getFytRemoteModule(toolkit: IBinder, moduleId: Int): IBinder? {
        val data = Parcel.obtain()
        val reply = Parcel.obtain()
        return try {
            data.writeInterfaceToken(FYT_DESC_TOOLKIT)
            data.writeInt(moduleId)
            toolkit.transact(TX_FYT_GET_MODULE, data, reply, 0)
            reply.readException()
            reply.readStrongBinder()
        } catch (_: Exception) {
            null
        } finally {
            reply.recycle()
            data.recycle()
        }
    }

    private fun registerFytBtCode(module: IBinder, code: Int) {
        val data = Parcel.obtain()
        try {
            data.writeInterfaceToken(FYT_DESC_MODULE)
            data.writeStrongBinder(fytBtCallback)
            data.writeInt(code)
            data.writeInt(1)
            module.transact(TX_FYT_REGISTER, data, null, IBinder.FLAG_ONEWAY)
        } catch (_: Exception) {
        } finally {
            data.recycle()
        }
    }

    private fun unregisterFytBtCode(module: IBinder?, code: Int) {
        if (module == null) return
        val data = Parcel.obtain()
        try {
            data.writeInterfaceToken(FYT_DESC_MODULE)
            data.writeStrongBinder(fytBtCallback)
            data.writeInt(code)
            module.transact(TX_FYT_UNREGISTER, data, null, IBinder.FLAG_ONEWAY)
        } catch (_: Exception) {
        } finally {
            data.recycle()
        }
    }

    private fun sendFytBtCommand(module: IBinder, cmdCode: Int): Boolean {
        val data = Parcel.obtain()
        return try {
            data.writeInterfaceToken(FYT_DESC_MODULE)
            data.writeInt(cmdCode)
            data.writeIntArray(null)
            data.writeFloatArray(null)
            data.writeStringArray(null)
            module.transact(TX_FYT_CMD, data, null, IBinder.FLAG_ONEWAY)
            true
        } catch (_: Exception) {
            false
        } finally {
            data.recycle()
        }
    }

    private fun sendTopwayCommand(binder: IBinder, txCode: Int): Boolean {
        val data = Parcel.obtain()
        val reply = Parcel.obtain()
        return try {
            data.writeInterfaceToken(TOPWAY_DESC_CMD)
            binder.transact(txCode, data, reply, 0)
            reply.readException()
            true
        } catch (_: Exception) {
            false
        } finally {
            reply.recycle()
            data.recycle()
        }
    }

    private fun isPackageInstalled(packageName: String): Boolean {
        return try {
            val pm = appContext.packageManager
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.getPackageInfo(packageName, PackageManager.PackageInfoFlags.of(0))
            } else {
                @Suppress("DEPRECATION")
                pm.getPackageInfo(packageName, 0)
            }
            true
        } catch (_: Exception) {
            false
        }
    }

    companion object {
        private const val BACKEND_FYT = "fyt"
        private const val BACKEND_TOPWAY = "topway"
        private const val BACKEND_MTC = "mtc"
        private const val BACKEND_AVRCP = "avrcp"

        private const val FYT_MS_PACKAGE = "com.syu.ms"
        private const val FYT_BT_PACKAGE = "com.syu.bt"
        private const val FYT_TOOLKIT_ACTION = "com.syu.ms.toolkit"
        private const val FYT_TOOLKIT_CLASS = "app.ToolkitService"
        private const val FYT_DESC_TOOLKIT = "com.syu.ipc.IRemoteToolkit"
        private const val FYT_DESC_MODULE = "com.syu.ipc.IRemoteModule"
        private const val FYT_DESC_CALLBACK = "com.syu.ipc.IModuleCallback"
        private const val TX_FYT_GET_MODULE = IBinder.FIRST_CALL_TRANSACTION
        private const val TX_FYT_CMD = IBinder.FIRST_CALL_TRANSACTION
        private const val TX_FYT_REGISTER = IBinder.FIRST_CALL_TRANSACTION + 2
        private const val TX_FYT_UNREGISTER = IBinder.FIRST_CALL_TRANSACTION + 3
        private const val TX_FYT_CALLBACK_ON_UPDATE = IBinder.FIRST_CALL_TRANSACTION

        private const val FYT_MODULE_BT = 2
        private const val FYT_BT_CODE_TITLE = 0
        private const val FYT_BT_CODE_ARTIST = 1
        private const val FYT_BT_CODE_DURATION = 2
        private const val FYT_BT_CODE_PLAY_STATE = 13
        private const val FYT_BT_CODE_ALBUM = 26
        private const val FYT_BT_CODE_POSITION = 28
        private const val FYT_BT_CODE_A2DP_STATE = 34
        private val FYT_BT_CODES = intArrayOf(
            FYT_BT_CODE_TITLE,
            FYT_BT_CODE_ARTIST,
            FYT_BT_CODE_DURATION,
            FYT_BT_CODE_PLAY_STATE,
            FYT_BT_CODE_ALBUM,
            FYT_BT_CODE_POSITION,
            FYT_BT_CODE_A2DP_STATE,
        )
        private const val FYT_CMD_BT_PREV = 0
        private const val FYT_CMD_BT_NEXT = 1
        private const val FYT_CMD_BT_PLAY_PAUSE = 2

        private const val TOPWAY_BT_PACKAGE = "com.tw.bt"
        private const val TOPWAY_CMD_PACKAGE = "com.tw.service.xt"
        private const val TOPWAY_CMD_ACTION = "com.tw.service.xt.CommandService.Bind"
        private const val TOPWAY_CMD_CLASS = "com.tw.service.xt.CommandService"
        private const val TOPWAY_DESC_CMD = "com.tw.service.xt.aidl.ITWCommandAidl"
        private const val TX_TOPWAY_PLAY_PAUSE = 23
        private const val TX_TOPWAY_PREV = 24
        private const val TX_TOPWAY_NEXT = 25

        private const val ACTION_TOPWAY_ID3_INFO = "com.unisound.intent.action.SEND_ID3_INFO"
        private const val ACTION_TOPWAY_GET_ID3 = "com.unisound.intent.action.GET_ID3_INFO"
        private const val ACTION_TOPWAY_BT_CONNECTED = "com.android.bt.connected"

        private const val MTC_BT_PACKAGE = "com.microntek.btmusic"
        private const val MTC_MUSIC_PACKAGE = "com.microntek.music"
        private const val MTC_SERVICE_PACKAGE = "android.microntek.service"
        private const val MTC_ALT_PACKAGE = "com.microntek.service"
        private const val ACTION_MTC_BT_REPORT = "com.microntek.btmusic.report"
        private const val ACTION_MTC_MUSIC_REPORT = "com.microntek.music.report"
        private const val ACTION_MTC_BT_CONTROL = "com.microntek.btmusic.control"
        private const val ACTION_MTC_IRKEY_DOWN = "com.microntek.irkeyDown"

        private const val ACTION_AVRCP_TRACK_EVENT =
            "android.bluetooth.avrcp-controller.profile.action.TRACK_EVENT"
        private const val EXTRA_AVRCP_METADATA =
            "android.bluetooth.avrcp-controller.profile.extra.METADATA"
        private const val EXTRA_AVRCP_PLAYBACK =
            "android.bluetooth.avrcp-controller.profile.extra.PLAYBACK"
    }
}
