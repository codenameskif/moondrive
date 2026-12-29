package com.moondrive.launcher.obd

/** Union of positive standard Mode 01 capability masks, scoped to the current
 * connection. Missing/invalid responses are unknown, never unsupported. */
object ObdPidSupport {
    fun parsePage(raw: String, page: Int): Long? {
        val prefix = "41" + page.toString(16).padStart(2, '0').uppercase()
        var mask = 0L
        var found = false
        raw.lineSequence().forEach { row ->
            val line = row.replace(Regex("[\\s>]"), "").uppercase()
            if (line.startsWith(prefix) && line.length >= 12) {
                val value = line.substring(4, 12).toLongOrNull(16)
                if (value != null) { mask = mask or value; found = true }
            }
        }
        return if (found && mask != 0L) mask else null
    }
    fun permits(pages: Map<Int, Long>, cmd: String): Boolean {
        if (!cmd.startsWith("01") || cmd.length != 4) return true
        val pid = cmd.substring(2).toIntOrNull(16) ?: return true
        if (pid == 0) return true
        val page = ((pid - 1) / 32) * 32
        val mask = pages[page] ?: return true
        return ((mask shr (32 - (pid-page))) and 1L) != 0L
    }
}
