package com.moondrive.launcher.system

/** Only explicit renderer/load failures count. Normal process eviction/sleep never increments it. */
object AdaptiveRecoveryPolicy {
    const val WINDOW_MS = 120_000L
    const val LIMIT = 2
    data class Failure(val count: Int, val atMs: Long)
    fun recent(previous: Failure, now: Long): Boolean =
        previous.atMs > 0L && now >= previous.atMs && now - previous.atMs <= WINDOW_MS
    fun record(previous: Failure, now: Long): Failure =
        Failure(if (recent(previous, now)) (previous.count.coerceIn(0, LIMIT) + 1).coerceAtMost(LIMIT) else 1, now)
    fun shouldRecover(previous: Failure, now: Long): Boolean =
        recent(previous, now) && previous.count >= LIMIT
}
