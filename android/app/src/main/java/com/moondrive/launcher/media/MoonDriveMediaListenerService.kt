package com.moondrive.launcher.media

import android.content.ComponentName
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

/**
 * Системный NotificationListenerService, позволяющий Android MediaSessionManager
 * читать активные сессии внешнего аудиоплеера (Яндекс Музыка, Spotify, VK, AIMP, Poweramp и др.)
 * и управлять воспроизведением без перехвата звука внутри WebView.
 */
class MoonDriveMediaListenerService : NotificationListenerService() {

    override fun onListenerConnected() {
        super.onListenerConnected()
        NativeMediaControllerRegistry.onListenerConnected(
            applicationContext,
            ComponentName(this, MoonDriveMediaListenerService::class.java),
        )
    }

    override fun onListenerDisconnected() {
        super.onListenerDisconnected()
        NativeMediaControllerRegistry.onListenerDisconnected()
    }

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        // MediaSession callbacks drive metadata updates; refresh session bindings lazily if needed
        NativeMediaControllerRegistry.refreshIfBound()
    }

    override fun onNotificationRemoved(sbn: StatusBarNotification?) {
        NativeMediaControllerRegistry.refreshIfBound()
    }
}
