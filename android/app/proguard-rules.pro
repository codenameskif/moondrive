# Keep MoonDrive Native Bridge @JavascriptInterface entrypoints intact in release builds
-keepclassmembers class com.moondrive.launcher.bridge.MoonDriveJsBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keepattributes JavascriptInterface, *Annotation*
