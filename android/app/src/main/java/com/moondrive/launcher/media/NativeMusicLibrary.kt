package com.moondrive.launcher.media

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.media.MediaMetadataRetriever
import java.util.concurrent.TimeUnit
import android.provider.DocumentsContract
import android.util.AtomicFile
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.security.MessageDigest
import java.util.concurrent.Executors

/** SAF-only catalogue. Audio bytes stay on their original volume. All provider queries run off the UI thread. */
class NativeMusicLibrary(context: Context, private val changed: () -> Unit) {
    data class Track(val id: String, val uri: Uri, val root: String, val source: String, val name: String,
        val path: String = name, val modified: Long = 0, val title: String = "", val artist:String="", val album:String="", val genre:String="", val durationSec:Int=0, val indexed:Boolean=false, val size:Long=-1, val indexedAt:Long=0) {
        fun publicJson() = JSONObject().put("id", id).put("source", source)
            .put("title", title.ifBlank { name.substringBeforeLast('.', name).take(250) })
            .put("artist", artist).put("album", album).put("genre",genre).put("durationSec",durationSec)
        fun storedJson() = publicJson().put("uri", uri.toString()).put("root", root).put("name", name)
            .put("path",path).put("modified",modified).put("indexed",indexed).put("size",size).put("indexedAt",indexedAt)
    }
    private val app = context.applicationContext
    private val resolver = app.contentResolver
    private val storage = AtomicFile(File(app.filesDir, "native-music-v1.json"))
    private val worker = Executors.newSingleThreadScheduledExecutor()
    @Volatile private var hostActive=false
    private var indexPending=false
    private var indexDirty=false
    private var indexBatches=0
    private var lastIndexSave=0L
    private var initialRefreshPending=true
    private var initialRefreshQueued=false
    private val unavailableRoots=HashSet<String>()
    private val playlistOrders=linkedMapOf<String,List<String>>()
    private val roots = linkedMapOf<String, String>()
    private var rootsDirty = false
    @Volatile private var entries = emptyList<Track>()
    @Volatile private var byId = emptyMap<String, Track>()
    @Volatile private var revision = 0
    @Volatile private var lastScan = 0L
    @Volatile private var closed = false
    @Volatile private var busy = false
    private val refreshQueued = java.util.concurrent.atomic.AtomicBoolean(false)
    private val volumeDirty = java.util.concurrent.atomic.AtomicBoolean(false)

