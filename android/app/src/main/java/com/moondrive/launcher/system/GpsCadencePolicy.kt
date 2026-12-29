package com.moondrive.launcher.system

/** Stationary economy mode only after 90 seconds of measured, accurate zero
 * speed; uncertainty or motion immediately requests the normal cadence. */
data class GpsCadenceState(val stationarySince: Long? = null, val economy: Boolean = false)
object GpsCadencePolicy {
    fun update(state: GpsCadenceState, now: Long, speedMps: Float?, accuracyM: Float?): GpsCadenceState {
        if (speedMps == null || accuracyM == null || !speedMps.isFinite() || !accuracyM.isFinite() ||
            speedMps < 0f || speedMps > 0.6f || accuracyM < 0f || accuracyM > 30f) return GpsCadenceState()
        val since = state.stationarySince?.takeIf { it <= now } ?: now
        return GpsCadenceState(since, now - since >= 90_000L)
    }
}
