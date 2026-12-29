package com.moondrive.launcher.bridge

/** Bounded pending events. Latest full snapshots replace older ones; operation results retain FIFO order. */
internal class BridgeEventQueue(private val capacity: Int = 128) {
    data class Event(val name: String, val payload: String)
    private val events = ArrayDeque<Event>()
    private var coalesced = 0L
    private var dropped = 0L
    private var peak = 0
    data class Stats(val size: Int, val peak: Int, val coalesced: Long, val dropped: Long)
    private val snapshots = setOf(
        "moondrive:gps", "moondrive:hardware", "moondrive:wifi", "moondrive:apps",
        "moondrive:media", "moondrive:lux", "moondrive:mcu", "moondrive:lifecycle", "moondrive:bluetooth_scan",
        "moondrive:obd_ble_scan", "moondrive:tpms_scan", "moondrive:music-library", "moondrive:music-player",
    )

    init { require(capacity > 0) }

    @Synchronized fun offer(name: String, payload: String) {
        if (name in snapshots) {
            val previous = events.size
            events.removeAll { it.name == name }
            coalesced += (previous - events.size).toLong()
        }
        if (events.size >= capacity) {
            dropped++
            val replaceable = events.indexOfFirst { it.name in snapshots }
            if (replaceable >= 0) events.removeAt(replaceable) else events.removeFirst()
        }
        events.addLast(Event(name, payload))
        peak = maxOf(peak, events.size)
    }

    @Synchronized fun drain(limit: Int): List<Event> {
        val batch = mutableListOf<Event>()
        repeat(minOf(limit, events.size)) { batch.add(events.removeFirst()) }
        return batch
    }

    @Synchronized fun stats() = Stats(events.size, peak, coalesced, dropped)

    @Synchronized fun hasEvents(): Boolean = events.isNotEmpty()
    @Synchronized fun clear() = events.clear()
}
