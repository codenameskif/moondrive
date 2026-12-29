package com.moondrive.launcher.storage

import android.content.ContentValues
import android.content.Context
import android.database.DatabaseUtils
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * Локальная база данных SQLite на устройстве для крупных логов телеметрии и кэша карт.
 * Работает напрямую через встроенный Android SQLiteOpenHelper (без Capacitor/Cordova).
 * Все запросы параметризованы; включён режим WAL для надёжной и быстрой записи.
 */
class LocalTelemetryDb(context: Context) :
    SQLiteOpenHelper(context.applicationContext, DB_NAME, null, DB_VERSION) {

    private val dbFile = context.applicationContext.getDatabasePath(DB_NAME)
    private val lock = Any()
    private var writesSincePrune = 0

    override fun onConfigure(db: SQLiteDatabase) {
        super.onConfigure(db)
        try {
            db.enableWriteAheadLogging()
        } catch (_: Exception) {
            // Fallback to default journal mode on restricted ROMs
        }
    }

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS $TABLE_TELEMETRY (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                ts INTEGER NOT NULL,
                source TEXT,
                speed_kmh REAL,
                rpm REAL,
                coolant_c REAL,
                voltage_v REAL,
                lat REAL,
                lng REAL,
                payload_json TEXT NOT NULL
            )
            """.trimIndent(),
        )
        db.execSQL(
            "CREATE INDEX IF NOT EXISTS idx_telemetry_logs_ts ON $TABLE_TELEMETRY(ts DESC, id DESC)",
        )
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS $TABLE_MAP_CACHE (
                cache_key TEXT PRIMARY KEY,
                kind TEXT NOT NULL,
                payload_json TEXT NOT NULL,
                size_bytes INTEGER NOT NULL,
                updated_at INTEGER NOT NULL,
                expires_at INTEGER
            )
            """.trimIndent(),
        )
        db.execSQL(
            "CREATE INDEX IF NOT EXISTS idx_map_cache_kind_updated ON $TABLE_MAP_CACHE(kind, updated_at ASC)",
        )
        db.execSQL(
            "CREATE INDEX IF NOT EXISTS idx_map_cache_expires ON $TABLE_MAP_CACHE(expires_at)",
        )
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        onCreate(db)
    }

    fun appendTelemetry(jsonPayload: String): JSONObject = synchronized(lock) {
        val raw = jsonPayload.trim()
        if (raw.isEmpty()) {
            return errorJson("Пустой payload телеметрии", "INVALID_PAYLOAD")
        }
        val sizeBytes = raw.toByteArray(Charsets.UTF_8).size
        if (sizeBytes > MAX_TELEMETRY_PAYLOAD_BYTES) {
            return errorJson("Размер записи телеметрии превышает лимит", "PAYLOAD_TOO_LARGE")
        }

        val obj = try {
            JSONObject(raw)
        } catch (_: Exception) {
            return errorJson("Некорректный JSON телеметрии", "INVALID_JSON")
        }

        val nowMs = System.currentTimeMillis()
        val ts = optFiniteLong(obj, "ts") ?: nowMs
        val source = obj.optString("source", "").trim().take(32).ifEmpty { null }

        val values = ContentValues().apply {
            put("ts", ts)
            if (source != null) put("source", source) else putNull("source")
            putOptionalDouble(this, "speed_kmh", obj, "speedKmh")
            putOptionalDouble(this, "rpm", obj, "rpm")
            putOptionalDouble(this, "coolant_c", obj, "coolantC")
            putOptionalDouble(this, "voltage_v", obj, "voltageV")
            putOptionalDouble(this, "lat", obj, "lat")
            putOptionalDouble(this, "lng", obj, "lng")
            put("payload_json", raw)
        }

        return try {
            val db = writableDatabase
            val rowId = db.insert(TABLE_TELEMETRY, null, values)
            if (rowId == -1L) {
                return errorJson("Не удалось записать телеметрию в SQLite", "INSERT_FAILED")
            }

            writesSincePrune += 1
            if (writesSincePrune >= TELEMETRY_PRUNE_INTERVAL) {
                writesSincePrune = 0
                pruneTelemetryIfNeeded(db)
            }

            JSONObject().apply {
                put("ok", true)
                put("id", rowId)
                put("ts", ts)
            }
        } catch (ex: Exception) {
            errorJson(ex.message ?: "Ошибка записи SQLite", "SQLITE_ERROR")
        }
    }

    fun queryTelemetry(sinceMs: Long?, untilMs: Long?, limit: Int): JSONObject = synchronized(lock) {
        val safeLimit = limit.coerceIn(1, MAX_QUERY_LIMIT)
        val conditions = ArrayList<String>(2)
        val args = ArrayList<String>(3)

        if (sinceMs != null && sinceMs > 0L) {
            conditions.add("ts >= ?")
            args.add(sinceMs.toString())
        }
        if (untilMs != null && untilMs > 0L) {
            conditions.add("ts <= ?")
            args.add(untilMs.toString())
        }

        val whereClause = if (conditions.isNotEmpty()) {
            "WHERE ${conditions.joinToString(" AND ")}"
        } else {
            ""
        }
        args.add(safeLimit.toString())

        val sql = """
            SELECT id, ts, source, speed_kmh, rpm, coolant_c, voltage_v, lat, lng, payload_json
            FROM $TABLE_TELEMETRY
            $whereClause
            ORDER BY ts DESC, id DESC
            LIMIT ?
        """.trimIndent()

        return try {
            val rows = JSONArray()
            readableDatabase.rawQuery(sql, args.toTypedArray()).use { cursor ->
                val idIdx = cursor.getColumnIndexOrThrow("id")
                val tsIdx = cursor.getColumnIndexOrThrow("ts")
                val sourceIdx = cursor.getColumnIndexOrThrow("source")
                val speedIdx = cursor.getColumnIndexOrThrow("speed_kmh")
                val rpmIdx = cursor.getColumnIndexOrThrow("rpm")
                val coolantIdx = cursor.getColumnIndexOrThrow("coolant_c")
                val voltageIdx = cursor.getColumnIndexOrThrow("voltage_v")
                val latIdx = cursor.getColumnIndexOrThrow("lat")
                val lngIdx = cursor.getColumnIndexOrThrow("lng")
                val payloadIdx = cursor.getColumnIndexOrThrow("payload_json")

                while (cursor.moveToNext()) {
                    val item = try {
                        JSONObject(cursor.getString(payloadIdx))
                    } catch (_: Exception) {
                        JSONObject()
                    }
                    item.put("id", cursor.getLong(idIdx))
                    item.put("ts", cursor.getLong(tsIdx))
                    if (!cursor.isNull(sourceIdx)) item.put("source", cursor.getString(sourceIdx))
                    if (!cursor.isNull(speedIdx)) item.put("speedKmh", cursor.getDouble(speedIdx))
                    if (!cursor.isNull(rpmIdx)) item.put("rpm", cursor.getDouble(rpmIdx))
                    if (!cursor.isNull(coolantIdx)) item.put("coolantC", cursor.getDouble(coolantIdx))
                    if (!cursor.isNull(voltageIdx)) item.put("voltageV", cursor.getDouble(voltageIdx))
                    if (!cursor.isNull(latIdx)) item.put("lat", cursor.getDouble(latIdx))
                    if (!cursor.isNull(lngIdx)) item.put("lng", cursor.getDouble(lngIdx))
                    rows.put(item)
                }
            }

            JSONObject().apply {
                put("ok", true)
                put("engine", ENGINE_NAME)
                put("rows", rows)
            }
        } catch (ex: Exception) {
            errorJson(ex.message ?: "Ошибка чтения телеметрии", "SQLITE_ERROR")
        }
    }

    fun clearTelemetry(): JSONObject = synchronized(lock) {
        return try {
            val deleted = writableDatabase.delete(TABLE_TELEMETRY, null, null)
            writesSincePrune = 0
            JSONObject().apply {
                put("ok", true)
                put("deleted", deleted)
            }
        } catch (ex: Exception) {
            errorJson(ex.message ?: "Ошибка очистки телеметрии", "SQLITE_ERROR")
        }
    }

    fun putMapCache(
        key: String,
        kind: String,
        payloadJson: String,
        expiresAtMs: Long?,
    ): JSONObject = synchronized(lock) {
        val safeKey = sanitizeKey(key) ?: return errorJson("Некорректный ключ кэша", "INVALID_KEY")
        val safeKind = sanitizeKind(kind) ?: return errorJson("Некорректный тип кэша", "INVALID_KIND")
        val sizeBytes = payloadJson.toByteArray(Charsets.UTF_8).size
        if (sizeBytes > MAX_MAP_CACHE_ENTRY_BYTES) {
            return errorJson("Запись кэша превышает допустимый размер", "PAYLOAD_TOO_LARGE")
        }

        val nowMs = System.currentTimeMillis()
        val values = ContentValues().apply {
            put("cache_key", safeKey)
            put("kind", safeKind)
            put("payload_json", payloadJson)
            put("size_bytes", sizeBytes)
            put("updated_at", nowMs)
            if (expiresAtMs != null && expiresAtMs > 0L) {
                put("expires_at", expiresAtMs)
            } else {
                putNull("expires_at")
            }
        }

        return try {
            val db = writableDatabase
            db.beginTransaction()
            try {
                val res = db.insertWithOnConflict(
                    TABLE_MAP_CACHE,
                    null,
                    values,
                    SQLiteDatabase.CONFLICT_REPLACE,
                )
                if (res == -1L) {
                    return errorJson("Не удалось сохранить запись кэша", "INSERT_FAILED")
                }
                pruneMapCacheIfNeeded(db, nowMs)
                db.setTransactionSuccessful()
            } finally {
                db.endTransaction()
            }

            JSONObject().apply {
                put("ok", true)
                put("key", safeKey)
                put("sizeBytes", sizeBytes)
                put("updatedAt", nowMs)
            }
        } catch (ex: Exception) {
            errorJson(ex.message ?: "Ошибка записи кэша SQLite", "SQLITE_ERROR")
        }
    }

    fun getMapCache(key: String): JSONObject = synchronized(lock) {
        val safeKey = sanitizeKey(key) ?: return errorJson("Некорректный ключ кэша", "INVALID_KEY")
        val nowMs = System.currentTimeMillis()

        return try {
            val db = readableDatabase
            val sql = """
                SELECT kind, payload_json, size_bytes, updated_at, expires_at
                FROM $TABLE_MAP_CACHE
                WHERE cache_key = ?
                LIMIT 1
            """.trimIndent()

            db.rawQuery(sql, arrayOf(safeKey)).use { cursor ->
                if (!cursor.moveToFirst()) {
                    return JSONObject().apply {
                        put("ok", true)
                        put("found", false)
                    }
                }
                val kind = cursor.getString(0)
                val payload = cursor.getString(1)
                val sizeBytes = cursor.getLong(2)
                val updatedAt = cursor.getLong(3)
                val expiresAt = if (cursor.isNull(4)) null else cursor.getLong(4)

                if (expiresAt != null && expiresAt > 0L && expiresAt <= nowMs) {
                    try {
                        writableDatabase.delete(TABLE_MAP_CACHE, "cache_key = ?", arrayOf(safeKey))
                    } catch (_: Exception) {
                        // Ignore lazy cleanup error
                    }
                    return JSONObject().apply {
                        put("ok", true)
                        put("found", false)
                    }
                }

                JSONObject().apply {
                    put("ok", true)
                    put("found", true)
                    put("key", safeKey)
                    put("kind", kind)
                    put("payload", payload)
                    put("sizeBytes", sizeBytes)
                    put("updatedAt", updatedAt)
                    if (expiresAt != null) put("expiresAt", expiresAt)
                }
            }
        } catch (ex: Exception) {
            errorJson(ex.message ?: "Ошибка чтения кэша SQLite", "SQLITE_ERROR")
        }
    }

    fun deleteMapCache(key: String): JSONObject = synchronized(lock) {
        val safeKey = sanitizeKey(key) ?: return errorJson("Некорректный ключ кэша", "INVALID_KEY")
        return try {
            val deleted = writableDatabase.delete(TABLE_MAP_CACHE, "cache_key = ?", arrayOf(safeKey))
            JSONObject().apply {
                put("ok", true)
                put("deleted", deleted)
            }
        } catch (ex: Exception) {
            errorJson(ex.message ?: "Ошибка удаления записи кэша", "SQLITE_ERROR")
        }
    }

    fun getStats(): JSONObject = synchronized(lock) {
        return try {
            val db = readableDatabase
            val telemetryCount = DatabaseUtils.queryNumEntries(db, TABLE_TELEMETRY)
            val mapCacheCount = DatabaseUtils.queryNumEntries(db, TABLE_MAP_CACHE)
            var mapCacheBytes = 0L
            db.rawQuery("SELECT COALESCE(SUM(size_bytes), 0) FROM $TABLE_MAP_CACHE", null).use { c ->
                if (c.moveToFirst()) mapCacheBytes = c.getLong(0)
            }
            val dbFileBytes = totalStorageBytes()
            JSONObject().apply {
                put("ok", true)
                put("engine", ENGINE_NAME)
                put("telemetryCount", telemetryCount)
                put("mapCacheCount", mapCacheCount)
                put("mapCacheBytes", mapCacheBytes)
                put("dbFileBytes", dbFileBytes)
            }
        } catch (ex: Exception) {
            errorJson(ex.message ?: "Ошибка получения статистики SQLite", "SQLITE_ERROR")
        }
    }

    /**
     * Удаляет просроченный кэш и лишние строки телеметрии, затем при фрагментации (или force=true)
     * выполняет VACUUM, усечение WAL и PRAGMA optimize для освобождения места на устройстве.
     */
    fun optimize(force: Boolean = false): JSONObject = synchronized(lock) {
        val startedAt = System.currentTimeMillis()
        return try {
            val db = writableDatabase
            val bytesBefore = totalStorageBytes()
            // Explicit maintenance validates the DB first; never auto-delete a corrupt user store.
            if (force) {
                val integrity = db.rawQuery("PRAGMA quick_check(1)",null).use { c -> c.moveToFirst() && c.getString(0) == "ok" }
                if (!integrity) return@synchronized errorJson("SQLite integrity check failed", "SQLITE_INTEGRITY")
            }
            val deletedExpired = db.delete(
                TABLE_MAP_CACHE,
                "expires_at IS NOT NULL AND expires_at > 0 AND expires_at <= ?",
                arrayOf(startedAt.toString()),
            )
            val deletedTelemetry = pruneTelemetryIfNeeded(db)
            pruneMapCacheIfNeeded(db, startedAt)

            val freelistBefore = queryPragmaLong(db, "PRAGMA freelist_count")
            val pageCount = queryPragmaLong(db, "PRAGMA page_count").coerceAtLeast(1L)
            val freelistRatio = freelistBefore.toDouble() / pageCount.toDouble()
            val shouldVacuum = force ||
                deletedExpired > 0 ||
                deletedTelemetry > 0L ||
                (freelistBefore > 0L && (
                    freelistBefore >= VACUUM_MIN_FREELIST_PAGES ||
                        freelistRatio >= VACUUM_MIN_FREELIST_RATIO
                    ))

            var vacuumed = false
            val available = runCatching { android.os.StatFs(dbFile.parentFile?.absolutePath ?: dbFile.absolutePath).availableBytes }.getOrDefault(0L)
            if (shouldVacuum && !db.inTransaction() && available > bytesBefore*2 + 64L*1024*1024) {
                try {
                    db.execSQL("VACUUM")
                    vacuumed = true
                } catch (_: Exception) {
                    // Ignore VACUUM failure (e.g., low free space on head unit)
                }
            }

            try {
                db.rawQuery("PRAGMA wal_checkpoint(TRUNCATE)", null).use { it.moveToFirst() }
            } catch (_: Exception) {
                // Non-fatal on ROMs with custom SQLite builds
            }

            try {
                db.rawQuery("PRAGMA optimize", null).use { it.moveToFirst() }
            } catch (_: Exception) {
                // PRAGMA optimize requires SQLite 3.18+; skip on older Android builds
            }

            val freelistAfter = queryPragmaLong(db, "PRAGMA freelist_count")
            val bytesAfter = totalStorageBytes()
            val reclaimedBytes = (bytesBefore - bytesAfter).coerceAtLeast(0L)
            val durationMs = (System.currentTimeMillis() - startedAt).coerceAtLeast(0L)

            JSONObject().apply {
                put("ok", true)
                put("engine", ENGINE_NAME)
                put("vacuumed", vacuumed)
                put("deletedExpired", deletedExpired)
                put("deletedTelemetry", deletedTelemetry)
                put("freelistBefore", freelistBefore)
                put("freelistAfter", freelistAfter)
                put("bytesBefore", bytesBefore)
                put("bytesAfter", bytesAfter)
                put("reclaimedBytes", reclaimedBytes)
                put("durationMs", durationMs)
            }
        } catch (ex: Exception) {
            errorJson(ex.message ?: "Ошибка оптимизации SQLite", "SQLITE_ERROR")
        }
    }

    private fun totalStorageBytes(): Long = try {
        var total = if (dbFile.exists()) dbFile.length() else 0L
        val walFile = File("${dbFile.path}-wal")
        if (walFile.exists()) total += walFile.length()
        val shmFile = File("${dbFile.path}-shm")
        if (shmFile.exists()) total += shmFile.length()
        total
    } catch (_: Exception) {
        0L
    }

    private fun queryPragmaLong(db: SQLiteDatabase, pragmaSql: String): Long = try {
        db.rawQuery(pragmaSql, null).use { cursor ->
            if (cursor.moveToFirst()) cursor.getLong(0) else 0L
        }
    } catch (_: Exception) {
        0L
    }

    private fun pruneTelemetryIfNeeded(db: SQLiteDatabase): Long {
        val total = DatabaseUtils.queryNumEntries(db, TABLE_TELEMETRY)
        val excess = total - MAX_TELEMETRY_ROWS
        if (excess > 0L) {
            db.execSQL(
                "DELETE FROM $TABLE_TELEMETRY WHERE id IN (SELECT id FROM $TABLE_TELEMETRY ORDER BY ts ASC, id ASC LIMIT ?)",
                arrayOf<Any?>(excess),
            )
            return excess
        }
        return 0L
    }

    private fun pruneMapCacheIfNeeded(db: SQLiteDatabase, nowMs: Long) {
        db.delete(
            TABLE_MAP_CACHE,
            "expires_at IS NOT NULL AND expires_at > 0 AND expires_at <= ?",
            arrayOf(nowMs.toString()),
        )

        var totalBytes = 0L
        var totalCount = 0L
        db.rawQuery(
            "SELECT COUNT(*), COALESCE(SUM(size_bytes), 0) FROM $TABLE_MAP_CACHE",
            null,
        ).use { cursor ->
            if (cursor.moveToFirst()) {
                totalCount = cursor.getLong(0)
                totalBytes = cursor.getLong(1)
            }
        }

        if (totalBytes <= MAX_MAP_CACHE_BYTES && totalCount <= MAX_MAP_CACHE_ENTRIES) {
            return
        }

        val keysToDelete = ArrayList<String>()
        db.rawQuery(
            "SELECT cache_key, size_bytes FROM $TABLE_MAP_CACHE ORDER BY updated_at ASC",
            null,
        ).use { cursor ->
            while (
                cursor.moveToNext() &&
                (totalBytes > MAX_MAP_CACHE_BYTES || totalCount > MAX_MAP_CACHE_ENTRIES)
            ) {
                keysToDelete.add(cursor.getString(0))
                totalBytes -= cursor.getLong(1)
                totalCount -= 1L
            }
        }

        for (k in keysToDelete) {
            db.delete(TABLE_MAP_CACHE, "cache_key = ?", arrayOf(k))
        }
    }

    private fun sanitizeKey(raw: String?): String? {
        val clean = raw?.trim() ?: return null
        if (clean.isEmpty() || clean.length > MAX_KEY_LENGTH) return null
        if (clean.any { it.code < 0x20 || it.code == 0x7F }) return null
        return clean
    }

    private fun sanitizeKind(raw: String?): String? {
        val clean = raw?.trim() ?: return null
        if (clean.isEmpty() || clean.length > MAX_KIND_LENGTH) return null
        if (!KIND_REGEX.matches(clean)) return null
        return clean
    }

    private fun optFiniteLong(obj: JSONObject, key: String): Long? {
        if (!obj.has(key) || obj.isNull(key)) return null
        val value = obj.optDouble(key, Double.NaN)
        if (!value.isFinite() || value < 0.0) return null
        return value.toLong()
    }

    private fun putOptionalDouble(values: ContentValues, col: String, obj: JSONObject, key: String) {
        if (!obj.has(key) || obj.isNull(key)) {
            values.putNull(col)
            return
        }
        val v = obj.optDouble(key, Double.NaN)
        if (v.isFinite()) values.put(col, v) else values.putNull(col)
    }

    private fun errorJson(message: String, code: String): JSONObject = JSONObject().apply {
        put("ok", false)
        put("engine", ENGINE_NAME)
        put("code", code)
        put("error", message)
    }

    companion object {
        const val ENGINE_NAME = "android-sqlite"
        private const val DB_NAME = "moondrive_local.db"
        private const val DB_VERSION = 1
        private const val TABLE_TELEMETRY = "telemetry_logs"
        private const val TABLE_MAP_CACHE = "map_cache"

        private const val MAX_TELEMETRY_ROWS = 10_000L
        private const val TELEMETRY_PRUNE_INTERVAL = 100
        private const val MAX_TELEMETRY_PAYLOAD_BYTES = 32 * 1024

        private const val MAX_MAP_CACHE_BYTES = 64L * 1024L * 1024L
        private const val MAX_MAP_CACHE_ENTRIES = 5_000L
        private const val MAX_MAP_CACHE_ENTRY_BYTES = 4 * 1024 * 1024

        private const val MAX_KEY_LENGTH = 256
        private const val MAX_KIND_LENGTH = 64
        private const val MAX_QUERY_LIMIT = 1_000
        private const val VACUUM_MIN_FREELIST_PAGES = 64L
        private const val VACUUM_MIN_FREELIST_RATIO = 0.15
        private val KIND_REGEX = Regex("^[a-zA-Z0-9_.:-]+$")
    }
}
