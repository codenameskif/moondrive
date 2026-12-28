package com.moondrive.launcher.bridge

/** Bounded pending events. Latest full snapshots replace older ones; operation results retain FIFO order. */
internal class BridgeEventQueue(private val capacity: Int = 128) {
    data class Event(val name: String, val payload: String)
    private val events = ArrayDeque<Event>()
    private val snapshots = setOf(
        "moondrive:gps", "moondrive:hardware", "moondrive:wifi", "moondrive:apps",
        "moondrive:media", "moondrive:lux", "moondrive:bluetooth_scan",
        "moondrive:obd_ble_scan", "moondrive:tpms_scan",
    )

    init { require(capacity > 0) }

    @Synchronized fun offer(name: String, payload: String) {
        if (name in snapshots) events.removeAll { it.name == name }
        if (events.size >= capacity) {
            val replaceable = events.indexOfFirst { it.name in snapshots }
            if (replaceable >= 0) events.removeAt(replaceable) else events.removeFirst()
        }
        events.addLast(Event(name, payload))
    }

    @Synchronized fun drain(limit: Int): List<Event> {
        val batch = mutableListOf<Event>()
        repeat(minOf(limit, events.size)) { batch.add(events.removeFirst()) }
        return batch
    }

    @Synchronized fun hasEvents(): Boolean = events.isNotEmpty()
    @Synchronized fun clear() = events.clear()
}
