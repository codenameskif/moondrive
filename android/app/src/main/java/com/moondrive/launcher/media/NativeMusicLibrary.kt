package com.moondrive.launcher.media

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.DocumentsContract
import android.util.AtomicFile
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.security.MessageDigest
import java.util.concurrent.Executors

/** SAF-only catalogue. Audio bytes stay on their original volume. All provider queries run off the UI thread. */
class NativeMusicLibrary(context: Context, private val changed: () -> Unit) {
    data class Track(val id: String, val uri: Uri, val root: String, val source: String, val name: String) {
        fun publicJson() = JSONObject().put("id", id).put("source", source)
            .put("title", name.substringBeforeLast('.', name).take(250))
            .put("artist", "").put("album", "").put("durationSec", 0)
        fun storedJson() = publicJson().put("uri", uri.toString()).put("root", root).put("name", name)
    }
    private val app = context.applicationContext
    private val resolver = app.contentResolver
    private val storage = AtomicFile(File(app.filesDir, "native-music-v1.json"))
    private val worker = Executors.newSingleThreadExecutor()
    private val roots = linkedMapOf<String, String>()
    private var rootsDirty = false
    @Volatile private var entries = emptyList<Track>()
    @Volatile private var byId = emptyMap<String, Track>()
    @Volatile private var revision = 0
    @Volatile private var lastScan = 0L
    @Volatile private var closed = false
    @Volatile private var busy = false
    private val refreshQueued = java.util.concurrent.atomic.AtomicBoolean(false)

    init { worker.execute { load(); refreshInternal() } }

    private fun id(uri: Uri): String = "saf-" + MessageDigest.getInstance("SHA-256")
        .digest(uri.toString().toByteArray(Charsets.UTF_8)).take(16).joinToString("") { "%02x".format(it.toInt() and 255) }

    private fun load() {
        try {
            val json = JSONObject(storage.readFully().toString(Charsets.UTF_8))
            val rootList = json.optJSONArray("roots") ?: JSONArray()
            for (i in 0 until minOf(rootList.length(), MAX_ROOTS)) {
                val row = rootList.optJSONObject(i) ?: continue
                val uri = Uri.parse(row.optString("uri"))
                val source = row.optString("source")
                if (uri.scheme == "content" && source in SOURCES) roots[uri.toString()] = source
            }
            val array = json.optJSONArray("tracks") ?: JSONArray()
            val restored = ArrayList<Track>()
            for (i in 0 until minOf(array.length(), MAX_TRACKS)) {
                val r = array.optJSONObject(i) ?: continue
                val uri = Uri.parse(r.optString("uri"))
                val root = r.optString("root")
                val source = roots[root] ?: continue
                if (uri.scheme == "content") restored.add(Track(id(uri), uri, root, source, r.optString("name").take(250)))
            }
            publish(restored.distinctBy { it.id })
        } catch (_: Exception) { /* first launch or corrupt index: never touch source files */ }
    }
    @Synchronized private fun publish(list: List<Track>) {
        entries = list.toList()
        byId = entries.associateBy { it.id }
        revision++
        if (!closed) changed()
    }
    private fun persist(list: List<Track>): Boolean {
        val json = JSONObject().put("roots", JSONArray(roots.map { JSONObject().put("uri", it.key).put("source", it.value) }))
            .put("tracks", JSONArray(list.map { it.storedJson() }))
        var stream: java.io.FileOutputStream? = null
        return try {
            val output = storage.startWrite()
            stream = output
            output.write(json.toString().toByteArray(Charsets.UTF_8))
            storage.finishWrite(output)
            true
        } catch (_: Exception) { stream?.let { storage.failWrite(it) }; false }
    }
    @Synchronized fun page(offset: Int, requested: Int): String {
        val snapshot = entries
        val start = offset.coerceIn(0, snapshot.size)
        val end = minOf(snapshot.size, start + requested.coerceIn(1, 200))
        return JSONObject().put("revision", revision).put("total", snapshot.size).put("busy", busy)
            .put("tracks", JSONArray(snapshot.subList(start, end).map { it.publicJson() })).toString()
    }
    fun find(id: String): Track? = byId[id]
    fun queue(): List<String> = entries.map { it.id }

