package com.moondrive.launcher.system

/** Main-thread state machine. Android foreground, screen and confirmed MCU sleep
 * are independent signals; no charging/battery heuristic is an ACC signal. */
internal class AutomotiveLifecycle {
    private var initialized = false
    @Volatile var hostResumed = false
        private set
    @Volatile var screenInteractive = true
        private set
    @Volatile var mcuSleeping = false
        private set
    @Volatile var active = false
        private set
    @Volatile var transitions = 0
        private set
    @Volatile var wakeCount = 0
        private set
    @Volatile var lastReason = "startup"
        private set

    /** Returns true only when native workers need to change state. */
    fun update(host: Boolean = hostResumed, screen: Boolean = screenInteractive,
               sleeping: Boolean = mcuSleeping, reason: String): Boolean {
        hostResumed = host
        screenInteractive = screen
        mcuSleeping = sleeping
        val next = host && screen && !sleeping
        if (initialized && next == active) return false
        initialized = true
        if (next && transitions > 0) wakeCount++
        active = next
        transitions++
        lastReason = reason
        return true
    }
}
