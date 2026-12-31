package com.moondrive.launcher

import android.app.Activity
import android.app.ActivityOptions
import android.app.AlertDialog
import android.appwidget.AppWidgetHost
import android.appwidget.AppWidgetHostView
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProviderInfo
import android.content.*
import android.content.pm.PackageManager
import android.graphics.Rect
import android.os.Build
import android.os.Bundle
import android.view.View
import android.webkit.WebView
import android.widget.FrameLayout
import com.moondrive.launcher.bridge.NativeEventDispatcher
import org.json.JSONObject
import kotlin.math.roundToInt

/** WebView owns layout. Only the visible content rectangle gets a native child, never an overlay permission. */
class OpenCockpit(
    private val activity: Activity, private val root: FrameLayout, private val web: WebView,
    private val events: NativeEventDispatcher, restored: Bundle?,
) {
    private val prefs = activity.getSharedPreferences("md_open_cockpit", Context.MODE_PRIVATE)
    private val manager = AppWidgetManager.getInstance(activity)
    private val host = AppWidgetHost(activity, 2100)
    private val pm = activity.packageManager
    private var active = false
    private var listening = false
    private var pending = restored?.getString("md_widget_request")?.let { JSONObject(it) }
    private var picker: AlertDialog? = null
    private val tiles = mutableMapOf<Int, View>()
    private val geometry = mutableMapOf<Int, Rect>()
    private val failedPanels = mutableSetOf<Int>()
    private val panels = mutableMapOf<Int, AppPanel>()
    private val slots = 1..3
    private val freeform get() = Build.VERSION.SDK_INT >= 24 &&
        pm.hasSystemFeature(PackageManager.FEATURE_FREEFORM_WINDOW_MANAGEMENT)
    private fun widget(slot: Int) = prefs.getInt("id$slot", -1)
    private fun pkg(slot: Int) = prefs.getString("pkg$slot", "").orEmpty()

    private val packages = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            val name = intent.data?.schemeSpecificPart ?: return
            if (intent.getBooleanExtra(Intent.EXTRA_REPLACING, false)) return
            for (slot in slots) if (pkg(slot) == name) {
                if (intent.action == Intent.ACTION_PACKAGE_REMOVED) store(slot, "", -1)
                else { remove(slot); failedPanels.remove(slot); refresh(slot) }
            }
        }
    }

    init {
        val old = prefs.getInt("pending", -1)
        if (old > 0 && pending?.optInt("id") != old && slots.none { widget(it) == old }) {
            discard(old)
            prefs.edit().remove("pending").apply()
        }
        runCatching {
            androidx.core.content.ContextCompat.registerReceiver(activity, packages, IntentFilter().apply {
                addAction(Intent.ACTION_PACKAGE_REMOVED)
                addAction(Intent.ACTION_PACKAGE_ADDED)
                addAction(Intent.ACTION_PACKAGE_REPLACED)
                addDataScheme("package")
            }, androidx.core.content.ContextCompat.RECEIVER_NOT_EXPORTED)
        }
    }

    fun save(out: Bundle) { pending?.let { out.putString("md_widget_request", it.toString()) } }

    fun setActive(value: Boolean) {
        active = value
        if (!active) {
            geometry.clear()
            slots.forEach { remove(it) }
        } else slots.forEach { refresh(it) }
    }

    fun close() {
        setActive(false)
        picker?.dismiss()
        runCatching { activity.unregisterReceiver(packages) }
        if (activity.isFinishing) cancel()
    }

    private fun discard(id: Int) { if (id > 0) runCatching { host.deleteAppWidgetId(id) } }

    private fun remove(slot: Int) {
        panels.remove(slot)?.close()
        tiles.remove(slot)?.let { root.removeView(it) }
        if (listening && tiles.values.none { it is AppWidgetHostView }) {
            runCatching { host.stopListening() }
            listening = false
        }
    }

    private fun store(slot: Int, name: String, id: Int) {
        val old = widget(slot)
        remove(slot)
        failedPanels.remove(slot)
        prefs.edit().putString("pkg$slot", name).putInt("id$slot", id).apply()
        if (old != id) discard(old)
        refresh(slot)
    }

    private fun state(slot: Int, mode: String, label: String = "", error: String = "") {
        events.dispatch("moondrive:panel", JSONObject().put("slot", slot).put("mode", mode)
            .put("label", label.take(96)).put("error", error).put("window", freeform)
            .put("bound", widget(slot) > 0).put("app", pkg(slot).isNotEmpty())
            .put("launch", pkg(slot).isNotEmpty() && runCatching { pm.getLaunchIntentForPackage(pkg(slot)) != null }.getOrDefault(false)))
    }

    private fun refresh(slot: Int, error: String = "") {
        val id = widget(slot)
        val name = pkg(slot)
        if (name.isEmpty()) return state(slot, "empty", error = error)
        val info = if (id > 0) runCatching { manager.getAppWidgetInfo(id) }.getOrNull() else null
        val label = runCatching { info?.loadLabel(pm) ?: pm.getApplicationLabel(pm.getApplicationInfo(name, 0)).toString() }
            .getOrElse { name }
        val rect = geometry[slot]
        if (id > 0 && (info == null || info.provider.packageName != name)) {
            remove(slot)
            return state(slot, "missing", label, "missing")
        }
        if (active && rect != null && !tiles.containsKey(slot)) {
            try {
                if (info != null) {
                    if (!listening) { host.startListening(); listening = true }
                    val view = host.createView(activity, id, info)
                    tiles[slot] = view
                    root.addView(view, params(rect))
                    sizeWidget(view, rect)
                } else if (Build.VERSION.SDK_INT >= 30 && slot !in failedPanels) {
                    val panel = AppPanel.create(activity, name) {
                        if (panels.containsKey(slot)) {
                            failedPanels.add(slot)
                            remove(slot)
                            refresh(slot, "panel")
                        }
                    }
                    if (panel != null) {
                        panels[slot] = panel
                        tiles[slot] = panel.view
                        root.addView(panel.view, params(rect))
                    } else failedPanels.add(slot)
                }
            } catch (_: Exception) {
                remove(slot)
                failedPanels.add(slot)
                return state(slot, "fallback", label, "failed")
            }
        }
        state(slot, when {
            info != null -> "widget"
            slot in panels -> "panel"
            else -> "fallback"
        }, label, error)
    }

    private fun params(r: Rect) = FrameLayout.LayoutParams(r.width(), r.height()).apply {
        leftMargin = r.left
        topMargin = r.top
    }

    @Suppress("DEPRECATION")
    private fun sizeWidget(view: AppWidgetHostView, r: Rect) {
        val density = activity.resources.displayMetrics.density
        val w = (r.width() / density).roundToInt().coerceAtLeast(1)
        val h = (r.height() / density).roundToInt().coerceAtLeast(1)
        if (Build.VERSION.SDK_INT >= 31) view.updateAppWidgetSize(android.os.Bundle(), listOf(android.util.SizeF(w.toFloat(), h.toFloat())))
        else view.updateAppWidgetSize(null, w, h, w, h)
    }

    private fun layout(slot: Int, data: JSONObject) {
        if (!active || !web.isShown) return
        val w = web.width
        val h = web.height
        fun pos(key: String, total: Int) = (data.getDouble(key).coerceIn(0.0, 1.0) * total).roundToInt()
        val rect = Rect(pos("l",w),pos("t",h),pos("r",w),pos("b",h))
        if (rect.width() < 12 || rect.height() < 12) { hide(slot); return }
        if (rect == geometry[slot] && tiles.containsKey(slot)) return
        geometry[slot] = rect
        val v = tiles[slot]
        if (v == null) refresh(slot) else {
            v.layoutParams = params(rect)
            if (v is AppWidgetHostView) sizeWidget(v, rect)
        }
    }

    private fun hide(slot: Int) { geometry.remove(slot); remove(slot) }

    fun command(action: String, slot: Int, raw: String) {
        if (slot !in slots || activity.isFinishing || activity.isDestroyed) return
        if (action == "hide") return hide(slot)
        if (!active) return
        try {
            val data = JSONObject(raw)
            when (action) {
                "status" -> refresh(slot)
                "layout" -> layout(slot, data)
                "apps", "widgets" -> if (pending == null) choose(slot, action == "widgets", data)
                "clear" -> if (pending == null) store(slot, "", -1)
                "configure" -> if (pending == null && widget(slot) > 0) configure(slot, widget(slot), false)
                "launch", "window" -> launch(slot, action == "window")
            }
        } catch (_: Exception) { refresh(slot, "failed") }
    }

    private fun choose(slot: Int, widgets: Boolean, data: JSONObject) {
        if (picker?.isShowing == true) return
        val rows = mutableListOf<Pair<String, () -> Unit>>()
        val name = if (data.optBoolean("same")) pkg(slot) else ""
        if (widgets) {
            manager.installedProviders.filter { p ->
                (p.widgetCategory and AppWidgetProviderInfo.WIDGET_CATEGORY_HOME_SCREEN) != 0 &&
                    (name.isEmpty() || p.provider.packageName == name)
            }.forEach { p ->
                val title = runCatching { p.loadLabel(pm) }.getOrNull() ?: p.provider.shortClassName
                rows.add("$title · ${p.provider.packageName}" to { bind(slot, p) })
            }
        } else {
            val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
            pm.queryIntentActivities(intent, 0).distinctBy { it.activityInfo.packageName }.forEach {
                val packageName = it.activityInfo.packageName
                if (packageName != activity.packageName && it.activityInfo.exported && it.activityInfo.enabled) {
                    rows.add(it.loadLabel(pm).toString() to { store(slot, packageName, -1) })
                }
            }
        }
        if (rows.isEmpty()) { refresh(slot, "none"); return }
        rows.sortBy { it.first.lowercase() }
        picker = AlertDialog.Builder(activity).setTitle(data.optString("title").take(100))
            .setItems(rows.map { it.first }.toTypedArray()) { _, which ->
                if (active && pending == null) try { rows[which].second() }
                catch (_: Exception) { cancel(); refresh(slot, "failed") }
            }.setNegativeButton(android.R.string.cancel, null).show()
    }

    private fun bind(slot: Int, provider: AppWidgetProviderInfo) {
        val id = host.allocateAppWidgetId()
        if (id <= 0) return refresh(slot, "failed")
        pending = JSONObject().put("slot",slot).put("id",id).put("new",true)
            .put("component",provider.provider.flattenToString()).put("request",BIND)
        prefs.edit().putInt("pending", id).apply()
        if (manager.bindAppWidgetIdIfAllowed(id, provider.provider)) configure(slot, id, true)
        else activity.startActivityForResult(Intent(AppWidgetManager.ACTION_APPWIDGET_BIND)
            .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID,id)
            .putExtra(AppWidgetManager.EXTRA_APPWIDGET_PROVIDER, provider.provider), BIND)
    }

    private fun configure(slot: Int, id: Int, fresh: Boolean) {
        val info = manager.getAppWidgetInfo(id) ?: error("missing")
        if (fresh && pending?.optString("component") != info.provider.flattenToString()) error("provider")
        if (info.configure == null) {
            if (fresh) finish(slot, id) else refresh(slot,"noConfig")
            return
        }
        pending = JSONObject().put("slot",slot).put("id",id).put("new",fresh)
            .put("component",info.provider.flattenToString()).put("request",CONFIG)
        host.startAppWidgetConfigureActivityForResult(activity, id, 0, CONFIG, null)
    }

    private fun finish(slot: Int, id: Int) {
        val info = manager.getAppWidgetInfo(id) ?: error("missing")
        check(pending?.optString("component") == info.provider.flattenToString())
        store(slot, info.provider.packageName, id)
        prefs.edit().remove("pending").apply()
        pending = null
    }

    private fun cancel() {
        val request = pending ?: return
        if (request.optBoolean("new")) discard(request.optInt("id"))
        pending = null
        prefs.edit().remove("pending").apply()
    }

    fun result(code: Int, resultCode: Int, data: Intent?): Boolean {
        if (code != BIND && code != CONFIG) return false
        val request = pending ?: return true
        if (request.optInt("request") != code) return true
        val slot = request.getInt("slot")
        val id = request.getInt("id")
        try {
            if (resultCode != Activity.RESULT_OK || (data?.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID,id) ?: id) != id) {
                cancel(); refresh(slot, "cancel")
            } else if (code == BIND) configure(slot, id, true)
            else finish(slot, id)
        } catch (_: Exception) { cancel(); refresh(slot, "failed") }
        return true
    }

    private fun launch(slot: Int, window: Boolean) {
        val name = pkg(slot)
        if (name.isEmpty() || name == activity.packageName) return
        val intent = pm.getLaunchIntentForPackage(name) ?: return refresh(slot, "missing")
        check(intent.component?.packageName == name)
        val r = geometry[slot]
        if (Build.VERSION.SDK_INT >= 24 && window && freeform && r != null) {
            val xy = IntArray(2)
            web.getLocationOnScreen(xy)
            val bounds = Rect(r).apply { offset(xy[0], xy[1]) }
            val options = ActivityOptions.makeBasic().setLaunchBounds(bounds)
            if (runCatching { activity.startActivity(intent, options.toBundle()) }.isSuccess) return
        }
        activity.startActivity(intent)
    }

    private companion object { const val BIND = 0x51A1; const val CONFIG = 0x51A2 }
}
