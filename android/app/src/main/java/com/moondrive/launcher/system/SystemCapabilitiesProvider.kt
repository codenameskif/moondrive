package com.moondrive.launcher.system

import android.Manifest
import android.app.role.RoleManager
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothManager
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
import com.moondrive.launcher.media.HeadUnitBtMediaBridge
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
    private val btControllerProvider: () -> BluetoothProfileController? = { null },
    private val mcuMonitorProvider: () -> HeadUnitMcuMonitor? = { null },
    private val btMediaBridgeProvider: () -> HeadUnitBtMediaBridge? = { null },
    private val onExternalSystemStateChanged: () -> Unit = {},
    private val onWifiStateChanged: () -> Unit = {},
    private val onLaunchBtEnableDialog: () -> Boolean = { false },
) {
    private val appContext = context.applicationContext
    private var hwReceiverRegistered = false

    private val hardwareStateReceiver = object : BroadcastReceiver() {
        override fun onReceive(ctx: Context?, intent: Intent?) {
            val action = intent?.action
            if (action == WifiManager.SCAN_RESULTS_AVAILABLE_ACTION ||
                action == WifiManager.NETWORK_STATE_CHANGED_ACTION ||
                action == WifiManager.RSSI_CHANGED_ACTION ||
                action == WifiManager.WIFI_STATE_CHANGED_ACTION
            ) {
                onWifiStateChanged()
            }
            onExternalSystemStateChanged()
        }
    }

    fun registerReceivers() {
        if (hwReceiverRegistered) return
        val filter = IntentFilter().apply {
            addAction(WifiManager.WIFI_STATE_CHANGED_ACTION)
            addAction(WifiManager.SCAN_RESULTS_AVAILABLE_ACTION)
            addAction(WifiManager.NETWORK_STATE_CHANGED_ACTION)
            addAction(WifiManager.RSSI_CHANGED_ACTION)
            addAction(BluetoothAdapter.ACTION_STATE_CHANGED)
            addAction(Intent.ACTION_AIRPLANE_MODE_CHANGED)
            addAction(LocationManager.PROVIDERS_CHANGED_ACTION)
        }
        ContextCompat.registerReceiver(
            appContext,
            hardwareStateReceiver,
            filter,
            ContextCompat.RECEIVER_EXPORTED,
        )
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
            put("canScanWifi", permissionManager.isGranted(PermissionManager.KEY_LOCATION))
            put("hasWifiPanel", Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q)
            put("hasInternetPanel", Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q)
            put("canAssignDefaultLauncher", features.optBoolean("homeSettingsAvailable", false))
            put("canRebootShutdown", false)
            put("canControlFmTuner", false)
            put("batteryOptimizationIgnored", permissionManager.isIgnoringBatteryOptimizations())
            put("canInstallUpdates", permissionManager.canRequestPackageInstalls())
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
                    featureChecker.isRoleHomeSupported() ||
                    Build.VERSION.SDK_INT < Build.VERSION_CODES.Q,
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
        val mcuMonitor = mcuMonitorProvider()
        val btMediaBridge = btMediaBridgeProvider()
        val btController = btControllerProvider()
        val headlightsOn = mcuMonitor?.isHeadlightsOn()
        val platformVendor = mcuMonitor?.getPlatformVendor() ?: if (btMediaBridge?.isTopwayDetected() == true) "topway" else "standard"
        val platformChip = mcuMonitor?.getPlatformChip().orEmpty()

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
            put("headlightsOn", headlightsOn ?: JSONObject.NULL)
            put("accPowered", mcuMonitor?.isAccPowered() ?: JSONObject.NULL)
            put("sleepState", mcuMonitor?.getSleepState() ?: "awake")
            put("reverseGear", mcuMonitor?.isReverseGear() ?: JSONObject.NULL)
            val mcuSrc = mcuMonitor?.getMcuSource().orEmpty()
            if (mcuSrc.isNotEmpty()) put("mcuSource", mcuSrc)
            val accSrc = mcuMonitor?.getAccSource().orEmpty()
            if (accSrc.isNotEmpty()) put("accSource", accSrc)
            mcuMonitor?.getWakeTimestamp()?.let { put("wakeTimestamp", it) }
            put("platformVendor", platformVendor)
            if (platformChip.isNotEmpty()) put("platformChip", platformChip)
            put("fytMcuDetected", mcuMonitor?.isFytDetected() == true || btMediaBridge?.isFytDetected() == true)
            put("topwayBtDetected", btMediaBridge?.isTopwayDetected() == true || mcuMonitor?.isTopwayDetected() == true)
            put("mtcDetected", mcuMonitor?.isMtcDetected() == true || btMediaBridge?.isMtcDetected() == true)
            btController?.getProfilesStatusJson()?.let { put("btProfilesReady", it) }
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
        btControllerProvider()?.let { return it.getBluetoothDevicesArray() }
        return JSONArray()
    }

    fun openSystemSettings(section: String?): Boolean {
        if (section == "bt_enable") {
            if (onLaunchBtEnableDialog()) {
                return true
            }
        }
        if (section == "battery" || section == "battery_optimization") {
            val batIntent = permissionManager.buildSpecialSettingsIntent(PermissionManager.KEY_BATTERY_OPTIMIZATION).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            return try {
                appContext.startActivity(batIntent)
                true
            } catch (_: Exception) {
                false
            }
        }
        if (section == "install_packages" || section == "unknown_sources") {
            val instIntent = permissionManager.buildSpecialSettingsIntent(PermissionManager.KEY_INSTALL_PACKAGES).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            return try {
                appContext.startActivity(instIntent)
                true
            } catch (_: Exception) {
                false
            }
        }
        val intent = when (section) {
            "wifi" -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    Intent(Settings.Panel.ACTION_WIFI)
                } else {
                    Intent(Settings.ACTION_WIFI_SETTINGS)
                }
            }
            "internet" -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    Intent(Settings.Panel.ACTION_INTERNET_CONNECTIVITY)
                } else {
                    Intent(Settings.ACTION_WIRELESS_SETTINGS)
                }
            }
            "hotspot" -> Intent(Settings.ACTION_WIRELESS_SETTINGS)
            "bluetooth", "bt_enable" -> Intent(Settings.ACTION_BLUETOOTH_SETTINGS)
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

    fun getWifiStatusJson(): JSONObject {
        val wm = appContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
        val enabled = wm?.isWifiEnabled == true
        val hasLocation = permissionManager.isGranted(PermissionManager.KEY_LOCATION)
        var ssid = ""
        var bssid = ""
        var rssi = -127
        var signalPercent = 0
        var linkSpeedMbps = 0
        var frequencyMhz = 0
        var ipAddress = ""

        if (enabled && wm != null) {
            try {
                @Suppress("DEPRECATION")
                val info = wm.connectionInfo
                if (info != null && info.networkId != -1) {
                    val rawSsid = info.ssid?.removePrefix("\"")?.removeSuffix("\"").orEmpty()
                    if (rawSsid.isNotBlank() && rawSsid != "<unknown ssid>") {
                        ssid = rawSsid
                    }
                    bssid = info.bssid?.takeIf { it != "02:00:00:00:00:00" }.orEmpty()
                    rssi = info.rssi
                    @Suppress("DEPRECATION")
                    signalPercent = WifiManager.calculateSignalLevel(rssi, 100).coerceIn(0, 100)
                    linkSpeedMbps = info.linkSpeed.coerceAtLeast(0)
                    frequencyMhz = info.frequency.coerceAtLeast(0)
                    @Suppress("DEPRECATION")
                    val ipInt = info.ipAddress
                    if (ipInt != 0) {
                        ipAddress =
                            "${ipInt and 0xff}.${ipInt shr 8 and 0xff}.${ipInt shr 16 and 0xff}.${ipInt shr 24 and 0xff}"
                    }
                }
            } catch (_: Exception) {
            }
        }

        val networks = JSONArray()
        if (enabled && wm != null && hasLocation) {
            try {
                @Suppress("DEPRECATION")
                val results = wm.scanResults.orEmpty()
                val bySsid = linkedMapOf<String, android.net.wifi.ScanResult>()
                for (sr in results) {
                    @Suppress("DEPRECATION")
                    val name = sr.SSID?.trim().orEmpty()
                    if (name.isEmpty()) continue
                    val prev = bySsid[name]
                    if (prev == null || sr.level > prev.level) {
                        bySsid[name] = sr
                    }
                }
                val sorted = bySsid.values.sortedByDescending { it.level }.take(25)
                for (sr in sorted) {
                    @Suppress("DEPRECATION")
                    val name = sr.SSID?.trim().orEmpty()
                    @Suppress("DEPRECATION")
                    val pct = WifiManager.calculateSignalLevel(sr.level, 100).coerceIn(0, 100)
                    val caps = sr.capabilities.orEmpty()
                    val secured = caps.contains("WPA", true) ||
                        caps.contains("WEP", true) ||
                        caps.contains("EAP", true) ||
                        caps.contains("PSK", true) ||
                        caps.contains("SAE", true)
                    networks.put(
                        JSONObject().apply {
                            put("ssid", name)
                            put("bssid", sr.BSSID.orEmpty())
                            put("rssi", sr.level)
                            put("signalPercent", pct)
                            put("frequencyMhz", sr.frequency)
                            put("secured", secured)
                            put(
                                "security",
                                when {
                                    caps.contains("SAE", true) -> "WPA3"
                                    caps.contains("WPA2", true) -> "WPA2"
                                    caps.contains("WPA", true) -> "WPA"
                                    caps.contains("WEP", true) -> "WEP"
                                    else -> "Открытая"
                                },
                            )
                            put("connected", ssid.isNotEmpty() && ssid == name)
                        },
                    )
                }
            } catch (_: SecurityException) {
            } catch (_: Exception) {
            }
        }

        return JSONObject().apply {
            put("enabled", enabled)
            put("connected", hasWifiTransport() || ssid.isNotEmpty())
            put("ssid", ssid)
            put("bssid", bssid)
            put("rssi", rssi)
            put("signalPercent", signalPercent)
            put("linkSpeedMbps", linkSpeedMbps)
            put("frequencyMhz", frequencyMhz)
            put("ipAddress", ipAddress)
            put("locationPermissionGranted", hasLocation)
            put("canDirectToggle", Build.VERSION.SDK_INT < Build.VERSION_CODES.Q)
            put("panelAvailable", Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q)
            put("networks", networks)
        }
    }

    fun scanWifiNetworks(): JSONObject {
        val wm = appContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
            ?: return BridgeResult.unavailable(
                operation = "scanWifiNetworks",
                reason = "WifiManager недоступен",
                code = "WIFI_MANAGER_NULL",
            )
        if (!wm.isWifiEnabled) {
            return BridgeResult.unavailable(
                operation = "scanWifiNetworks",
                reason = "Включите Wi-Fi для сканирования сетей",
                code = "WIFI_DISABLED",
            )
        }
        if (!permissionManager.isGranted(PermissionManager.KEY_LOCATION)) {
            return BridgeResult.rejected(
                operation = "scanWifiNetworks",
                reason = "Android требует разрешение на геолокацию для списка сетей Wi-Fi",
                code = "LOCATION_PERMISSION_REQUIRED",
            )
        }
        return try {
            @Suppress("DEPRECATION")
            val started = wm.startScan()
            onWifiStateChanged()
            BridgeResult.success(
                operation = "scanWifiNetworks",
                message = if (started) "Поиск сетей Wi-Fi запущен" else "Показаны актуальные сети Wi-Fi",
                extra = mapOf("started" to started),
            )
        } catch (ex: Exception) {
            BridgeResult.error(
                operation = "scanWifiNetworks",
                reason = ex.message ?: "Ошибка сканирования Wi-Fi",
                code = "WIFI_SCAN_ERROR",
            )
        }
    }

    fun openLauncherChooserIntents(): List<Intent> {
        val pm = appContext.packageManager
        val candidates = mutableListOf<Intent>()

        val homeSettings = Intent(Settings.ACTION_HOME_SETTINGS)
        if (homeSettings.resolveActivity(pm) != null) {
            candidates.add(homeSettings)
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            val defaultApps = Intent(Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS)
            if (defaultApps.resolveActivity(pm) != null) {
                candidates.add(defaultApps)
            }
        }

        val launcherStatus = getLauncherStatusJson()
        val currentPkg = if (launcherStatus.isNull("currentHomePackage")) {
            ""
        } else {
            launcherStatus.optString("currentHomePackage", "")
        }
        if (currentPkg.isNotBlank() && currentPkg != appContext.packageName) {
            val appDetails = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                data = android.net.Uri.parse("package:$currentPkg")
            }
            if (appDetails.resolveActivity(pm) != null) {
                candidates.add(appDetails)
            }
        }

        val selector = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
        candidates.add(Intent.createChooser(selector, "Выберите главный экран (MoonDrive)"))
        return candidates
    }

    fun openLauncherChooserIntent(): Intent? = openLauncherChooserIntents().firstOrNull()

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
            val opened = if (enabled && hasBluetoothConnectPermission()) {
                onLaunchBtEnableDialog() || openSystemSettings("bluetooth")
            } else {
                openSystemSettings("bluetooth")
            }
            return BridgeResult.unavailable(
                operation = "setHardwareModule:bluetoothEnabled",
                reason = if (enabled && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    "Открыт системный диалог включения Bluetooth"
                } else {
                    "Переключение Bluetooth выполняется через настройки ОС или после выдачи разрешения"
                },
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

    private fun hasWifiTransport(): Boolean {
        return try {
            val cm = appContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
                ?: return false
            val active = cm.activeNetwork ?: return false
            val caps = cm.getNetworkCapabilities(active) ?: return false
            caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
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
