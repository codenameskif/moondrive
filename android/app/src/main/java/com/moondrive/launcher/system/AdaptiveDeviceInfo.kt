package com.moondrive.launcher.system

import android.app.ActivityManager
import android.content.Context
import android.os.Build
import android.os.PowerManager
import android.os.StatFs
import androidx.webkit.WebViewCompat
import org.json.JSONObject

/** Native capabilities are more reliable than navigator.deviceMemory on OEM WebViews. */
object AdaptiveDeviceInfo {
    fun snapshot(context: Context): JSONObject {
        val am = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
        val memory = ActivityManager.MemoryInfo()
        val hasMemory = runCatching { am?.getMemoryInfo(memory); am != null }.getOrDefault(false)
        val webView = runCatching { WebViewCompat.getCurrentWebViewPackage(context)?.versionName }.getOrNull()
        return JSONObject().apply {
            put("sdkInt", Build.VERSION.SDK_INT)
            put("manufacturer", Build.MANUFACTURER.orEmpty())
            put("model", Build.MODEL.orEmpty())
            put("cpuCores", Runtime.getRuntime().availableProcessors())
            runCatching { put("freeStorageMb",StatFs(context.filesDir.absolutePath).availableBytes/1048576L) }
            if (Build.VERSION.SDK_INT >= 29) {
                runCatching { (context.getSystemService(Context.POWER_SERVICE) as? PowerManager)?.let { put("thermalStatus",it.currentThermalStatus) } }
            }
            if (webView != null) put("webViewVersion", webView)
            if (am != null) put("lowRam", am.isLowRamDevice)
            if (hasMemory) {
                put("totalRamMb", (memory.totalMem / 1048576L).toInt())
                put("availableRamMb", (memory.availMem / 1048576L).toInt())
                put("lowMemory", memory.lowMemory)
            }
        }
    }
}
