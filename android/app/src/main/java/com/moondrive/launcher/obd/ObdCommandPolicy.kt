package com.moondrive.launcher.obd

/**
 * Политика безопасности для raw-команд ELM327 (`sendObdRaw`):
 * - разрешены AT-команды (включая `ATSH*` и `ATFCSH*` с корректным 3/6/8-hex заголовком), кроме `ATPP*` и `ATBR*`;
 * - разрешены только сервисы чтения OBD/UDS (`01`, `02`, `03`, `07`, `09`, `0A`, `19`, `21`, `22`) и сервис `04` (сброс DTC);
 * - отклоняются команды с управляющими символами (`\r`, `\n` и т.п.), посторонними знаками и запись в ЭБУ (`2E`, `27`, `10`, `11`, `31`, `3D`, `85` и др.).
 */
object ObdCommandPolicy {
    private val AT_COMMAND_REGEX = Regex("^AT[A-Z0-9@]{1,14}$")
    private val AT_HEADER_COMMAND_REGEX = Regex("^AT(?:FC)?SH(?:[0-9A-F]{3}|[0-9A-F]{6}|[0-9A-F]{8})$")
    private val ALLOWED_SERVICE_PATTERNS = listOf(
        Regex("^01[0-9A-F]{2}$"),
        Regex("^02[0-9A-F]{2,4}$"),
        Regex("^03$"),
        Regex("^04$"),
        Regex("^06[0-9A-F]{2}$"),
        Regex("^07$"),
        Regex("^09[0-9A-F]{2}$"),
        Regex("^0A$"),
        Regex("^19[0-9A-F]{2,6}$"),
        Regex("^21[0-9A-F]{2,6}$"),
        Regex("^22[0-9A-F]{4,6}$"),
    )

    fun normalizeAllowed(command: String?): String? {
        val raw = command?.trim().orEmpty()
        if (raw.isEmpty()) return null
        if (raw.any { it.code < 0x20 || it.code > 0x7E }) return null
        if (raw.any { !(it in 'A'..'Z' || it in 'a'..'z' || it in '0'..'9' || it == ' ' || it == '@') }) {
            return null
        }

        val normalized = raw.replace(" ", "").uppercase()
        if (normalized.length !in 2..16) return null

        if (normalized.startsWith("AT")) {
            if (normalized.startsWith("ATPP") || normalized.startsWith("ATBR")) {
                return null
            }
            if (normalized.startsWith("ATSH") || normalized.startsWith("ATFCSH")) {
                return if (AT_HEADER_COMMAND_REGEX.matches(normalized)) normalized else null
            }
            return if (AT_COMMAND_REGEX.matches(normalized)) normalized else null
        }

        return if (ALLOWED_SERVICE_PATTERNS.any { it.matches(normalized) }) normalized else null
    }

    fun isAllowed(command: String?): Boolean = normalizeAllowed(command) != null
}
