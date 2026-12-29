package com.moondrive.launcher.system

/** A single guarded reload in 15 minutes, only while the launcher really has focus.
 * A delayed heartbeat in camera/background/sleep never triggers a restart. */
internal object HeartbeatRecoveryPolicy {
    const val PROBE_AFTER_MS=90_000L
    const val PROBE_WAIT_MS=30_000L
    const val RELOAD_COOLDOWN_MS=15*60_000L
    fun canReload(active:Boolean,focused:Boolean,reverse:Boolean,age:Long,probeAge:Long,previous:Long,now:Long):Boolean =
        active && focused && !reverse && age>=PROBE_AFTER_MS+PROBE_WAIT_MS && probeAge>=PROBE_WAIT_MS &&
            (previous<=0L || now>=previous&&now-previous>=RELOAD_COOLDOWN_MS)
}
