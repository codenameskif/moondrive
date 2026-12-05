package com.moondrive.launcher.system

import android.Manifest
import android.app.role.RoleManager
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.location.LocationManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.wifi.WifiManager
import android.os.Build
import android.provider.Settings
import android.telephony.TelephonyManager
import androidx.core.content.ContextCompat
import com.moondrive.launcher.bridge.BridgeResult
import com.moondrive.launcher.bridge.SystemEventLog
import org.json.JSONArray
import org.json.JSONObject

class SystemCapabilitiesProvider(
    context: Context,
    private val audioController: SystemAudioController,
    private val brightnessController: SystemBrightnessController,
    private val permissionManager: PermissionManager,
    private val featureChecker: DeviceFeatureChecker,
    private val wakeLockController: WakeLockController,
    private val eventLog: SystemEventLog? = null,
    private val onExternalSystemStateChanged: () -> Unit = {},
) {
    private val appContext = context.applicationContext
    private var hwReceiverRegistered = false

    private val hardwareStateReceiver = object : BroadcastReceiver() {
        override fun onReceive(ctx: Context?, intent: Intent?) {
            onExternalSystemStateChanged()
        }
    }

    fun registerReceivers() {
        if (hwReceiverRegistered) return
        val filter = IntentFilter().apply {
            addAction(WifiManager.WIFI_STATE_CHANGED_ACTION)
            addAction(BluetoothAdapter.ACTION_STATE_CHANGED)
            addAction(Intent.ACTION_AIRPLANE_MODE_CHANGED)
            addAction(LocationManager.PROVIDERS_CHANGED_ACTION)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            appContext.registerReceiver(hardwareStateReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
        } else {
            @Suppress("DEPRECATION")
            appContext.registerReceiver(hardwareStateReceiver, filter)
        }
        hwReceiverRegistered = true
    }

    fun unregisterReceivers() {
        if (!hwReceiverRegistered) return
        try {
            appContext.unregisterReceiver(hardwareStateReceiver)
        } catch (_: IllegalArgumentException) {
            // Already unregistered
        }
        hwReceiverRegistered = false
    }

    fun getCapabilitiesJson(): JSONObject {
        val features = featureChecker.getDeviceFeaturesJson()
        val canWrite = permissionManager.canWriteSettings()
        val canToggleWifiLegacy =
            features.optBoolean("wifiDirectToggle", false) &&
                ContextCompat.checkSelfPermission(
                    appContext,
                    Manifest.permission.CHANGE_WIFI_STATE,
                ) == PackageManager.PERMISSION_GRANTED
        val canToggleBtLegacy =
            features.optBoolean("bluetoothDirectToggle", false) && hasBluetoothConnectPermission()

        return JSONObject().apply {
            put("canToggleWifi", canToggleWifiLegacy)
            put("canToggleMobileData", false)
            put("canToggleBluetooth", canToggleBtLegacy)
            put("canToggleHotspot", false)
            put("canToggleGps", false)
            put("canToggleAirplaneMode", false)
            put("canSetVolume", !audioController.isVolumeFixed())
            put("canSetBrightness", canWrite)
            put("canWriteSettings", canWrite)
            put("canAccessLocation", permissionManager.isGranted(PermissionManager.KEY_LOCATION))
            put("canAccessBluetooth", permissionManager.isGranted(PermissionManager.KEY_BLUETOOTH))
            put("canAssignDefaultLauncher", features.optBoolean("homeSettingsAvailable", false))
            put("canRebootShutdown", false)
            put("canControlFmTuner", false)
        }
    }

    fun getLauncherStatusJson(): JSONObject {
        val pm = appContext.packageManager
        val homeIntent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
        @Suppress("DEPRECATION")
        val resolveInfo = pm.resolveActivity(homeIntent, PackageManager.MATCH_DEFAULT_ONLY)
        val currentHomePkg = resolveInfo?.activityInfo?.packageName
        val currentHomeLabel = resolveInfo?.loadLabel(pm)?.toString()

        val isRoleHeld = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val rm = appContext.getSystemService(RoleManager::class.java)
            rm?.isRoleHeld(RoleManager.ROLE_HOME) == true
        } else {
            false
        }
        val isDefault = isRoleHeld || currentHomePkg == appContext.packageName

        return JSONObject().apply {
            put("isDefaultLauncher", isDefault)
            put("currentHomePackage", currentHomePkg ?: JSONObject.NULL)
            put("currentHomeLabel", currentHomeLabel ?: JSONObject.NULL)
            put("roleHomeSupported", featureChecker.isRoleHomeSupported())
            put(
                "homeSettingsAvailable",
                Intent(Settings.ACTION_HOME_SETTINGS).resolveActivity(pm) != null ||
                    featureChecker.isRoleHomeSupported(),
            )
        }
    }

    fun getHardwareStateJson(): JSONObject {
        val wifiEnabled = readWifiEnabled()
        val wifiSsid = if (wifiEnabled) readWifiSsid() else ""
        val bluetoothEnabled = readBluetoothEnabled()
        val gpsEnabled = readGpsEnabled()
        val airplaneMode = Settings.Global.getInt(
            appContext.contentResolver,
            Settings.Global.AIRPLANE_MODE_ON,
            0,
        ) != 0
        val btDevices = getBluetoothDevicesArray()
        val connectedDevices = JSONArray()
        var activeBtDeviceName = ""
        for (i in 0 until btDevices.length()) {
            val item = btDevices.optJSONObject(i) ?: continue
            if (item.optBoolean("connected", false)) {
                connectedDevices.put(item)
                if (activeBtDeviceName.isEmpty()) {
                    activeBtDeviceName = item.optString("name", "")
                }
            }
        }
        val cellularOperator = readCellularOperatorName()

        return JSONObject().apply {
            put("wifiEnabled", wifiEnabled)
            put("wifiSsid", wifiSsid)
            put("hotspotEnabled", false)
            put("bluetoothEnabled", bluetoothEnabled)
            put("bluetoothDevice", activeBtDeviceName)
            put("gpsEnabled", gpsEnabled)
            put("airplaneMode", airplaneMode)
            put("gsmEnabled", hasCellularTransport())
            put("gsmOperator", cellularOperator)
            put("volume", audioController.getVolumePercent())
            put("isMuted", audioController.isMuted())
            put("brightness", brightnessController.getBrightnessPercent())
            put("brightnessAutoMode", brightnessController.isAutoBrightnessEnabled())
            put("wakeLockActive", wakeLockController.isActive())
            put("launcher", getLauncherStatusJson())
            put("capabilities", getCapabilitiesJson())
            put("deviceFeatures", featureChecker.getDeviceFeaturesJson())
            put("pairedDevices", btDevices)
            put("connectedDevices", connectedDevices)
        }
    }

    fun setHardwareModule(module: String, enabled: Boolean): JSONObject {
        val result = when (module) {
            "wifiEnabled" -> toggleWifi(enabled)
            "bluetoothEnabled" -> toggleBluetooth(enabled)
            "gpsEnabled", "hotspotEnabled", "gsmEnabled", "airplaneMode" -> {
                val section = when (module) {
                    "gpsEnabled" -> "location"
                    "hotspotEnabled" -> "wifi"
                    else -> "main"
                }
                val opened = openSystemSettings(section)
                BridgeResult.unavailable(
                    operation = "setHardwareModule:$module",
                    reason = "Android ограничивает прямое переключение $module обычным приложением",
                    code = "OS_RESTRICTED",
                    extra = mapOf("openedSettings" to opened, "module" to module),
                )
            }
            else -> BridgeResult.rejected(
                operation = "setHardwareModule:$module",
                reason = "Неизвестный аппаратный модуль: $module",
                code = "UNKNOWN_MODULE",
                extra = mapOf("module" to module),
            )
        }
        eventLog?.recordFromResult("hardware", result)
        return result
    }

    fun getBluetoothDevicesArray(): JSONArray {
        val array = JSONArray()
        if (!hasBluetoothConnectPermission()) return array
        val bm = appContext.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
        val adapter = bm?.adapter ?: return array
        val connectedAddresses = mutableSetOf<String>()

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.JELLY_BEAN_MR2) {
            try {
                val gattDevices = bm.getConnectedDevices(BluetoothProfile.GATT)
                gattDevices.forEach { d -> d.address?.let { connectedAddresses.add(it) } }
            } catch (_: SecurityException) {
                // Ignore if permission revoked
            }
        }

        try {
            @Suppress("MissingPermission")
            val bonded = adapter.bondedDevices ?: emptySet()
            for (device in bonded) {
                val address = device.address ?: continue
                val name = try {
                    @Suppress("MissingPermission")
                    device.name ?: address
                } catch (_: SecurityException) {
                    address
                }
                val isConnected = connectedAddresses.contains(address)
                array.put(
                    JSONObject().apply {
                        put("id", address)
                        put("address", address)
                        put("name", name)
                        put("type", "audio")
                        put("paired", true)
                        put("connected", isConnected)
                        put("origin", "android")
                    },
                )
            }
        } catch (_: SecurityException) {
            // Permission not granted
        }
        return array
    }

    fun openSystemSettings(section: String?): Boolean {
        val intent = when (section) {
            "wifi" -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    Intent(Settings.Panel.ACTION_WIFI)
                } else {
                    Intent(Settings.ACTION_WIFI_SETTINGS)
                }
            }
            "bluetooth" -> Intent(Settings.ACTION_BLUETOOTH_SETTINGS)
            "display" -> Intent(Settings.ACTION_DISPLAY_SETTINGS)
            "location" -> Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS)
            else -> Intent(Settings.ACTION_SETTINGS)
        }.apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }

        return try {
            appContext.startActivity(intent)
            true
        } catch (ex: Exception) {
            eventLog?.record(
                level = SystemEventLog.LEVEL_ERROR,
                category = "system",
                code = "SETTINGS_OPEN_ERROR",
                operation = "openSystemSettings:$section",
                status = BridgeResult.STATUS_ERROR,
                message = ex.message ?: "Не удалось открыть настройки ОС ($section)",
            )
            false
        }
    }

    fun openLauncherChooserIntent(): Intent? {
        val pm = appContext.packageManager
        val homeSettings = Intent(Settings.ACTION_HOME_SETTINGS)
        if (homeSettings.resolveActivity(pm) != null) {
            return homeSettings
        }
        val selector = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
        return Intent.createChooser(selector, "Выберите главный экран (MoonDrive)")
    }

    private fun toggleWifi(enabled: Boolean): JSONObject {
        val features = featureChecker.getDeviceFeaturesJson()
        if (!features.optBoolean("wifiHardware", false)) {
            return BridgeResult.unavailable(
                operation = "setHardwareModule:wifiEnabled",
                reason = "Модуль Wi-Fi отсутствует на устройстве",
                code = "WIFI_UNSUPPORTED",
            )
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val opened = openSystemSettings("wifi")
            return BridgeResult.unavailable(
                operation = "setHardwareModule:wifiEnabled",
                reason = "На Android 10+ переключение Wi-Fi выполняется через системную панель",
                code = "WIFI_OS_RESTRICTED",
                extra = mapOf("openedSettings" to opened),
            )
        }
        val wifiManager = appContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
            ?: return BridgeResult.unavailable(
                operation = "setHardwareModule:wifiEnabled",
                reason = "WifiManager недоступен",
                code = "WIFI_MANAGER_NULL",
            )
        return try {
            @Suppress("DEPRECATION")
            val ok = wifiManager.setWifiEnabled(enabled)
            if (ok) {
                BridgeResult.success(
                    operation = "setHardwareModule:wifiEnabled",
                    message = "Wi-Fi ${if (enabled) "включён" else "выключен"}",
                    extra = mapOf("enabled" to enabled),
                )
            } else {
                BridgeResult.rejected(
                    operation = "setHardwareModule:wifiEnabled",
                    reason = "Система отклонила переключение Wi-Fi",
                    code = "WIFI_TOGGLE_REJECTED",
                )
            }
        } catch (ex: SecurityException) {
            BridgeResult.rejected(
                operation = "setHardwareModule:wifiEnabled",
                reason = ex.message ?: "Нет прав CHANGE_WIFI_STATE",
                code = "WIFI_PERMISSION_DENIED",
            )
        } catch (ex: Exception) {
            BridgeResult.error(
                operation = "setHardwareModule:wifiEnabled",
                reason = ex.message ?: "Ошибка управления Wi-Fi",
                code = "WIFI_TOGGLE_ERROR",
            )
        }
    }

    private fun toggleBluetooth(enabled: Boolean): JSONObject {
        val features = featureChecker.getDeviceFeaturesJson()
        if (!features.optBoolean("bluetoothHardware", false)) {
            return BridgeResult.unavailable(
                operation = "setHardwareModule:bluetoothEnabled",
                reason = "Bluetooth-адаптер отсутствует на устройстве",
                code = "BLUETOOTH_UNSUPPORTED",
            )
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU || !hasBluetoothConnectPermission()) {
            val opened = openSystemSettings("bluetooth")
            return BridgeResult.unavailable(
                operation = "setHardwareModule:bluetoothEnabled",
                reason = "Переключение Bluetooth выполняется через настройки ОС или после выдачи разрешения",
                code = "BLUETOOTH_OS_RESTRICTED",
                extra = mapOf("openedSettings" to opened),
            )
        }
        val bm = appContext.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
        val adapter: BluetoothAdapter? = bm?.adapter
        if (adapter == null) {
            return BridgeResult.unavailable(
                operation = "setHardwareModule:bluetoothEnabled",
                reason = "Bluetooth-адаптер не найден",
                code = "BLUETOOTH_ADAPTER_NULL",
            )
        }
        return try {
            @Suppress("DEPRECATION", "MissingPermission")
            val ok = if (enabled) adapter.enable() else adapter.disable()
            if (ok) {
                BridgeResult.success(
                    operation = "setHardwareModule:bluetoothEnabled",
                    message = "Bluetooth ${if (enabled) "включён" else "выключен"}",
                    extra = mapOf("enabled" to enabled),
                )
            } else {
                BridgeResult.rejected(
                    operation = "setHardwareModule:bluetoothEnabled",
                    reason = "BluetoothAdapter отклонил операцию",
                    code = "BLUETOOTH_TOGGLE_REJECTED",
                )
            }
        } catch (ex: SecurityException) {
            BridgeResult.rejected(
                operation = "setHardwareModule:bluetoothEnabled",
                reason = ex.message ?: "Нет разрешения BLUETOOTH_CONNECT",
                code = "BLUETOOTH_PERMISSION_DENIED",
            )
        } catch (ex: Exception) {
            BridgeResult.error(
                operation = "setHardwareModule:bluetoothEnabled",
                reason = ex.message ?: "Ошибка управления Bluetooth",
                code = "BLUETOOTH_TOGGLE_ERROR",
            )
        }
    }

    private fun readWifiEnabled(): Boolean {
        return try {
            val wm = appContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
            wm?.isWifiEnabled == true
        } catch (_: Exception) {
            false
        }
    }

    private fun readWifiSsid(): String {
        if (!permissionManager.isGranted(PermissionManager.KEY_LOCATION)) return ""
        return try {
            val wm = appContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager ?: return ""
            @Suppress("DEPRECATION")
            val raw = wm.connectionInfo?.ssid ?: return ""
            val clean = raw.removePrefix("\"").removeSuffix("\"")
            if (clean == "<unknown ssid>" || clean.isBlank()) "" else clean
        } catch (_: Exception) {
            ""
        }
    }

    private fun readBluetoothEnabled(): Boolean {
        return try {
            val bm = appContext.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
            bm?.adapter?.isEnabled == true
        } catch (_: Exception) {
            false
        }
    }

    private fun readGpsEnabled(): Boolean {
        return try {
            val lm = appContext.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                lm?.isLocationEnabled == true
            } else {
                @Suppress("DEPRECATION")
                lm?.isProviderEnabled(LocationManager.GPS_PROVIDER) == true
            }
        } catch (_: Exception) {
            false
        }
    }

    private fun hasCellularTransport(): Boolean {
        return try {
            val cm = appContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
                ?: return false
            val active = cm.activeNetwork ?: return false
            val caps = cm.getNetworkCapabilities(active) ?: return false
            caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)
        } catch (_: Exception) {
            false
        }
    }

    private fun readCellularOperatorName(): String {
        return try {
            val tm = appContext.getSystemService(Context.TELEPHONY_SERVICE) as? TelephonyManager
                ?: return ""
            tm.networkOperatorName?.trim().orEmpty()
        } catch (_: Exception) {
            ""
        }
    }

    private fun hasBluetoothConnectPermission(): Boolean {
        return permissionManager.isGranted(PermissionManager.KEY_BLUETOOTH)
    }
}