    init {
        lastScan=android.os.SystemClock.elapsedRealtime()
        worker.execute { load() }
    }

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
                if (uri.scheme == "content") restored.add(Track(id(uri), uri, root, source, r.optString("name").take(250),r.optString("path",r.optString("name")).take(1000),r.optLong("modified",0),r.optString("title").take(250),r.optString("artist").take(250),r.optString("album").take(250),r.optString("genre").take(100),r.optInt("durationSec",0).coerceIn(0,86400),r.optBoolean("indexed",false),r.optLong("size",-1),r.optLong("indexedAt",0)))
            }
            val orders=json.optJSONObject("playlists")
            for(root in roots.keys){val a=orders?.optJSONArray(root)?:continue;playlistOrders[root]=(0 until minOf(a.length(),MAX_TRACKS)).map{a.optString(it)}.filter{it.isNotBlank()}.distinct()}
            publish(restored.distinctBy { it.id })
        } catch (_: Exception) { /* first launch or corrupt index: never touch source files */ }
    }
    @Synchronized private fun publish(list: List<Track>, notify:Boolean=true) {
        entries = list.toList()
        byId = entries.associateBy { it.id }
        revision++
        if (!closed&&notify) changed()
    }
    private fun persist(list: List<Track>): Boolean {
        val json = JSONObject().put("roots", JSONArray(roots.map { JSONObject().put("uri", it.key).put("source", it.value) }))
            .put("tracks", JSONArray(list.map { it.storedJson() })).put("playlists",JSONObject().apply{playlistOrders.forEach{(k,v)->put(k,JSONArray(v))}})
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
    fun setHostActive(active:Boolean) {
        hostActive=active
        if(active&&!closed)runCatching{worker.execute{
            if(initialRefreshPending&&!initialRefreshQueued){
                initialRefreshQueued=true
                worker.schedule(Runnable{
                    initialRefreshQueued=false
                    if(!closed&&hostActive&&initialRefreshPending){initialRefreshPending=false;refreshInternal()}
                },4,TimeUnit.SECONDS)
            }else if(!initialRefreshPending){if(volumeDirty.get())refresh();else scheduleIndex()}
        }} else if(!active&&!closed)runCatching{worker.execute{flushIndex()}}
    }
    private fun flushIndex(){
        if(indexDirty&&persist(entries)){indexDirty=false;lastIndexSave=android.os.SystemClock.elapsedRealtime()}
    }
    private fun scheduleIndex(){
        if(closed||!hostActive||indexPending||entries.none{!it.indexed&&it.root !in unavailableRoots})return
        indexPending=true
        runCatching{worker.schedule(Runnable {
            indexPending=false
            if(closed||!hostActive)return@Runnable
            val pending=entries.filter{!it.indexed&&it.root !in unavailableRoots}.take(48)
            if(pending.isEmpty())return@Runnable
            val updates=HashMap<String,Track>()
            for(t in pending){if(closed||!hostActive)break;updates[t.id]=index(t)}
            if(updates.isNotEmpty()){
                val next=entries.map{updates[it.id]?:it}
                val done=next.none{!it.indexed&&it.root !in unavailableRoots}
                indexBatches++;indexDirty=true
                // Publish snapshots incrementally, but don't rewrite the entire 8k-track
                // catalogue or transfer it to WebView for every small batch.
                publish(next,done||indexBatches%4==0)
                if(done||android.os.SystemClock.elapsedRealtime()-lastIndexSave>=60000L)flushIndex()
            }
            scheduleIndex()
        },5000,TimeUnit.MILLISECONDS)}.onFailure{indexPending=false}
    }
    private fun index(t:Track):Track{
        val retriever=MediaMetadataRetriever()
        return try{
            retriever.setDataSource(app,t.uri)
            fun tag(key:Int)=retriever.extractMetadata(key)?.trim()?.take(250).orEmpty()
            t.copy(title=tag(MediaMetadataRetriever.METADATA_KEY_TITLE),artist=tag(MediaMetadataRetriever.METADATA_KEY_ARTIST),
                album=tag(MediaMetadataRetriever.METADATA_KEY_ALBUM),genre=tag(MediaMetadataRetriever.METADATA_KEY_GENRE).take(100),
                durationSec=((tag(MediaMetadataRetriever.METADATA_KEY_DURATION).toLongOrNull()?:0L)/1000).coerceIn(0,86400).toInt(),indexed=true,indexedAt=System.currentTimeMillis())
        }catch(_:Exception){t.copy(indexed=true,indexedAt=System.currentTimeMillis())}finally{runCatching{retriever.release()}}
    }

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
    fun refreshIfDue() { if (volumeDirty.get() || android.os.SystemClock.elapsedRealtime()-lastScan > 60_000L) refresh() }
    fun volumeChanged() { volumeDirty.set(true); if(hostActive)refresh() }
    fun refresh() {
        if (closed || !refreshQueued.compareAndSet(false, true)) return
        runCatching { worker.execute {
            try { volumeDirty.set(false); refreshInternal() }
            finally { refreshQueued.set(false); if(!closed&&hostActive&&volumeDirty.get())refresh() }
        } }
            .onFailure { refreshQueued.set(false) }
    }

    private fun refreshInternal() {
        if (closed) return
        initialRefreshPending=false
        busy = true
        lastScan = android.os.SystemClock.elapsedRealtime()
        try {
            var list = entries
            for ((root, source) in roots.toMap()) {
                if (closed || Thread.currentThread().isInterrupted) return
                val remaining = MAX_TRACKS - list.count { it.root != root }
                if (remaining <= 0) continue
                // A disconnected disk/provider is not a deletion of its index.
                val found = scan(Uri.parse(root), source, remaining)
                if(found==null){unavailableRoots.add(root);continue}
                unavailableRoots.remove(root)
                list = (list.filter { it.root != root } + found).distinctBy { it.id }.take(MAX_TRACKS)
            }
            val preferred=playlistOrders.values.flatten().distinct().withIndex().associate{it.value to it.index}
            list = list.sortedWith(compareBy<Track> { preferred[it.id] ?: Int.MAX_VALUE }.thenBy { it.source }.thenBy { it.artist.lowercase(java.util.Locale.ROOT) }.thenBy { it.album.lowercase(java.util.Locale.ROOT) }.thenBy { it.name.lowercase(java.util.Locale.ROOT) }.thenBy { it.id })
            if (list != entries || rootsDirty) {
                if (persist(list)) { rootsDirty = false; indexDirty=false; publish(list) }
                else if (list != entries) publish(list) // current session remains usable even without writable storage
            }
        } finally { busy = false; if (!closed) {changed();scheduleIndex()} }
    }

    private fun scan(root: Uri, source: String, limit: Int): List<Track>? { return try {
        val rootKey = root.toString()
        val result = ArrayList<Track>()
        val playlists=ArrayList<Pair<Uri,String>>()
        val known=entries.associateBy{it.id}
        fun item(uri: Uri, name: String, mime: String?, path:String, modified:Long,size:Long) {
            val ext=name.substringAfterLast('.', "").lowercase(java.util.Locale.ROOT)
            if(ext in setOf("m3u","m3u8")){if(playlists.size<32)playlists.add(uri to path);return}
            if (result.size < limit && (mime?.startsWith("audio/") == true || ext in EXTENSIONS)) {
                val track=Track(id(uri),uri,rootKey,source,name.take(250),path.take(1000),modified,size=size)
                val old=known[track.id]
                result.add(if(old!=null&&(MusicRefreshPolicy.reusable(old.modified,modified,old.size,size,old.name,track.name,old.indexed)||modified<=0&&old.modified<=0&&old.indexed&&old.size==size&&old.name==track.name&&System.currentTimeMillis()-old.indexedAt in 0L..(6*3600_000L)))old.copy(root=rootKey,source=source,path=track.path) else track)
            }
        }
        val projection = arrayOf(DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME, DocumentsContract.Document.COLUMN_MIME_TYPE,DocumentsContract.Document.COLUMN_LAST_MODIFIED,DocumentsContract.Document.COLUMN_SIZE)
        if (root.pathSegments.firstOrNull() == "tree") {
            val pending = java.util.ArrayDeque<Pair<String,String>>()
            val visited = HashSet<String>()
            val rootId=DocumentsContract.getTreeDocumentId(root)
            val rootDoc=DocumentsContract.buildDocumentUriUsingTree(root,rootId)
            val present=resolver.query(rootDoc,arrayOf(DocumentsContract.Document.COLUMN_DOCUMENT_ID),null,null,null)?.use{it.moveToFirst()}?:false
            if (!present) return null
            pending.add(rootId to "")
            var count = 0
            while (pending.isNotEmpty() && result.size < limit && count < MAX_DOCUMENTS && !closed) {
                val (folder,folderPath) = pending.removeFirst()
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
                        val path=if(folderPath.isEmpty())name else "$folderPath/$name"
                        if(path.length>1000)continue
                        if (mime == DocumentsContract.Document.MIME_TYPE_DIR) {
                            if (pending.size < MAX_DOCUMENTS) pending.add(doc to path)
                        } else item(DocumentsContract.buildDocumentUriUsingTree(root, doc), name, mime,path,if(c.isNull(3))0 else c.getLong(3),if(c.isNull(4))-1L else c.getLong(4))
                    }
                }
            }
        } else {
            resolver.query(root, arrayOf(android.provider.OpenableColumns.DISPLAY_NAME,android.provider.OpenableColumns.SIZE), null, null, null)?.use { c ->
                if (!c.moveToFirst()) return null
                val name=c.getString(0) ?: "Audio"; item(root,name,resolver.getType(root),name,0,if(c.isNull(1))-1L else c.getLong(1))
            } ?: return null
        }
        // Folder playlists use only the already authorized tracks in the folder.
        if(root.pathSegments.firstOrNull()=="tree"){
            val selected=playlists.sortedBy{it.second}.firstOrNull()
            val order=selected?.let{(uri,path)->
                val content=readPlaylist(uri)
                if(content==null)emptyList() else NativePlaylistPolicy.orderedPaths(content,path.substringBeforeLast('/',""),result.associate{it.path to it.id})
            }?:emptyList()
            if(playlistOrders[rootKey]!=order){playlistOrders[rootKey]=order;rootsDirty=true}
        }else if(playlists.isNotEmpty()){
            // Individual playlist: only document-ID siblings already granted by SAF.
            val parent=runCatching{DocumentsContract.getDocumentId(root).substringBeforeLast('/',"")}.getOrDefault("")
            val siblings=entries.filter{it.uri.authority==root.authority}.mapNotNull{t->
                val doc=runCatching{DocumentsContract.getDocumentId(t.uri)}.getOrNull()?:return@mapNotNull null
                if(parent.isNotEmpty()&&doc.startsWith("$parent/"))doc.removePrefix("$parent/") to t.id else null
            }.toMap()
            val order=readPlaylist(root)?.let{NativePlaylistPolicy.orderedPaths(it,"",siblings)}?:emptyList()
            if(playlistOrders[rootKey]!=order){playlistOrders[rootKey]=order;rootsDirty=true}
        }
        result
    } catch (_: Exception) { null } }

    private fun readPlaylist(uri:Uri):String?=try{
        resolver.openInputStream(uri)?.use{input->
            val buffer=ByteArray(8192);val out=java.io.ByteArrayOutputStream()
            while(out.size()<=512*1024){val n=input.read(buffer);if(n<0)break;if(n==0)break;out.write(buffer,0,n)}
            if(out.size()>512*1024)null else out.toString("UTF-8")
        }
    }catch(_:Exception){null}
    fun release() { closed = true; worker.shutdownNow() }
    companion object {
        const val MAX_TRACKS = 8000
        private const val MAX_DOCUMENTS = 24000
        private const val MAX_ROOTS = 128
        private val SOURCES = setOf("local", "usb")
        private val EXTENSIONS = setOf("mp3", "wav", "ogg", "flac", "m4a", "aac", "opus", "wma", "amr")
    }
}
