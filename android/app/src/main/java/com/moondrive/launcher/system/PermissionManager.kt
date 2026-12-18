package com.moondrive.launcher.system

import android.Manifest
import android.app.Activity
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import com.moondrive.launcher.media.MoonDriveMediaListenerService
import org.json.JSONArray
import org.json.JSONObject

/**
 * Единый менеджер разрешений Android (runtime и специальные системные разрешения):
 * - Location, Bluetooth (Android <= 11 / 12+), POST_NOTIFICATIONS (Android 13+);
 * - WRITE_SETTINGS и NotificationListenerService;
 * - определение постоянного отказа («Не спрашивать снова»);
 * - переход к системным настройкам и повторная проверка при возврате.
 */
class PermissionManager(context: Context) {

    private val appContext = context.applicationContext
    private val prefs = appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    @Volatile
    private var pendingSettingsKey: String? = null

    @Volatile
    private var lastSnapshotStates: Map<String, String> = emptyMap()

    data class PermissionDescriptor(
        val key: String,
        val label: String,
        val description: String,
        val kind: Kind,
        val group: String = GROUP_DRIVING,
        val priority: String = PRIORITY_ESSENTIAL,
        val androidPermissions: List<String> = emptyList(),
    ) {
        enum class Kind {
            RUNTIME,
            SPECIAL,
        }
    }

    data class PermissionSnapshotItem(
        val key: String,
        val label: String,
        val description: String,
        val kind: String,
        val group: String,
        val priority: String,
        val granted: Boolean,
        val permanentlyDenied: Boolean,
        val canRequestInApp: Boolean,
        val requiresSystemSettings: Boolean,
        val status: String,
    ) {
        fun toJson(): JSONObject = JSONObject().apply {
            put("key", key)
            put("label", label)
            put("description", description)
            put("kind", kind)
            put("group", group)
            put("priority", priority)
            put("granted", granted)
            put("permanentlyDenied", permanentlyDenied)
            put("canRequestInApp", canRequestInApp)
            put("requiresSystemSettings", requiresSystemSettings)
            put("status", status)
        }
    }

    fun getDescriptors(): List<PermissionDescriptor> {
        val btPerms = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            listOf(
                Manifest.permission.BLUETOOTH_CONNECT,
                Manifest.permission.BLUETOOTH_SCAN,
            )
        } else {
            emptyList()
        }

