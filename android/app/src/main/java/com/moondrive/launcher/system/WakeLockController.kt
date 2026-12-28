package com.moondrive.launcher.system

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.view.Window
import android.view.WindowManager
import com.moondrive.launcher.bridge.BridgeResult
import com.moondrive.launcher.bridge.SystemEventLog
import org.json.JSONObject
import java.lang.ref.WeakReference

/**
 * Управляет PowerManager.WakeLock и Window FLAG_KEEP_SCREEN_ON с автоматическим
 * освобождением при уходе активности в фон, завершении работы и необработанных ошибках.
 */
class WakeLockController(
    context: Context,
    private val eventLog: SystemEventLog? = null,
) {
    private val powerManager =
        context.applicationContext.getSystemService(Context.POWER_SERVICE) as PowerManager
    private val mainHandler = Handler(Looper.getMainLooper())
    private val lock = Any()

    @Volatile
    private var wakeLock: PowerManager.WakeLock? = null

    @Volatile
    private var requestedEnabled = false

    @Volatile private var hostActive = false

    @Volatile
    private var releasedForError = false

    private var activeWindowRef: WeakReference<Window>? = null
    private var crashHookInstalled = false
    private var previousExceptionHandler: Thread.UncaughtExceptionHandler? = null
    private var installedExceptionHandler: Thread.UncaughtExceptionHandler? = null

    fun attachCrashSafetyHandler(window: Window?) {
        activeWindowRef = WeakReference(window)
        synchronized(lock) {
            if (crashHookInstalled) return
            previousExceptionHandler = Thread.getDefaultUncaughtExceptionHandler()
            val previous = previousExceptionHandler
            val handler = Thread.UncaughtExceptionHandler { thread, throwable ->
                try {
                    releaseOnError("uncaught_exception:${throwable.javaClass.simpleName}")
                } catch (_: Throwable) {
                    // Never mask original exception
                }
                previous?.uncaughtException(thread, throwable)
            }
            installedExceptionHandler = handler
            Thread.setDefaultUncaughtExceptionHandler(handler)
            crashHookInstalled = true
        }
    }

    fun detachCrashSafetyHandler() {
        synchronized(lock) {
            if (crashHookInstalled && Thread.getDefaultUncaughtExceptionHandler() === installedExceptionHandler) {
                Thread.setDefaultUncaughtExceptionHandler(previousExceptionHandler)
            }
            installedExceptionHandler = null
            previousExceptionHandler = null
            crashHookInstalled = false
            activeWindowRef?.clear()
        }
    }

    fun setEnabled(enabled: Boolean, window: Window?): JSONObject {
        if (window != null) {
            activeWindowRef = WeakReference(window)
        }
        requestedEnabled = enabled
        releasedForError = false
        val result = if (enabled && hostActive) {
            acquire(window)
        } else {
            releaseInternal(window, dropReference = false)
        }
        eventLog?.recordFromResult("wakelock", result)
        return result
    }

    fun reacquireIfNeeded(window: Window?) {
        if (window != null) {
            activeWindowRef = WeakReference(window)
        }
        if (hostActive && requestedEnabled && !releasedForError) {
            acquire(window)
        }
    }

    fun setHostActive(active: Boolean, window: Window?) {
        hostActive = active
        if (active) reacquireIfNeeded(window) else releaseOnPauseOrStop(window, false)
    }

    fun releaseOnPauseOrStop(window: Window?, isFinishing: Boolean) {
        if (isFinishing) {
            releaseAll(window)
        } else {
            val wasHeld = isActive()
            releaseInternal(window, dropReference = false)
            if (wasHeld) {
                eventLog?.record(
                    level = SystemEventLog.LEVEL_INFO,
                    category = "wakelock",
                    code = "WAKELOCK_PAUSED",
                    operation = "releaseOnPauseOrStop",
                    status = BridgeResult.STATUS_SUCCESS,
                    message = "WakeLock временно освобождён при переходе активности в фон",
                )
            }
        }
    }

    fun isActive(): Boolean {
        synchronized(lock) {
            return wakeLock?.isHeld == true
        }
    }

    fun releaseAll(window: Window?) {
        val wasHeld = isActive()
        requestedEnabled = false
        val res = releaseInternal(window, dropReference = true)
        if (wasHeld) {
            eventLog?.recordFromResult("wakelock", res)
        }
    }

    fun releaseOnError(reason: String = "error"): JSONObject {
        requestedEnabled = false
        releasedForError = true
        val res = releaseInternal(activeWindowRef?.get(), dropReference = true).apply {
            put("errorReason", reason)
        }
        eventLog?.record(
            level = SystemEventLog.LEVEL_ERROR,
            category = "wakelock",
            code = "WAKELOCK_ERROR_RELEASE",
            operation = "releaseOnError",
            status = BridgeResult.STATUS_ERROR,
            message = "WakeLock принудительно освобождён из-за сбоя: $reason",
        )
        return res
    }

    private fun acquire(window: Window?): JSONObject {
        return try {
            synchronized(lock) {
                val current = wakeLock ?: createWakeLock().also { wakeLock = it }
                if (!current.isHeld) {
                    current.acquire(MAX_WAKE_LOCK_TIMEOUT_MS)
                }
            }
            applyWindowKeepScreenOn(window, enabled = true)
            BridgeResult.success(
                operation = "setWakeLock",
                message = "WakeLock экрана активирован",
                extra = mapOf("enabled" to true),
            )
        } catch (ex: SecurityException) {
            releaseOnError("security_exception")
            BridgeResult.unavailable(
                operation = "setWakeLock",
                reason = ex.message ?: "Нет разрешения WAKE_LOCK",
                code = "WAKELOCK_PERMISSION_MISSING",
            )
        } catch (ex: Throwable) {
            releaseOnError("acquire_failure")
            BridgeResult.error(
                operation = "setWakeLock",
                reason = ex.message ?: "Ошибка активации WakeLock",
                code = "WAKELOCK_ACQUIRE_ERROR",
            )
        }
    }

    private fun releaseInternal(window: Window?, dropReference: Boolean): JSONObject {
        var releaseError: String? = null
        synchronized(lock) {
            val current = wakeLock
            if (current != null) {
                try {
                    if (current.isHeld) {
                        current.release()
                    }
                } catch (ex: Throwable) {
                    releaseError = ex.message ?: "Ошибка освобождения WakeLock"
                } finally {
                    if (dropReference) {
                        wakeLock = null
                    }
                }
            }
        }
        applyWindowKeepScreenOn(window, enabled = false)
        return if (releaseError == null) {
            BridgeResult.success(
                operation = "setWakeLock",
                message = "WakeLock экрана освобождён",
                extra = mapOf("enabled" to false),
            )
        } else {
            BridgeResult.error(
                operation = "setWakeLock",
                reason = releaseError ?: "Ошибка освобождения WakeLock",
                code = "WAKELOCK_RELEASE_ERROR",
                extra = mapOf("enabled" to false),
            )
        }
    }

    private fun applyWindowKeepScreenOn(window: Window?, enabled: Boolean) {
        if (window == null) return
        val applyAction = Runnable {
            try {
                if (enabled) {
                    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                } else {
                    window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                }
            } catch (_: Throwable) {
                // Window might already be detached
            }
        }
        if (Looper.getMainLooper().isCurrentThread) {
            applyAction.run()
        } else {
            mainHandler.post(applyAction)
        }
    }

    @Suppress("DEPRECATION")
    private fun createWakeLock(): PowerManager.WakeLock {
        val flags = PowerManager.SCREEN_BRIGHT_WAKE_LOCK or PowerManager.ON_AFTER_RELEASE
        return powerManager.newWakeLock(flags, WAKE_LOCK_TAG).apply {
            setReferenceCounted(false)
        }
    }

    companion object {
        private const val WAKE_LOCK_TAG = "MoonDrive:ScreenWakeLock"
        private const val MAX_WAKE_LOCK_TIMEOUT_MS = 4L * 60L * 60L * 1000L
    }
}
