package com.moondrive.launcher.media

import com.moondrive.launcher.ConnectedNav
import android.content.ComponentName
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

/**
 * Системный NotificationListenerService, позволяющий Android MediaSessionManager
 * читать активные сессии внешнего аудиоплеера (Яндекс Музыка, Spotify, VK, AIMP, Poweramp и др.)
 * и управлять воспроизведением без перехвата звука внутри WebView.
 */
class MoonDriveMediaListenerService : NotificationListenerService() {

    override fun onDestroy() { ConnectedNav.clear(); super.onDestroy() }

    override fun onListenerConnected() {
        super.onListenerConnected()
        ConnectedNav.clear()
        runCatching { activeNotifications?.sortedBy { it.postTime }?.forEach { ConnectedNav.update(it) } }
        NativeMediaControllerRegistry.onListenerConnected(
            applicationContext,
            ComponentName(this, MoonDriveMediaListenerService::class.java),
        )
    }

    override fun onListenerDisconnected() {
        ConnectedNav.clear()
        super.onListenerDisconnected()
        NativeMediaControllerRegistry.onListenerDisconnected()
    }

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        ConnectedNav.update(sbn)
        // MediaSession callbacks drive metadata updates; refresh session bindings lazily if needed
        NativeMediaControllerRegistry.refreshIfBound()
    }

    override fun onNotificationRemoved(sbn: StatusBarNotification?) {
        ConnectedNav.update(sbn, true)
        NativeMediaControllerRegistry.refreshIfBound()
    }
}
