package com.moondrive.launcher

import android.app.Notification
import android.content.Intent
import android.service.notification.StatusBarNotification
import org.json.JSONArray
import org.json.JSONObject

/** Ephemeral, bounded handoff. No notification history or external intents sent to JS. */
object ConnectedNav {
    private val packages = setOf("com.google.android.apps.maps", "ru.yandex.yandexmaps",
        "ru.yandex.yandexnavi", "ru.dublgis.dgismobile", "com.headunit.nav.public", "com.headunit.nav.play")
    private val active = linkedMapOf<String, JSONObject>()
    private var pending: String? = null
    @Synchronized fun accept(intent: Intent?) {
        if (intent == null || intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return
        val text = runCatching {
            when (intent.action) {
                Intent.ACTION_SEND -> if (intent.type == "text/plain") intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString() else null
                Intent.ACTION_VIEW, "android.intent.action.NAVIGATE" -> intent.dataString
                else -> null
            }
        }.getOrNull() ?: return
        if (text.length in 1..4096) pending = text
    }
    @Synchronized fun take(): String = pending.orEmpty().also { pending = null }
    @Synchronized fun clear() = active.clear()
    @Synchronized fun update(s: StatusBarNotification?, removed: Boolean = false) {
        if (s == null || s.packageName !in packages) return
        active.remove(s.key)
        if (removed) return
        runCatching {
            val n = s.notification
            if (!s.isOngoing && n.category != "navigation") return
            val fields = listOf(Notification.EXTRA_TITLE, Notification.EXTRA_TEXT, Notification.EXTRA_BIG_TEXT,
                Notification.EXTRA_SUB_TEXT, Notification.EXTRA_INFO_TEXT).mapNotNull {
                n.extras.getCharSequence(it)?.toString()?.take(240)
            }.distinct()
            if (fields.isEmpty()) return
            active[s.key] = JSONObject().put("pkg", s.packageName).put("lines", JSONArray(fields))
            if (active.size > 8) active.remove(active.keys.first())
        }
    }
    @Synchronized fun current() = JSONArray(active.values.toList().asReversed()).toString()
}
