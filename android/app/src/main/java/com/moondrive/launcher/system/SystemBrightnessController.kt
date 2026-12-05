package com.moondrive.launcher.system

import android.content.Context
import android.content.Intent
import android.database.ContentObserver
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.Window
import com.moondrive.launcher.bridge.BridgeResult
import org.json.JSONObject
import kotlin.math.roundToInt

class SystemBrightnessController(
    context: Context,
    private val onExternalBrightnessChanged: (brightnessPercent: Int, autoMode: Boolean) -> Unit,
) {
    private val appContext = context.applicationContext
    private val contentResolver = appContext.contentResolver
    private val mainHandler = Handler(Looper.getMainLooper())
    private var observerRegistered = false
    private var lastObservedBrightness: Int = -1
    private var lastObservedAutoMode: Boolean = false
    @Volatile
    private var lastWindowBrightness: Int = -1

    private val brightnessObserver = object : ContentObserver(Handler(Looper.getMainLooper())) {
        override fun onChange(selfChange: Boolean) {
            super.onChange(selfChange)
            val actual = getBrightnessPercent()
            val autoMode = isAutoBrightnessEnabled()
            if (actual != lastObservedBrightness || autoMode != lastObservedAutoMode) {
                lastObservedBrightness = actual
                lastObservedAutoMode = autoMode
                onExternalBrightnessChanged(actual, autoMode)
            }
        }
    }

    fun canWriteSettings(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            Settings.System.canWrite(appContext)
        } else {
            true
        }
    }

    fun isAutoBrightnessEnabled(): Boolean {
        return try {
            Settings.System.getInt(contentResolver, Settings.System.SCREEN_BRIGHTNESS_MODE) ==
                Settings.System.SCREEN_BRIGHTNESS_MODE_AUTOMATIC
        } catch (_: Settings.SettingNotFoundException) {
            false
        }
    }

    fun buildManageWriteSettingsIntent(): Intent {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            Intent(Settings.ACTION_MANAGE_WRITE_SETTINGS).apply {
                data = Uri.parse("package:${appContext.packageName}")
            }
        } else {
            Intent(Settings.ACTION_DISPLAY_SETTINGS)
        }
    }

    fun getBrightnessPercent(): Int {
        if (!canWriteSettings() && lastWindowBrightness in 5..100) {
            return lastWindowBrightness
        }
        val raw = try {
            Settings.System.getInt(contentResolver, Settings.System.SCREEN_BRIGHTNESS)
        } catch (_: Settings.SettingNotFoundException) {
            128
        }
        return ((raw.coerceIn(0, 255) / 255f) * 100f)
            .roundToInt()
            .coerceIn(5, 100)
    }

    private fun applyWindowBrightness(window: Window?, percent: Int) {
        if (window == null) return
        val normalized = (percent.coerceIn(5, 100) / 100f).coerceIn(0.05f, 1.0f)
        mainHandler.post {
            try {
                val lp = window.attributes
                lp.screenBrightness = normalized
                window.attributes = lp
            } catch (_: Exception) {
                // Ignore if window detached
            }
        }
    }

    fun setBrightnessPercent(percent: Int, window: Window? = null): JSONObject {
        val clamped = percent.coerceIn(5, 100)
        lastWindowBrightness = clamped
        applyWindowBrightness(window, clamped)

        if (!canWriteSettings()) {
            return BridgeResult.success(
                operation = "setBrightness",
                message = "Яркость окна установлена на $clamped% (для системной яркости выдайте WRITE_SETTINGS)",
                extra = mapOf("brightness" to clamped, "autoMode" to false, "mode" to "window"),
            )
        }

        val systemValue = ((clamped / 100f) * 255f).roundToInt().coerceIn(1, 255)

        return try {
            Settings.System.putInt(
                contentResolver,
                Settings.System.SCREEN_BRIGHTNESS_MODE,
                Settings.System.SCREEN_BRIGHTNESS_MODE_MANUAL,
            )
            val written = Settings.System.putInt(
                contentResolver,
                Settings.System.SCREEN_BRIGHTNESS,
                systemValue,
            )
            if (!written) {
                BridgeResult.rejected(
                    operation = "setBrightness",
                    reason = "Система отклонила запись SCREEN_BRIGHTNESS",
                    code = "BRIGHTNESS_WRITE_REJECTED",
                )
            } else {
                val actual = getBrightnessPercent()
                lastObservedBrightness = actual
                lastObservedAutoMode = false
                BridgeResult.success(
                    operation = "setBrightness",
                    message = "Глобальная яркость установлена на $actual%",
                    extra = mapOf("brightness" to actual, "autoMode" to false, "mode" to "system"),
                )
            }
        } catch (ex: SecurityException) {
            BridgeResult.rejected(
                operation = "setBrightness",
                reason = ex.message ?: "Отказано в доступе к Settings.System",
                code = "WRITE_SETTINGS_DENIED",
            )
        } catch (ex: Exception) {
            BridgeResult.error(
                operation = "setBrightness",
                reason = ex.message ?: "Ошибка изменения глобальной яркости",
                code = "BRIGHTNESS_ERROR",
            )
        }
    }

    fun registerObserver() {
        if (observerRegistered) return
        lastObservedBrightness = getBrightnessPercent()
        lastObservedAutoMode = isAutoBrightnessEnabled()
        val uriBrightness = Settings.System.getUriFor(Settings.System.SCREEN_BRIGHTNESS)
        val uriMode = Settings.System.getUriFor(Settings.System.SCREEN_BRIGHTNESS_MODE)
        if (uriBrightness != null) {
            contentResolver.registerContentObserver(uriBrightness, false, brightnessObserver)
            observerRegistered = true
        }
        if (uriMode != null) {
            contentResolver.registerContentObserver(uriMode, false, brightnessObserver)
            observerRegistered = true
        }
    }

    fun unregisterObserver() {
        if (!observerRegistered) return
        contentResolver.unregisterContentObserver(brightnessObserver)
        observerRegistered = false
    }
}
