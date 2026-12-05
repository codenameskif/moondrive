package com.moondrive.launcher.system

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Bundle
import android.os.Looper
import androidx.core.content.ContextCompat
import com.moondrive.launcher.bridge.BridgeResult
import com.moondrive.launcher.bridge.NativeEventDispatcher
import org.json.JSONObject

/**
 * Контроллер геолокации на базе нативного Android LocationManager.
 * Передаёт координаты, скорость (км/ч), курс и точность в React через событие moondrive:gps.
 */
class NativeLocationController(
    context: Context,
    private val permissionManager: PermissionManager,
    private val eventDispatcher: NativeEventDispatcher,
) {
    private val appContext = context.applicationContext
    private val locationManager =
        appContext.getSystemService(Context.LOCATION_SERVICE) as? LocationManager

    @Volatile
    private var gpsTrackingRequested = true

    @Volatile
    private var updatesRegistered = false

    @Volatile
    private var lastLocation: Location? = null

    private val locationListener = object : LocationListener {
        override fun onLocationChanged(location: Location) {
            lastLocation = location
            emitCurrentReading()
        }

        @Deprecated("Deprecated in Java")
        override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {
        }

        override fun onProviderEnabled(provider: String) {
            emitCurrentReading()
        }

        override fun onProviderDisabled(provider: String) {
            emitCurrentReading()
        }
    }

    fun start() {
        syncRegistration()
    }

    fun stop() {
        unregisterUpdates()
    }

    fun setGpsTrackingEnabled(enabled: Boolean): JSONObject {
        gpsTrackingRequested = enabled
        syncRegistration()
        emitCurrentReading()
        return BridgeResult.success(
            operation = "setGpsEnabled",
            message = if (enabled) "Подписка на Android Location API активна" else "Подписка GPS приостановлена",
            extra = mapOf("enabled" to enabled),
        )
    }

    fun isConnected(): Boolean {
        val loc = lastLocation ?: return false
        return gpsTrackingRequested && hasLocationPermission() && loc.latitude != 0.0 && loc.longitude != 0.0
    }

    @SuppressLint("MissingPermission")
    fun syncRegistration() {
        val lm = locationManager ?: return
        if (!gpsTrackingRequested || !hasLocationPermission()) {
            unregisterUpdates()
            return
        }
        if (updatesRegistered) return
        try {
            if (lm.allProviders.contains(LocationManager.GPS_PROVIDER)) {
                lm.requestLocationUpdates(
                    LocationManager.GPS_PROVIDER,
                    1500L,
                    2f,
                    locationListener,
                    Looper.getMainLooper(),
                )
            }
            if (lm.allProviders.contains(LocationManager.NETWORK_PROVIDER)) {
                lm.requestLocationUpdates(
                    LocationManager.NETWORK_PROVIDER,
                    5000L,
                    10f,
                    locationListener,
                    Looper.getMainLooper(),
                )
            }
            val seed = lm.getLastKnownLocation(LocationManager.GPS_PROVIDER)
                ?: lm.getLastKnownLocation(LocationManager.NETWORK_PROVIDER)
            if (seed != null) {
                lastLocation = seed
            }
            updatesRegistered = true
        } catch (_: SecurityException) {
            updatesRegistered = false
        } catch (_: Exception) {
            updatesRegistered = false
        }
    }

    fun getLocationJson(): JSONObject {
        if (!gpsTrackingRequested) {
            return JSONObject().apply {
                put("available", false)
                put("error", "GPS отключён пользователем")
            }
        }
        if (!hasLocationPermission()) {
            return JSONObject().apply {
                put("available", false)
                put("error", "Нет разрешения на геолокацию (ACCESS_FINE_LOCATION)")
            }
        }
        val loc = lastLocation
        if (loc == null) {
            return JSONObject().apply {
                put("available", false)
                put("error", "Поиск спутников GPS...")
            }
        }
        return JSONObject().apply {
            put("available", true)
            put("latitude", loc.latitude)
            put("longitude", loc.longitude)
            if (loc.hasBearing()) put("headingDeg", loc.bearing.toDouble())
            if (loc.hasAltitude()) put("altitudeM", loc.altitude)
            if (loc.hasSpeed()) put("speedKmh", (loc.speed * 3.6))
            if (loc.hasAccuracy()) put("accuracyM", loc.accuracy.toDouble())
            put("error", JSONObject.NULL)
        }
    }

    private fun emitCurrentReading() {
        eventDispatcher.dispatch("moondrive:gps", getLocationJson())
    }

    private fun unregisterUpdates() {
        if (!updatesRegistered) return
        try {
            locationManager?.removeUpdates(locationListener)
        } catch (_: Exception) {
        }
        updatesRegistered = false
    }

    private fun hasLocationPermission(): Boolean {
        return ContextCompat.checkSelfPermission(
            appContext,
            Manifest.permission.ACCESS_FINE_LOCATION,
        ) == PackageManager.PERMISSION_GRANTED ||
            ContextCompat.checkSelfPermission(
                appContext,
                Manifest.permission.ACCESS_COARSE_LOCATION,
            ) == PackageManager.PERMISSION_GRANTED ||
            permissionManager.isGranted(PermissionManager.KEY_LOCATION)
    }
}
