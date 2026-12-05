package com.moondrive.launcher.system

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioManager
import android.os.Build
import com.moondrive.launcher.bridge.BridgeResult
import org.json.JSONObject
import kotlin.math.roundToInt

class SystemAudioController(
    private val context: Context,
    private val onExternalVolumeChanged: (volumePercent: Int, muted: Boolean) -> Unit,
) {
    private val appContext = context.applicationContext
    private val audioManager =
        appContext.getSystemService(Context.AUDIO_SERVICE) as AudioManager

    private var receiverRegistered = false
    private var lastObservedVolume: Int = -1
    private var lastObservedMuted: Boolean = false

    private val volumeReceiver = object : BroadcastReceiver() {
        override fun onReceive(ctx: Context?, intent: Intent?) {
            val action = intent?.action ?: return
            if (action == VOLUME_CHANGED_ACTION || action == STREAM_MUTE_CHANGED_ACTION) {
                val streamType = intent.getIntExtra(EXTRA_VOLUME_STREAM_TYPE, AudioManager.STREAM_MUSIC)
                if (streamType == AudioManager.STREAM_MUSIC) {
                    val actual = getVolumePercent()
                    val muted = isMuted()
                    if (actual != lastObservedVolume || muted != lastObservedMuted) {
                        lastObservedVolume = actual
                        lastObservedMuted = muted
                        onExternalVolumeChanged(actual, muted)
                    }
                }
            }
        }
    }

    fun isVolumeFixed(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            audioManager.isVolumeFixed
        } else {
            false
        }
    }

    fun isMuted(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            audioManager.isStreamMute(AudioManager.STREAM_MUSIC)
        } else {
            getVolumePercent() == 0
        }
    }

    fun getVolumePercent(): Int {
        val minVol = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            audioManager.getStreamMinVolume(AudioManager.STREAM_MUSIC)
        } else {
            0
        }
        val maxVol = audioManager.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
        val curVol = audioManager.getStreamVolume(AudioManager.STREAM_MUSIC)
        val span = (maxVol - minVol).coerceAtLeast(1)
        return (((curVol - minVol).toFloat() / span.toFloat()) * 100f)
            .roundToInt()
            .coerceIn(0, 100)
    }

    fun setVolumePercent(percent: Int): JSONObject {
        if (isVolumeFixed()) {
            return BridgeResult.unavailable(
                operation = "setVolume",
                reason = "Устройство использует фиксированный аппаратный регулятор громкости (isVolumeFixed)",
                code = "VOLUME_FIXED",
            )
        }
        val clamped = percent.coerceIn(0, 100)
        return try {
            val minVol = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                audioManager.getStreamMinVolume(AudioManager.STREAM_MUSIC)
            } else {
                0
            }
            val maxVol = audioManager.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
            val span = (maxVol - minVol).coerceAtLeast(1)
            val targetIndex = (minVol + ((clamped / 100f) * span).roundToInt()).coerceIn(minVol, maxVol)
            audioManager.setStreamVolume(AudioManager.STREAM_MUSIC, targetIndex, 0)
            val actual = getVolumePercent()
            val muted = isMuted()
            lastObservedVolume = actual
            lastObservedMuted = muted
            BridgeResult.success(
                operation = "setVolume",
                message = "Громкость установлена на $actual%",
                extra = mapOf("volume" to actual, "muted" to muted),
            )
        } catch (ex: SecurityException) {
            BridgeResult.rejected(
                operation = "setVolume",
                reason = ex.message ?: "Изменение громкости ограничено политикой устройства",
                code = "VOLUME_POLICY_REJECTED",
            )
        } catch (ex: Exception) {
            BridgeResult.error(
                operation = "setVolume",
                reason = ex.message ?: "Ошибка изменения системной громкости",
                code = "VOLUME_ERROR",
            )
        }
    }

    fun register() {
        if (receiverRegistered) return
        lastObservedVolume = getVolumePercent()
        lastObservedMuted = isMuted()
        val filter = IntentFilter().apply {
            addAction(VOLUME_CHANGED_ACTION)
            addAction(STREAM_MUTE_CHANGED_ACTION)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            appContext.registerReceiver(volumeReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
        } else {
            @Suppress("DEPRECATION")
            appContext.registerReceiver(volumeReceiver, filter)
        }
        receiverRegistered = true
    }

    fun unregister() {
        if (!receiverRegistered) return
        try {
            appContext.unregisterReceiver(volumeReceiver)
        } catch (_: IllegalArgumentException) {
            // Receiver already unregistered
        }
        receiverRegistered = false
    }

    companion object {
        private const val VOLUME_CHANGED_ACTION = "android.media.VOLUME_CHANGED_ACTION"
        private const val STREAM_MUTE_CHANGED_ACTION = "android.media.STREAM_MUTE_CHANGED_ACTION"
        private const val EXTRA_VOLUME_STREAM_TYPE = "android.media.EXTRA_VOLUME_STREAM_TYPE"
    }
}
