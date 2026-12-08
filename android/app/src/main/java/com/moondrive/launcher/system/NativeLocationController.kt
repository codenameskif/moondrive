package com.moondrive.launcher.system

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.location.GnssStatus
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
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

    @Volatile
    private var lastSatelliteCount: Int? = null

    private var gnssCallback: GnssStatus.Callback? = null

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
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && gnssCallback == null) {
                val cb = object : GnssStatus.Callback() {
                    override fun onSatelliteStatusChanged(status: GnssStatus) {
                        var used = 0
                        for (i in 0 until status.satelliteCount) {
                            if (status.usedInFix(i)) used++
                        }
                        val nextCount = if (used > 0) used else status.satelliteCount
                        if (lastSatelliteCount != nextCount) {
                            lastSatelliteCount = nextCount
                            emitCurrentReading()
                        }
                    }
                }
                gnssCallback = cb
                lm.registerGnssStatusCallback(cb, Handler(Looper.getMainLooper()))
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
        val satCount = lastSatelliteCount ?: loc?.extras?.let { extras ->
            if (extras.containsKey("satellites")) extras.getInt("satellites") else null
        }
        if (loc == null) {
            return JSONObject().apply {
                put("available", false)
                if (satCount != null) put("satellites", satCount)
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
            if (satCount != null) put("satellites", satCount)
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
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            gnssCallback?.let { cb ->
                try {
                    locationManager?.unregisterGnssStatusCallback(cb)
                } catch (_: Exception) {
                }
            }
            gnssCallback = null
        }
        lastSatelliteCount = null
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
