package com.moondrive.launcher.system

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.media.AudioManager
import android.net.Uri
import android.provider.Settings
import android.view.Gravity
import android.view.ViewGroup
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ListView
import android.widget.TextView
import android.widget.Toast
import com.moondrive.launcher.R
import java.util.concurrent.Executor

/** Independent native HOME fallback: no JavaScript, WebView, GPU map, or network required. */
class AdaptiveRecoveryView(
    private val activity: Activity,
    executor: Executor,
    private val retry: () -> Unit,
) : LinearLayout(activity) {
    private data class Entry(val label: String, val pkg: String)
    private var entries: List<Entry> = emptyList()
    private val list = ListView(activity)
    private val adapter = object : ArrayAdapter<String>(activity, android.R.layout.simple_list_item_1) {
        override fun getView(position: Int, convertView: android.view.View?, parent: ViewGroup): android.view.View {
            val view = super.getView(position, convertView, parent)
            (view as? TextView)?.setTextColor(Color.parseColor("#17212D"))
            return view
        }
    }
    private var disposed = false
    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()
    init {
        orientation = VERTICAL
        setBackgroundColor(Color.parseColor("#131922"))
        setPadding(dp(12), dp(10), dp(12), dp(8))
        layoutParams = ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        val title = TextView(activity).apply {
            text = resources.getString(R.string.adaptive_recovery_title)
            setTextColor(Color.WHITE); textSize = 20f
        }
        addView(title)
        val hint = TextView(activity).apply {
            text = resources.getString(R.string.adaptive_recovery_hint)
            setTextColor(Color.parseColor("#C4CCD6")); textSize = 13f
        }
        addView(hint)
        fun row(): LinearLayout = LinearLayout(activity).apply { orientation = HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
        fun action(parent: LinearLayout, label: Int, click: () -> Unit) {
            val button = Button(activity).apply {
                text = resources.getString(label); minHeight = dp(48); isAllCaps = false
                setOnClickListener { click() }
            }
            parent.addView(button, LinearLayout.LayoutParams(0, dp(52), 1f))
        }
        val actions = row()
        action(actions, R.string.adaptive_recovery_retry, retry)
        action(actions, R.string.adaptive_recovery_settings) { open(Intent(Settings.ACTION_SETTINGS)) }
        action(actions, R.string.adaptive_recovery_navigation) { open(Intent(Intent.ACTION_VIEW, Uri.parse("geo:0,0"))) }
        addView(actions)
        val audio = row()
        action(audio, R.string.adaptive_recovery_volume_down) { adjustVolume(AudioManager.ADJUST_LOWER) }
        action(audio, R.string.adaptive_recovery_volume_up) { adjustVolume(AudioManager.ADJUST_RAISE) }
        addView(audio)
        val applications = TextView(activity).apply {
            text = resources.getString(R.string.adaptive_recovery_apps); textSize = 15f
            setTextColor(Color.WHITE); setPadding(0,dp(5),0,dp(5))
        }
        addView(applications)
        list.adapter = adapter
        list.setBackgroundColor(Color.parseColor("#FFFFFF"))
        list.setOnItemClickListener { _, _, position, _ ->
            val entry = entries.getOrNull(position) ?: return@setOnItemClickListener
            open(activity.packageManager.getLaunchIntentForPackage(entry.pkg))
        }
        addView(list, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        // Enumerate only launcher packages, no icons/bitmaps, off the UI thread.
        runCatching {
            executor.execute {
                val pm = activity.packageManager
                val result = runCatching {
                    pm.queryIntentActivities(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0)
                        .filter { it.activityInfo.packageName != activity.packageName }
                        .map { Entry(it.loadLabel(pm).toString(), it.activityInfo.packageName) }
                        .distinctBy { it.pkg }.sortedBy { it.label.lowercase() }
                }.getOrDefault(emptyList())
                activity.runOnUiThread {
                    if (!disposed && !activity.isFinishing && !activity.isDestroyed) {
                        entries = result
                        adapter.clear(); adapter.addAll(result.map { it.label }); adapter.notifyDataSetChanged()
                    }
                }
            }
        }
    }
    private fun open(intent: Intent?) {
        if (intent == null || runCatching { activity.startActivity(intent) }.isFailure) {
            Toast.makeText(activity, R.string.adaptive_recovery_unavailable, Toast.LENGTH_SHORT).show()
        }
    }
    private fun adjustVolume(direction: Int) {
        runCatching {
            val audio = activity.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
            audio?.adjustStreamVolume(AudioManager.STREAM_MUSIC, direction, AudioManager.FLAG_SHOW_UI)
        }
    }
    fun dispose() { disposed = true }
}