    /** Only user-selected content URIs can enter the catalogue, never paths supplied by JS. */
    fun add(uris: List<Uri>, source: String, flags: Int) {
        if (closed || source !in SOURCES) return
        val selected = uris.filter { it.scheme == "content" }.distinct().take(MAX_ROOTS)
        for (uri in selected) {
            try { resolver.takePersistableUriPermission(uri, flags and Intent.FLAG_GRANT_READ_URI_PERMISSION) }
            catch (_: Exception) { /* temporary grant can still play this session */ }
        }
        runCatching { worker.execute {
            if (closed) return@execute
            selected.forEach { if (roots.size < MAX_ROOTS || roots.containsKey(it.toString())) { if (roots.put(it.toString(),source)!=source) rootsDirty = true } }
            refreshInternal()
        } }
    }
    fun refreshIfDue() { if (android.os.SystemClock.elapsedRealtime()-lastScan > 60_000L) refresh() }
    fun refresh() {
        if (closed || !refreshQueued.compareAndSet(false, true)) return
        runCatching { worker.execute { try { refreshInternal() } finally { refreshQueued.set(false) } } }
            .onFailure { refreshQueued.set(false) }
    }

    private fun refreshInternal() {
        if (closed) return
        busy = true
        lastScan = android.os.SystemClock.elapsedRealtime()
        try {
            var list = entries
            for ((root, source) in roots.toMap()) {
                if (closed || Thread.currentThread().isInterrupted) return
                val remaining = MAX_TRACKS - list.count { it.root != root }
                if (remaining <= 0) continue
                // A disconnected disk/provider is not a deletion of its index.
                val found = scan(Uri.parse(root), source, remaining) ?: continue
                list = (list.filter { it.root != root } + found).distinctBy { it.id }.take(MAX_TRACKS)
            }
            list = list.sortedWith(compareBy<Track> { it.source }.thenBy { it.name.lowercase(java.util.Locale.ROOT) }.thenBy { it.id })
            if (list != entries || rootsDirty) {
                if (persist(list)) { rootsDirty = false; publish(list) }
                else if (list != entries) publish(list) // current session remains usable even without writable storage
            }
        } finally { busy = false; if (!closed) changed() }
    }

    private fun scan(root: Uri, source: String, limit: Int): List<Track>? { return try {
        val rootKey = root.toString()
        val result = ArrayList<Track>()
        fun item(uri: Uri, name: String, mime: String?) {
            if (result.size < limit && (mime?.startsWith("audio/") == true || name.substringAfterLast('.', "").lowercase(java.util.Locale.ROOT) in EXTENSIONS)) {
                result.add(Track(id(uri), uri, rootKey, source, name.take(250)))
            }
        }
        val projection = arrayOf(DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME, DocumentsContract.Document.COLUMN_MIME_TYPE)
        if (root.pathSegments.firstOrNull() == "tree") {
            val pending = java.util.ArrayDeque<String>()
            val visited = HashSet<String>()
            val rootId=DocumentsContract.getTreeDocumentId(root)
            val rootDoc=DocumentsContract.buildDocumentUriUsingTree(root,rootId)
            val present=resolver.query(rootDoc,arrayOf(DocumentsContract.Document.COLUMN_DOCUMENT_ID),null,null,null)?.use{it.moveToFirst()}?:false
            if (!present) return null
            pending.add(rootId)
            var count = 0
            while (pending.isNotEmpty() && result.size < limit && count < MAX_DOCUMENTS && !closed) {
                val folder = pending.removeFirst()
                if (!visited.add(folder)) continue
                val children = DocumentsContract.buildChildDocumentsUriUsingTree(root, folder)
                val cursor = resolver.query(children, projection, null, null, null) ?: return null
                cursor.use { c ->
                    while (result.size < limit && count < MAX_DOCUMENTS && c.moveToNext()) {
                        if (closed || Thread.currentThread().isInterrupted) return null
                        count++
                        val doc = c.getString(0) ?: continue
                        val name = c.getString(1) ?: doc
                        val mime = c.getString(2)
                        if (mime == DocumentsContract.Document.MIME_TYPE_DIR) {
                            if (pending.size < MAX_DOCUMENTS) pending.add(doc)
                        } else item(DocumentsContract.buildDocumentUriUsingTree(root, doc), name, mime)
                    }
                }
            }
        } else {
            resolver.query(root, arrayOf(android.provider.OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
                if (!c.moveToFirst()) return null
                item(root, c.getString(0) ?: "Audio", resolver.getType(root))
            } ?: return null
        }
        result
    } catch (_: Exception) { null } }

    fun release() { closed = true; worker.shutdownNow() }
    companion object {
        const val MAX_TRACKS = 8000
        private const val MAX_DOCUMENTS = 24000
        private const val MAX_ROOTS = 128
        private val SOURCES = setOf("local", "usb")
        private val EXTENSIONS = setOf("mp3", "wav", "ogg", "flac", "m4a", "aac", "opus", "wma", "amr")
    }
}
