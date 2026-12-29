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
import android.os.SystemClock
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

    @Volatile private var hostActive = false

    @Volatile
    private var updatesRegistered = false

    @Volatile
    private var lastLocation: Location? = null

    @Volatile
    private var lastLocationIsSeed = false

    @Volatile
    private var lastSatelliteCount: Int? = null

    private var gnssCallback: GnssStatus.Callback? = null
    private var cadence = GpsCadenceState()

    private val locationListener = object : LocationListener {
        override fun onLocationChanged(location: Location) {
            if (!gpsTrackingRequested || !hostActive) return
            val previous = lastLocation
            // Network fixes should not replace a recent, more accurate GNSS fix.
            if (location.provider == LocationManager.NETWORK_PROVIDER &&
                previous != null && previous.provider == LocationManager.GPS_PROVIDER &&
                locationAgeMs(previous) < 8000L && previous.hasAccuracy() &&
                (!location.hasAccuracy() || location.accuracy > previous.accuracy)) return
            lastLocation = location
            lastLocationIsSeed = false
            emitCurrentReading()
            if (location.provider == LocationManager.GPS_PROVIDER) {
                val next = GpsCadencePolicy.update(cadence, SystemClock.elapsedRealtime(),
                    location.speed.takeIf { location.hasSpeed() }, location.accuracy.takeIf { location.hasAccuracy() })
                val changed = next.economy != cadence.economy
                cadence = next
                if (changed) syncRegistration(force = true)
            }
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

    fun start() = setHostActive(true)

    @Synchronized
    fun setHostActive(active: Boolean) {
        hostActive = active
        cadence = GpsCadenceState()
        if (active) {
            lastLocationIsSeed = true
            syncRegistration(force = true)
        } else {
            lastLocationIsSeed = true
            lastSatelliteCount = null
            unregisterUpdates()
        }
    }

    @Synchronized
    fun stop() {
        hostActive = false
        unregisterUpdates()
    }

    @Synchronized
    fun setGpsTrackingEnabled(enabled: Boolean): JSONObject {
        gpsTrackingRequested = enabled
        if (!enabled) { lastLocation = null; lastLocationIsSeed = false; cadence = GpsCadenceState() }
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
        return hostActive && gpsTrackingRequested && hasLocationPermission() && locationAgeMs(loc) <= MAX_POSITION_FIX_AGE_MS && isProviderEnabled(loc.provider)
    }

    @SuppressLint("MissingPermission")
    @Synchronized
    fun syncRegistration(force: Boolean = false) {
        val lm = locationManager ?: return
        if (!hostActive || !gpsTrackingRequested || !hasLocationPermission()) {
            unregisterUpdates()
            return
        }
        if (force) unregisterUpdates()
        if (updatesRegistered) return
        // Providers are independent: a coarse-only permission or OEM GPS failure
        // must not prevent network registration or leave a half-registered listener.
        for ((provider, interval) in listOf(
            LocationManager.GPS_PROVIDER to (if (cadence.economy) 3500L else 1500L),
            LocationManager.NETWORK_PROVIDER to (if (cadence.economy) 8000L else 5000L),
        )) {
            try {
                if (lm.allProviders.contains(provider)) {
                    lm.requestLocationUpdates(provider, interval, 0f, locationListener, Looper.getMainLooper())
                    updatesRegistered = true
                }
            } catch (_: Exception) { /* retry on the next host resume */ }
        }
        val seed = listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)
            .mapNotNull { provider -> runCatching { lm.getLastKnownLocation(provider) }.getOrNull() }
            .filter { isProviderEnabled(it.provider) }
            .minByOrNull { locationAgeMs(it) }
        val existing = lastLocation
        if (seed != null && (existing == null || locationAgeMs(seed) < locationAgeMs(existing))) {
            lastLocation = seed
            lastLocationIsSeed = true
        }
        if (updatesRegistered && Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && gnssCallback == null) {
            val cb = object : GnssStatus.Callback() {
                override fun onSatelliteStatusChanged(status: GnssStatus) {
                    var used = 0
                    for (i in 0 until status.satelliteCount) if (status.usedInFix(i)) used++
                    val nextCount = if (used > 0) used else status.satelliteCount
                    if (lastSatelliteCount != nextCount) {
                        lastSatelliteCount = nextCount
                        emitCurrentReading()
                    }
                }
            }
            try {
                if (lm.registerGnssStatusCallback(cb, Handler(Looper.getMainLooper()))) gnssCallback = cb
            } catch (_: Exception) { /* GNSS status is optional */ }
        }
    }

    fun pushCurrentState() = emitCurrentReading()

    /** Only quality information, no coordinates or location history. */
    fun getQualityJson(): JSONObject = JSONObject().apply {
        put("requested", gpsTrackingRequested)
        put("stationaryEconomy", cadence.economy)
        put("registered", updatesRegistered)
        put("permissionGranted", hasLocationPermission())
        put("available", isConnected())
        put("hostActive", hostActive)
        lastSatelliteCount?.let { put("satellites", it) }
        lastLocation?.let { loc ->
            put("fixAgeMs", locationAgeMs(loc))
            if (loc.hasAccuracy() && loc.accuracy.isFinite()) put("accuracyM", loc.accuracy.toDouble())
            put("cached", lastLocationIsSeed)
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
        val ageMs = locationAgeMs(loc)
        if (ageMs > MAX_POSITION_FIX_AGE_MS || !isProviderEnabled(loc.provider)) {
            return JSONObject().apply {
                put("available", false)
                if (satCount != null) put("satellites", satCount)
                put("error", "Поиск спутников GPS...")
            }
        }
        val isFreshLiveFix = !lastLocationIsSeed && ageMs in 0L..MAX_SPEED_FIX_AGE_MS
        val isNetworkFix = loc.provider == LocationManager.NETWORK_PROVIDER
        val accuracyOk = !loc.hasAccuracy() || loc.accuracy <= MAX_SPEED_ACCURACY_M
        val allowMotionTelemetry = isFreshLiveFix && !isNetworkFix && accuracyOk

        return JSONObject().apply {
            put("available", true)
            put("fixAgeMs", ageMs)
            put("latitude", loc.latitude)
            put("longitude", loc.longitude)
            if (allowMotionTelemetry && loc.hasBearing() && !loc.bearing.isNaN() && !loc.bearing.isInfinite()) {
                put("headingDeg", loc.bearing.toDouble())
            } else {
                put("headingDeg", JSONObject.NULL)
            }
            if (loc.hasAltitude()) put("altitudeM", loc.altitude)
            if (allowMotionTelemetry && loc.hasSpeed() && !loc.speed.isNaN() && !loc.speed.isInfinite() && loc.speed >= 0f) {
                val rawKmh = loc.speed * 3.6
                put("speedKmh", if (rawKmh < SPEED_DEADZONE_KMH) 0.0 else rawKmh)
            } else {
                put("speedKmh", JSONObject.NULL)
            }
            if (loc.hasAccuracy()) put("accuracyM", loc.accuracy.toDouble())
            if (satCount != null) put("satellites", satCount)
            put("error", JSONObject.NULL)
        }
    }

    private fun isProviderEnabled(provider: String?): Boolean = try {
        provider != null && locationManager?.isProviderEnabled(provider) == true
    } catch (_: Exception) {
        false
    }

    private fun locationAgeMs(loc: Location): Long {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.JELLY_BEAN_MR1) {
            val nanos = loc.elapsedRealtimeNanos
            if (nanos > 0L) {
                val diffNanos = SystemClock.elapsedRealtimeNanos() - nanos
                return if (diffNanos >= 0L) diffNanos / 1_000_000L else Long.MAX_VALUE
            }
        }
        val t = loc.time
        if (t <= 0L) return Long.MAX_VALUE
        val diffMs = System.currentTimeMillis() - t
        return if (diffMs >= 0L) diffMs else Long.MAX_VALUE
    }

    private fun emitCurrentReading() {
        eventDispatcher.dispatch("moondrive:gps", getLocationJson())
    }

    private fun unregisterUpdates() {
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

    companion object {
        private const val MAX_SPEED_FIX_AGE_MS = 15_000L
        private const val MAX_POSITION_FIX_AGE_MS = 30_000L
        private const val MAX_SPEED_ACCURACY_M = 50f
        private const val SPEED_DEADZONE_KMH = 2.0
    }
}
