package com.moondrive.launcher.system

import android.app.role.RoleManager
import android.bluetooth.BluetoothManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.hardware.Sensor
import android.hardware.SensorManager
import android.location.LocationManager
import android.media.AudioManager
import android.net.wifi.WifiManager
import android.os.Build
import android.provider.Settings
import org.json.JSONArray
import org.json.JSONObject

/**
 * Проверяет фактическую аппаратную и системную доступность функций
 * на конкретном головном устройстве / версии Android.
 */
class DeviceFeatureChecker(context: Context) {
    private val appContext = context.applicationContext
    private val pm = appContext.packageManager

    fun getDeviceFeaturesJson(): JSONObject {
        val wifiAvailable =
            pm.hasSystemFeature(PackageManager.FEATURE_WIFI) &&
                appContext.getSystemService(Context.WIFI_SERVICE) is WifiManager

        val btManager = appContext.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
        val bluetoothAvailable =
            pm.hasSystemFeature(PackageManager.FEATURE_BLUETOOTH) && btManager?.adapter != null
        val bleAvailable =
            bluetoothAvailable && pm.hasSystemFeature(PackageManager.FEATURE_BLUETOOTH_LE)

        val locationManager =
            appContext.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
        val gpsProviders = try {
            locationManager?.allProviders ?: emptyList()
        } catch (_: Exception) {
            emptyList()
        }
        val gpsHardwareAvailable =
            pm.hasSystemFeature(PackageManager.FEATURE_LOCATION_GPS) ||
                gpsProviders.contains(LocationManager.GPS_PROVIDER)

        val sensorManager = appContext.getSystemService(Context.SENSOR_SERVICE) as? SensorManager
        val lightSensorAvailable = sensorManager?.getDefaultSensor(Sensor.TYPE_LIGHT) != null

        val telephonyAvailable = pm.hasSystemFeature(PackageManager.FEATURE_TELEPHONY)
        val usbHostAvailable = pm.hasSystemFeature(PackageManager.FEATURE_USB_HOST)

        val audioManager = appContext.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
        val isVolumeFixed = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            audioManager?.isVolumeFixed == true
        } else {
            false
        }

        val homeSettingsSupported =
            Intent(Settings.ACTION_HOME_SETTINGS).resolveActivity(pm) != null ||
                isRoleHomeSupported() ||
                Build.VERSION.SDK_INT < Build.VERSION_CODES.Q

        val notificationListenerSupported =
            Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).resolveActivity(pm) != null

        val installedNavigators = JSONArray().apply {
            NAVIGATOR_PACKAGES.forEach { (id, pkg) ->
                if (pm.getLaunchIntentForPackage(pkg) != null) {
                    put(id)
                }
            }
        }

        return JSONObject().apply {
            put("sdkInt", Build.VERSION.SDK_INT)
            put("androidRelease", Build.VERSION.RELEASE ?: "unknown")
            put("manufacturer", Build.MANUFACTURER ?: "unknown")
            put("model", Build.MODEL ?: "unknown")
            put("wifiHardware", wifiAvailable)
            put("wifiDirectToggle", wifiAvailable && Build.VERSION.SDK_INT < Build.VERSION_CODES.Q)
            put("bluetoothHardware", bluetoothAvailable)
            put("bleHardware", bleAvailable)
            put(
                "bluetoothDirectToggle",
                bluetoothAvailable && Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU,
            )
            put("gpsHardware", gpsHardwareAvailable)
            put("gpsProviders", JSONArray(gpsProviders))
            put("lightSensor", lightSensorAvailable)
            put("telephonyHardware", telephonyAvailable)
            put("usbHostOtg", usbHostAvailable)
            put("audioVolumeFixed", isVolumeFixed)
            put("homeSettingsAvailable", homeSettingsSupported)
            put("roleHomeAvailable", isRoleHomeSupported())
            put("notificationListenerAvailable", notificationListenerSupported)
            put("installedNavigators", installedNavigators)
        }
    }

    fun isRoleHomeSupported(): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return false
        val rm = appContext.getSystemService(RoleManager::class.java) ?: return false
        return rm.isRoleAvailable(RoleManager.ROLE_HOME)
    }

    companion object {
        private val NAVIGATOR_PACKAGES = listOf(
            "yandexnavi" to "ru.yandex.yandexnavi",
            "yandex" to "ru.yandex.yandexmaps",
            "2gis" to "ru.dublgis.dgismobile",
            "waze" to "com.waze",
            "google" to "com.google.android.apps.maps",
        )
    }
}
