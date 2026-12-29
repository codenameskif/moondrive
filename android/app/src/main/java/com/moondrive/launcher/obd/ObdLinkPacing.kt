package com.moondrive.launcher.obd

/** Session-local adaptation: timeouts are not proof that a PID is unsupported. */
internal class ObdLinkPacing {
    private var pressure = 0
    private var cleanCycles = 0
    private var slowCursor = 0
    private val noData = mutableMapOf<String, Pair<Int, Long>>()
    @Synchronized fun reset() { pressure = 0; cleanCycles = 0; slowCursor=0; noData.clear() }
    @Synchronized fun allow(cmd: String, now: Long): Boolean = (noData[cmd]?.second ?: 0) <= now
    @Synchronized fun observePid(cmd: String, positive: Boolean, explicitNoData: Boolean, now: Long) {
        if (positive) { noData.remove(cmd); return }
        if (!explicitNoData) return
        val count = ((noData[cmd]?.first ?: 0) + 1).coerceAtMost(3)
        noData[cmd] = count to if (count >= 3) now + 120_000L else 0L
    }
    @Synchronized fun observeCycle(failures: Int, elapsed: Long) {
        if (failures > 0 || elapsed > 2500L) {
            pressure = (pressure + if (failures >= 2) 2 else 1).coerceAtMost(5)
            cleanCycles = 0
        } else {
            cleanCycles++
            if (cleanCycles >= 3) { pressure = (pressure - 1).coerceAtLeast(0); cleanCycles = 0 }
        }
    }
    @Synchronized fun slowBudget(default: Int): Int = if (pressure >= 3) 0 else if (pressure >= 1) minOf(1, default) else default
    @Synchronized fun pickSlow(keys:List<String>):List<String> {
        if(keys.isEmpty())return emptyList()
        val budget=slowBudget(keys.size)
        if(budget==0)return emptyList()
        if(budget>=keys.size)return keys
        val start=slowCursor%keys.size
        slowCursor=(start+budget)%keys.size
        return (0 until budget).map{keys[(start+it)%keys.size]}
    }
    @Synchronized fun delay(base: Long): Long = (base + pressure * 400L).coerceAtMost(12_000L)
}
