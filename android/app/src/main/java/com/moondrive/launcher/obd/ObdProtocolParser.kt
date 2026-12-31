package com.moondrive.launcher.obd

/**
 * Pure ELM327 / OBD-II response parsing and adapter classification helpers
 * extracted from [ObdConnectionManager] for direct JVM unit testing.
 */
internal object ObdProtocolParser {
    const val DEFAULT_WIFI_OBD_HOST = "192.168.0.10"
    const val DEFAULT_WIFI_OBD_PORT = 35000

    private val WHITESPACE_AND_PROMPT = Regex("[\\r\\n> ]+")

    fun parseTcpHostPort(raw: String?): Pair<String, Int>? {
        val cleaned = raw?.trim().orEmpty()
            .removePrefix("tcp://")
            .removePrefix("tcp:")
            .trim()
        if (cleaned.isEmpty() || cleaned.equals("auto", ignoreCase = true)) {
            return DEFAULT_WIFI_OBD_HOST to DEFAULT_WIFI_OBD_PORT
        }
        val colonIdx = cleaned.lastIndexOf(':')
        val hostPart = if (colonIdx > 0) cleaned.substring(0, colonIdx).trim() else cleaned
        val portPart = if (colonIdx > 0) cleaned.substring(colonIdx + 1).trim() else ""
        if (hostPart.isEmpty() || hostPart.length > 128 || hostPart.any { it.isWhitespace() }) {
            return null
        }
        val port = if (portPart.isEmpty()) DEFAULT_WIFI_OBD_PORT else portPart.toIntOrNull() ?: return null
        if (port !in 1..65535) return null
        return hostPart to port
    }

    fun isObdErrorResponse(cleanUpper: String): Boolean {
        return cleanUpper.contains("NODATA") ||
            cleanUpper.contains("ERROR") ||
            cleanUpper.contains("UNABLE") ||
            cleanUpper == "TIMEOUT"
    }

    fun parseHexBytes(raw: String, prefix: String): List<Int>? {
        val clean = raw.replace(WHITESPACE_AND_PROMPT, "").uppercase()
        if (isObdErrorResponse(clean)) {
            return null
        }
        val idx = clean.indexOf(prefix.uppercase())
        if (idx == -1) return null
        val dataHex = clean.substring(idx + prefix.length)
        val result = mutableListOf<Int>()
        var i = 0
        while (i + 1 < dataHex.length) {
            val b = dataHex.substring(i, i + 2).toIntOrNull(16) ?: break
            result.add(b)
            i += 2
        }
        return result
    }

    fun parseVin(raw: String): String {
        // ELM with headers off can prepend a length and numbered ISO-TP fragments.
        // Reject missing / reordered fragments and never concatenate two ECU responses.
        val lines = raw.uppercase().lineSequence().map { it.replace(WHITESPACE_AND_PROMPT, "") }
        val payload = StringBuilder()
        var frame = 0
        for (line in lines) {
            if (line.isBlank()) continue
            val fragment = if (line.getOrNull(1) == ':') {
                if (line[0].digitToIntOrNull(16) != frame++) return ""
                line.drop(2)
            } else {
                if (!line.startsWith("490201")) continue
                if (payload.isNotEmpty()) return ""
                line
            }
            payload.append(fragment)
            if (payload.length >= 40) break
        }
        if (!payload.startsWith("490201") || payload.length < 40) return ""
        val vin = payload.substring(6, 40).chunked(2).map {
            (it.toIntOrNull(16) ?: return "").toChar()
        }.joinToString("")
        return vin.takeIf { Regex("[A-HJ-NPR-Z0-9]{17}").matches(it) } ?: ""
    }

    fun isObdBtName(name: String): Boolean {
        return BleObdProfileSelector.isObdBleLikely(name, emptyList()) ||
            name.lowercase().contains("can")
    }

    fun isObdUsbBridge(vendorId: Int): Boolean {
        return vendorId == 0x0403 || // FTDI
            vendorId == 0x10C4 || // Silicon Labs CP210x
            vendorId == 0x1A86 || // WCH CH340/CH341
            vendorId == 0x067B || // Prolific PL2303
            vendorId == 0x2341    // CDC ACM / Arduino CAN
    }
}
