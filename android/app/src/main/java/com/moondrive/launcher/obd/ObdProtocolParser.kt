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
        val clean = raw.replace(WHITESPACE_AND_PROMPT, "").uppercase()
        val idx = clean.indexOf("4902")
        if (idx == -1) return ""
        if (idx + 6 > clean.length) return ""
        val payload = clean.substring(idx + 6)
        val sb = StringBuilder()
        var i = 0
        while (i + 1 < payload.length) {
            val ch = payload.substring(i, i + 2).toIntOrNull(16) ?: break
            if (ch in 32..126) sb.append(ch.toChar())
            i += 2
        }
        val vin = sb.toString().trim()
        return if (vin.length >= 10) vin.take(17) else ""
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
