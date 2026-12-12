package com.moondrive.launcher

import android.app.Activity
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle

/**
 * Временная скрытая HOME-активность (отключена по умолчанию в AndroidManifest).
 * На Android 6–9 её кратковременное включение заставляет PackageManager сбросить
 * закешированный выбор старого лаунчера «Всегда» и гарантированно открыть нативный
 * системный диалог выбора домашнего экрана.
 */
class FakeHomeActivity : Activity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        disable(this)
        finish()
    }

    companion object {
        fun componentName(context: Context): ComponentName =
            ComponentName(context.packageName, FakeHomeActivity::class.java.name)

        fun enable(context: Context): Boolean {
            return try {
                val pm = context.applicationContext.packageManager
                val component = componentName(context)
                pm.setComponentEnabledSetting(
                    component,
                    PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
                    PackageManager.DONT_KILL_APP,
                )
                true
            } catch (_: Exception) {
                false
            }
        }

        fun disable(context: Context) {
            try {
                val pm = context.applicationContext.packageManager
                val component = componentName(context)
                val state = pm.getComponentEnabledSetting(component)
                if (state != PackageManager.COMPONENT_ENABLED_STATE_DISABLED) {
                    pm.setComponentEnabledSetting(
                        component,
                        PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                        PackageManager.DONT_KILL_APP,
                    )
                }
            } catch (_: Exception) {
            }
        }

        fun createHomeIntent(): Intent =
            Intent(Intent.ACTION_MAIN).apply {
                addCategory(Intent.CATEGORY_HOME)
            }
    }
}
