package com.moondrive.launcher

import android.annotation.TargetApi
import android.app.Activity
import android.content.*
import android.os.*
import android.view.SurfaceControlViewHost.SurfacePackage
import android.view.SurfaceHolder
import android.view.SurfaceView

/** Opt-in panel for another package. Never captures screens or synthesizes touches. */
@TargetApi(30)
internal class AppPanel private constructor(
    private val host: Activity, private val target: ComponentName, private val uid: Int,
    private val unavailable: () -> Unit,
) : ServiceConnection, SurfaceHolder.Callback {
    private val main = Handler(Looper.getMainLooper())
    val view = SurfaceView(host)
    private var bound = false
    private var closed = false
    private var peer: Messenger? = null
    private var generation = 0
    private var lastSize = 0 to 0
    private val timeout = Runnable { if (!closed) unavailable() }
    private val reply = Messenger(Handler(Looper.getMainLooper()) { msg ->
        if (msg.what == 2 && msg.sendingUid == uid && !closed && msg.arg1 == generation) {
            try {
                @Suppress("DEPRECATION")
                val pkg = msg.data.getParcelable<SurfacePackage>("surface") ?: error("no surface")
                view.setChildSurfacePackage(pkg)
                main.removeCallbacks(timeout)
            } catch (_: Exception) { fail() }
        }
        true
    })

    init { view.holder.addCallback(this) }
    private fun fail() { main.post(timeout) }
    private fun request() {
        val remote = peer ?: return
        val token = view.hostToken ?: return
        if (!view.holder.surface.isValid || view.width <= 0 || view.height <= 0) return
        val size = view.width to view.height
        if (size == lastSize) return
        lastSize = size
        main.removeCallbacks(timeout)
        main.postDelayed(timeout, 4000L)
        try {
            remote.send(Message.obtain(null, 1, ++generation, 0).apply {
                replyTo = reply
                data = Bundle().apply {
                    putBinder("host", token)
                    putInt("display", view.display.displayId)
                    putInt("width", size.first)
                    putInt("height", size.second)
                }
            })
        } catch (_: Exception) { fail() }
    }
    override fun surfaceCreated(holder: SurfaceHolder) {
        if (closed) return
        main.postDelayed(timeout, 4000L)
        bound = runCatching {
            host.bindService(Intent(ACTION).setComponent(target), this, Context.BIND_AUTO_CREATE)
        }.getOrDefault(false)
        if (!bound) fail()
    }
    override fun surfaceChanged(holder: SurfaceHolder, format: Int, width: Int, height: Int) = request()
    override fun surfaceDestroyed(holder: SurfaceHolder) = detach()
    override fun onServiceConnected(name: ComponentName, service: IBinder) {
        if (closed || !bound || name != target) return
        peer = Messenger(service)
        request()
    }
    override fun onNullBinding(name: ComponentName) = fail()
    override fun onBindingDied(name: ComponentName) = fail()
    override fun onServiceDisconnected(name: ComponentName) = fail()
    private fun detach() {
        main.removeCallbacks(timeout)
        runCatching { peer?.send(Message.obtain(null, 3, generation, 0).apply { replyTo = reply }) }
        peer = null
        if (bound) runCatching { host.unbindService(this) }
        bound = false
        lastSize = 0 to 0
        generation++
    }
    fun close() {
        closed = true
        view.holder.removeCallback(this)
        detach()
    }
    companion object {
        private const val ACTION = "com.moondrive.launcher.PANEL_V1"
        fun create(host: Activity, name: String, unavailable: () -> Unit): AppPanel? {
            val info = host.packageManager.queryIntentServices(Intent(ACTION).setPackage(name), 0)
                .map { it.serviceInfo }.firstOrNull { it.packageName == name && it.exported && it.enabled } ?: return null
            return AppPanel(host, ComponentName(name, info.name), info.applicationInfo.uid, unavailable)
        }
    }
}