        val notificationPerms = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            listOf(Manifest.permission.POST_NOTIFICATIONS)
        } else {
            emptyList()
        }

        val phonePerms = buildList {
            add(Manifest.permission.CALL_PHONE)
            add(Manifest.permission.READ_CONTACTS)
            add(Manifest.permission.READ_CALL_LOG)
            add(Manifest.permission.READ_PHONE_STATE)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                add(Manifest.permission.ANSWER_PHONE_CALLS)
            }
        }

        return listOf(
            PermissionDescriptor(
                key = KEY_LOCATION,
                label = "Геолокация (GPS)",
                description = "Скорость по спутникам, координаты, погода и список Wi-Fi сетей",
                kind = PermissionDescriptor.Kind.RUNTIME,
                group = GROUP_DRIVING,
                priority = PRIORITY_ESSENTIAL,
                androidPermissions = listOf(
                    Manifest.permission.ACCESS_FINE_LOCATION,
                    Manifest.permission.ACCESS_COARSE_LOCATION,
                ),
            ),
            PermissionDescriptor(
                key = KEY_BLUETOOTH,
                label = "Bluetooth (OBD-II и аудио)",
                description = "Адаптеры ELM327, спаренные телефоны и профили A2DP/HFP",
                kind = PermissionDescriptor.Kind.RUNTIME,
                group = GROUP_DRIVING,
                priority = PRIORITY_ESSENTIAL,
                androidPermissions = btPerms,
            ),
            PermissionDescriptor(
                key = KEY_PHONE,
                label = "Телефон и контакты",
                description = "Звонки за рулём, адресная книга и журнал вызовов",
                kind = PermissionDescriptor.Kind.RUNTIME,
                group = GROUP_DRIVING,
                priority = PRIORITY_RECOMMENDED,
                androidPermissions = phonePerms,
            ),
            PermissionDescriptor(
                key = KEY_NOTIFICATIONS,
                label = "Уведомления системы",
                description = "Уведомления OBD-II, фоновые сервисы и оповещения на Android 13+",
                kind = PermissionDescriptor.Kind.RUNTIME,
                group = GROUP_SYSTEM,
                priority = PRIORITY_RECOMMENDED,
                androidPermissions = notificationPerms,
            ),
            PermissionDescriptor(
                key = KEY_WRITE_SETTINGS,
                label = "Системная яркость экрана",
                description = "Автоматическая и ручная регулировка яркости дисплея ГУ",
                kind = PermissionDescriptor.Kind.SPECIAL,
                group = GROUP_SYSTEM,
                priority = PRIORITY_ESSENTIAL,
            ),
            PermissionDescriptor(
                key = KEY_NOTIFICATION_LISTENER,
                label = "Доступ к медиапотоку",
                description = "Отображение треков и управление внешними плеерами",
                kind = PermissionDescriptor.Kind.SPECIAL,
                group = GROUP_SYSTEM,
                priority = PRIORITY_ESSENTIAL,
            ),
            PermissionDescriptor(
                key = KEY_BATTERY_OPTIMIZATION,
                label = "Работа без сна (батарея)",
                description = "Защита GPS, OBD-II и медиамоста от остановки системой Android",
                kind = PermissionDescriptor.Kind.SPECIAL,
                group = GROUP_SYSTEM,
                priority = PRIORITY_RECOMMENDED,
            ),
            PermissionDescriptor(
                key = KEY_INSTALL_PACKAGES,
                label = "Установка обновлений APK",
                description = "Прямое обновление MoonDrive из приложения без браузера",
                kind = PermissionDescriptor.Kind.SPECIAL,
                group = GROUP_SYSTEM,
                priority = PRIORITY_RECOMMENDED,
            ),
        )
    }

    fun isGranted(key: String): Boolean {
        return when (key) {
            KEY_LOCATION -> hasAnyPermission(
                Manifest.permission.ACCESS_FINE_LOCATION,
                Manifest.permission.ACCESS_COARSE_LOCATION,
            )
            KEY_BLUETOOTH -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    hasAllPermissions(
                        Manifest.permission.BLUETOOTH_CONNECT,
                        Manifest.permission.BLUETOOTH_SCAN,
                    )
                } else {
                    true
                }
            }
            KEY_NOTIFICATIONS -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    hasAllPermissions(Manifest.permission.POST_NOTIFICATIONS)
                } else {
                    true
                }
            }
            KEY_PHONE -> {
                val baseGranted = hasAllPermissions(
                    Manifest.permission.CALL_PHONE,
                    Manifest.permission.READ_CONTACTS,
                    Manifest.permission.READ_CALL_LOG,
                    Manifest.permission.READ_PHONE_STATE,
                )
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    baseGranted && hasAllPermissions(Manifest.permission.ANSWER_PHONE_CALLS)
                } else {
                    baseGranted
                }
            }
            KEY_WRITE_SETTINGS -> canWriteSettings()
            KEY_NOTIFICATION_LISTENER -> isNotificationListenerEnabled()
            KEY_BATTERY_OPTIMIZATION -> isIgnoringBatteryOptimizations()
            KEY_INSTALL_PACKAGES -> canRequestPackageInstalls()
            else -> false
        }
    }

    fun canRequestPackageInstalls(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            try {
                appContext.packageManager.canRequestPackageInstalls()
            } catch (_: Exception) {
                true
            }
        } else {
            true
        }
    }

    fun canWriteSettings(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            Settings.System.canWrite(appContext)
        } else {
            true
        }
    }

    fun isIgnoringBatteryOptimizations(): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true
        return try {
            val pm = appContext.getSystemService(Context.POWER_SERVICE) as? PowerManager
            pm?.isIgnoringBatteryOptimizations(appContext.packageName) == true
        } catch (_: Exception) {
            true
        }
    }

    fun isNotificationListenerEnabled(): Boolean {
        return try {
            val enabled = Settings.Secure.getString(
                appContext.contentResolver,
                "enabled_notification_listeners",
            ) ?: return false
            val serviceComponent = ComponentName(appContext, MoonDriveMediaListenerService::class.java)
            val fullName = serviceComponent.flattenToString()
            val shortName = serviceComponent.flattenToShortString()
            enabled.split(':').any { rawEntry ->
                val entry = rawEntry.trim()
                entry.equals(fullName, ignoreCase = false) ||
                    entry.equals(shortName, ignoreCase = false) ||
                    entry.startsWith("${appContext.packageName}/")
            }
        } catch (_: Exception) {
            false
        }
    }

    fun buildSnapshot(activity: Activity?): List<PermissionSnapshotItem> {
        return getDescriptors().map { desc ->
            when (desc.kind) {
                PermissionDescriptor.Kind.RUNTIME -> buildRuntimeSnapshot(desc, activity)
                PermissionDescriptor.Kind.SPECIAL -> buildSpecialSnapshot(desc)
            }
        }
    }

    fun getSnapshotJson(
        activity: Activity?,
        recheckedAfterSettings: Boolean = false,
        checkedKey: String? = null,
        changedKeys: List<String> = emptyList(),
    ): JSONObject {
        val items = buildSnapshot(activity)
        val currentMap = items.associate { it.key to it.status }
        lastSnapshotStates = currentMap

        val array = JSONArray()
        var grantedCount = 0
        var deniedCount = 0
        var permanentlyDeniedCount = 0
        var specialPendingCount = 0

        for (item in items) {
            array.put(item.toJson())
            if (item.granted) {
                grantedCount++
            } else if (item.kind == "special") {
                specialPendingCount++
            } else {
                deniedCount++
                if (item.permanentlyDenied) permanentlyDeniedCount++
            }
        }

        return JSONObject().apply {
            put("permissions", array)
            put("allGranted", grantedCount == items.size)
            put("allRuntimeGranted", deniedCount == 0)
            put("recheckedAfterSettings", recheckedAfterSettings)
            if (checkedKey != null) put("checkedKey", checkedKey)
            if (changedKeys.isNotEmpty()) {
                put("changedKeys", JSONArray(changedKeys))
            }
            put(
                "summary",
                JSONObject().apply {
                    put("total", items.size)
                    put("granted", grantedCount)
                    put("deniedRuntime", deniedCount)
                    put("permanentlyDeniedRuntime", permanentlyDeniedCount)
                    put("pendingSpecial", specialPendingCount)
                },
            )
        }
    }

    fun getMissingRuntimePermissionsForKeys(keys: List<String>?): Array<String> {
        val targetDescriptors = if (keys.isNullOrEmpty()) {
            getDescriptors().filter { it.kind == PermissionDescriptor.Kind.RUNTIME }
        } else {
            val wanted = keys.toSet()
            getDescriptors().filter {
                it.kind == PermissionDescriptor.Kind.RUNTIME && wanted.contains(it.key)
            }
        }

        val missing = LinkedHashSet<String>()
        for (desc in targetDescriptors) {
            for (perm in desc.androidPermissions) {
                if (ContextCompat.checkSelfPermission(appContext, perm) != PackageManager.PERMISSION_GRANTED) {
                    missing.add(perm)
                }
            }
        }
        return missing.toTypedArray()
    }

    fun markPermissionsRequested(permissions: Array<String>) {
        if (permissions.isEmpty()) return
        val editor = prefs.edit()
        for (perm in permissions) {
            editor.putBoolean(askedPrefKey(perm), true)
        }
        editor.apply()
    }

    fun processRuntimeRequestResult(
        activity: Activity,
        grants: Map<String, Boolean>,
    ): JSONObject {
        val grantedList = JSONArray()
        val deniedList = JSONArray()
        val permanentlyDeniedList = JSONArray()

        for ((perm, isGranted) in grants) {
            if (isGranted) {
                grantedList.put(perm)
            } else {
                deniedList.put(perm)
                if (!ActivityCompat.shouldShowRequestPermissionRationale(activity, perm)) {
                    permanentlyDeniedList.put(perm)
                }
            }
        }

        val snapshot = getSnapshotJson(activity)
        return snapshot.apply {
            put("lastRequest", JSONObject().apply {
                put("granted", grantedList)
                put("denied", deniedList)
                put("permanentlyDenied", permanentlyDeniedList)
                put("hasDenied", deniedList.length() > 0)
                put("hasPermanentlyDenied", permanentlyDeniedList.length() > 0)
            })
        }
    }

    fun hasPendingSettingsReturn(): Boolean = pendingSettingsKey != null

    fun markPendingSettingsReturn(key: String) {
        pendingSettingsKey = key
    }

    fun consumeSettingsReturn(activity: Activity?): Pair<String?, JSONObject?> {
        val previous = lastSnapshotStates
        val checkedKey = pendingSettingsKey
        pendingSettingsKey = null

        val currentItems = buildSnapshot(activity)
        val changedKeys = currentItems
            .filter { previous[it.key] != null && previous[it.key] != it.status }
            .map { it.key }

        if (checkedKey == null && changedKeys.isEmpty()) {
            return null to null
        }

        val snapshot = getSnapshotJson(
            activity = activity,
            recheckedAfterSettings = true,
            checkedKey = checkedKey,
            changedKeys = changedKeys,
        )
        return checkedKey to snapshot
    }

    fun buildSpecialSettingsIntent(key: String): Intent {
        val primary = when (key) {
            KEY_WRITE_SETTINGS -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    Intent(Settings.ACTION_MANAGE_WRITE_SETTINGS).apply {
                        data = Uri.parse("package:${appContext.packageName}")
                    }
                } else {
                    Intent(Settings.ACTION_DISPLAY_SETTINGS)
                }
            }
            KEY_NOTIFICATION_LISTENER -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS).apply {
                        putExtra(
                            Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME,
                            ComponentName(appContext, MoonDriveMediaListenerService::class.java)
                                .flattenToString(),
                        )
                    }
                } else {
                    Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
                }
            }
            KEY_BATTERY_OPTIMIZATION -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    val requestIntent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                        data = Uri.parse("package:${appContext.packageName}")
                    }
                    if (requestIntent.resolveActivity(appContext.packageManager) != null) {
                        requestIntent
                    } else {
                        Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
                    }
                } else {
                    buildAppDetailsIntent()
                }
            }
            KEY_INSTALL_PACKAGES -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    val installIntent = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES).apply {
                        data = Uri.parse("package:${appContext.packageName}")
                    }
                    if (installIntent.resolveActivity(appContext.packageManager) != null) {
                        installIntent
                    } else {
                        buildAppDetailsIntent()
                    }
                } else {
                    Intent(Settings.ACTION_SECURITY_SETTINGS)
                }
            }
            KEY_LOCATION_SOURCE -> {
                Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS)
            }
            KEY_BLUETOOTH_SETTINGS -> {
                Intent(Settings.ACTION_BLUETOOTH_SETTINGS)
            }
            KEY_APP_SETTINGS, KEY_LOCATION, KEY_BLUETOOTH, KEY_PHONE, KEY_NOTIFICATIONS -> {
                if (key == KEY_NOTIFICATIONS && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
                        putExtra(Settings.EXTRA_APP_PACKAGE, appContext.packageName)
                    }
                } else {
                    buildAppDetailsIntent()
                }
            }
            else -> buildAppDetailsIntent()
        }
        return primary
    }

    fun buildAppDetailsIntent(): Intent {
        return Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
            data = Uri.parse("package:${appContext.packageName}")
        }
    }

    private fun buildRuntimeSnapshot(
        desc: PermissionDescriptor,
        activity: Activity?,
    ): PermissionSnapshotItem {
        val perms = desc.androidPermissions
        if (perms.isEmpty()) {
            return PermissionSnapshotItem(
                key = desc.key,
                label = desc.label,
                description = desc.description,
                kind = "runtime",
                group = desc.group,
                priority = desc.priority,
                granted = true,
                permanentlyDenied = false,
                canRequestInApp = false,
                requiresSystemSettings = false,
                status = "not_required",
            )
        }

        val granted = isGranted(desc.key)
        if (granted) {
            return PermissionSnapshotItem(
                key = desc.key,
                label = desc.label,
                description = desc.description,
                kind = "runtime",
                group = desc.group,
                priority = desc.priority,
                granted = true,
                permanentlyDenied = false,
                canRequestInApp = false,
                requiresSystemSettings = false,
                status = "granted",
            )
        }

        val permanentlyDenied = isGroupPermanentlyDenied(perms, activity)
        return PermissionSnapshotItem(
            key = desc.key,
            label = desc.label,
            description = desc.description,
            kind = "runtime",
            group = desc.group,
            priority = desc.priority,
            granted = false,
            permanentlyDenied = permanentlyDenied,
            canRequestInApp = !permanentlyDenied,
            requiresSystemSettings = permanentlyDenied,
            status = if (permanentlyDenied) "permanently_denied" else "denied",
        )
    }

    private fun buildSpecialSnapshot(desc: PermissionDescriptor): PermissionSnapshotItem {
        val granted = isGranted(desc.key)
        return PermissionSnapshotItem(
            key = desc.key,
            label = desc.label,
            description = desc.description,
            kind = "special",
            group = desc.group,
            priority = desc.priority,
            granted = granted,
            permanentlyDenied = false,
            canRequestInApp = false,
            requiresSystemSettings = !granted,
            status = if (granted) "granted" else "needs_settings",
        )
    }

    private fun isGroupPermanentlyDenied(perms: List<String>, activity: Activity?): Boolean {
        if (activity == null) return false
        return perms.any { perm ->
            val denied = ContextCompat.checkSelfPermission(appContext, perm) != PackageManager.PERMISSION_GRANTED
            val askedBefore = prefs.getBoolean(askedPrefKey(perm), false)
            denied && askedBefore && !ActivityCompat.shouldShowRequestPermissionRationale(activity, perm)
        }
    }

    private fun hasAnyPermission(vararg permissions: String): Boolean {
        return permissions.any {
            ContextCompat.checkSelfPermission(appContext, it) == PackageManager.PERMISSION_GRANTED
        }
    }

    private fun hasAllPermissions(vararg permissions: String): Boolean {
        return permissions.all {
            ContextCompat.checkSelfPermission(appContext, it) == PackageManager.PERMISSION_GRANTED
        }
    }

    private fun askedPrefKey(permission: String): String = "asked_$permission"

    companion object {
        private const val PREFS_NAME = "moondrive_permissions"

        const val GROUP_DRIVING = "driving"
        const val GROUP_SYSTEM = "system"
        const val PRIORITY_ESSENTIAL = "essential"
        const val PRIORITY_RECOMMENDED = "recommended"

        const val KEY_LOCATION = "location"
        const val KEY_BLUETOOTH = "bluetooth"
        const val KEY_PHONE = "phone"
        const val KEY_NOTIFICATIONS = "notifications"
        const val KEY_WRITE_SETTINGS = "write_settings"
        const val KEY_NOTIFICATION_LISTENER = "notification_listener"
        const val KEY_BATTERY_OPTIMIZATION = "battery_optimization"
        const val KEY_INSTALL_PACKAGES = "install_packages"
        const val KEY_APP_SETTINGS = "app_settings"
        const val KEY_LOCATION_SOURCE = "location_source"
        const val KEY_BLUETOOTH_SETTINGS = "bluetooth_settings"
    }
}
