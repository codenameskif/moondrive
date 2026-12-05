# MoonDrive Android Core — Архитектура и протокол Native Bridge

Документ описывает архитектуру нативной оболочки на **Kotlin** для головного устройства (Android 6.0+ / API 23+) и её протокол обмена с веб-интерфейсом MoonDrive (`src/types/nativeBridge.ts`, `src/utils/nativeBridge.ts`).

### Сборка фронтенда для Android WebView
- В `vite.config.ts` задан `base: './'`, а в `index.html` используются относительные пути (`./src/main.tsx`).
- Выполните `npm run build:android` — скрипт соберёт `dist/` и скопирует бандл в `android/app/src/main/assets/www/`.
- В `MainActivity.kt` подключён `androidx.webkit.WebViewAssetLoader` с изолированным origin `https://appassets.androidplatform.net/assets/www/index.html`, отключённым `file://` доступом и проверкой доверенного origin на вызовах `MoonDriveBridge`.

---

## 1. Структура Kotlin-модулей (реализовано в `android/`)

```text
android/app/src/main/java/com/moondrive/launcher/
├── MainActivity.kt                      # HOME/LAUNCHER Activity, WebViewAssetLoader, RoleManager HOME, ресиверы пакетов и onResume-проверка
├── bridge/
│   ├── BridgeResult.kt                  # Единый формат результатов операций: success | rejected | unavailable | error
│   ├── MoonDriveJsBridge.kt             # Защищённый @JavascriptInterface для window.MoonDriveBridge
│   ├── NativeEventDispatcher.kt         # Потокобезопасная отправка CustomEvent с буферизацией ранних событий и проверкой origin
│   └── SystemEventLog.kt                # Кольцевой журнал системных событий и ошибок с трансляцией в React
└── system/
    ├── DeviceFeatureChecker.kt          # Проверка аппаратных и системных возможностей конкретного устройства
    ├── PermissionManager.kt             # Единый менеджер runtime и специальных разрешений с отслеживанием отказов и возврата из настроек
    ├── SystemAudioController.kt         # AudioManager (STREAM_MUSIC get/set) + BroadcastReceiver внешних изменений громкости/mute
    ├── SystemBrightnessController.kt    # Settings.System.SCREEN_BRIGHTNESS + проверка/запрос WRITE_SETTINGS + ContentObserver
    ├── WakeLockController.kt            # PowerManager.WakeLock + FLAG_KEEP_SCREEN_ON с освобождением при паузе, завершении и ошибках
    └── SystemCapabilitiesProvider.kt    # Фактические состояния модулей, SystemCapabilities, HOME-статус, ресиверы ОС и BT bondedDevices
```

---

## 2. Протокол обмена React ↔ Kotlin

### 2.1 Вызовы из React в Kotlin (`window.MoonDriveBridge`)
Все методы в `@JavascriptInterface` принимают примитивы или JSON-строку и возвращают примитивы / JSON-строку.

| Категория | Методы в `MoonDriveJsBridge` | Назначение |
|---|---|---|
| **OBD2 / CAN** | `getObdStatus(): String` / `getCanStatus(): String` | Реальное состояние подключения OBD/CAN (`{ available, connected, ... }`) |
| | `getModuleStates(): String` | Сводное состояние модулей (`obd`, `can`, `telemetry`, `gps`, `bluetooth`, `media`, `fm`) |
| **Разрешения (PermissionManager)** | `getPermissionsState(): String` / `recheckPermissions(): String` | Снимок всех runtime и специальных разрешений Android |
| | `requestPermission(key): String` / `requestAllRuntimePermissions(): String` | Запрос runtime-разрешения (с обработкой отказа) или переход в настройки при постоянном отказе / special |
| | `openPermissionSettings(key): Boolean` | Прямой переход в системные настройки (`write_settings`, `notification_listener`, `app_settings` и др.) |
| **Громкость / Яркость / Экран** | `getVolume(): Int` / `setVolume(percent: Int): String` | Чтение и установка `AudioManager.STREAM_MUSIC` |
| | `canWriteSettings(): Boolean` / `requestWriteSettingsPermission(): Boolean` | Проверка и запрос `Settings.ACTION_MANAGE_WRITE_SETTINGS` |
| | `getBrightness(): Int` / `setBrightness(percent: Int): String` | Глобальная яркость через `Settings.System.SCREEN_BRIGHTNESS` |
| | `setWakeLock(enabled: Boolean): String` / `isWakeLockActive(): Boolean` | Управление `PowerManager.WakeLock` (автоосвобождение в `onStop`/`onDestroy`, при сбое WebView и `UncaughtException`) |
| **Диагностика / Журнал** | `getActualSystemState(): String` / `getDeviceFeatures(): String` | Фактические состояния ОС и проверка доступности функций на устройстве |
| | `getSystemEvents(): String` / `clearSystemEvents(): String` | Журнал системных событий и ошибок Kotlin Core |
| **Модули / Система** | `getSystemCapabilities(): String` | JSON `SystemCapabilities` (с учётом API level и `WRITE_SETTINGS`) |
| | `getHardwareState(): String` | JSON `HardwareModules` + громкость, яркость, `launcher`, `deviceFeatures`, `capabilities`, `pairedDevices` |
| | `setHardwareModule(module, enabled): String` | Единый `BridgeResult` (`{ status: 'success' \| 'rejected' \| 'unavailable' \| 'error', operation, code, message?, reason?, data? }`) |
| | `getBluetoothDevices(): String` | Список устройств из `BluetoothAdapter.bondedDevices` |
| | `connectBluetoothDevice(address): String` / `disconnectBluetoothDevice(address): String` | Возвращает статус возможности управления BT-профилем |
| **Лаунчер / Система** | `getLauncherStatus(): String` / `requestDefaultLauncher(): String` | Проверка и запрос назначения MoonDrive главным экраном (`RoleManager.ROLE_HOME` / `ACTION_HOME_SETTINGS`) |
| | `getInstalledApps(): String` / `launchApp(packageName): String` | Список приложений из `PackageManager` и запуск с ответом `BridgeResult` |
| | `openNavigation(target, latStr?, lonStr?)` | Запуск навигатора (`geo:` Intent) |
| | `openLauncherChooser(): String` | Делегирует `requestDefaultLauncher()` |
| | `openMediaListenerSettings(): Boolean` | `Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS` |
| | `openSystemSettings(section?): Boolean` | Переход в `Settings.Panel` / системные настройки (`main`, `wifi`, `bluetooth`, `display`, `location`) |

### 2.2 События из Kotlin в React (`CustomEvent`)
`NativeEventDispatcher.kt` вызывает в главном потоке:
```kotlin
webView.evaluateJavascript(
  "window.dispatchEvent(new CustomEvent('$eventName', { detail: $jsonPayload }));",
  null
)
```

| Событие | Полезная нагрузка (`detail`) | Частота / триггер |
|---|---|---|
| `moondrive:telemetry` | `{ connected?, ...Partial<CarTelemetry> }` + `dtcCodes`, `protocol` | Кадр CAN / обновление статуса авто |
| `moondrive:obd` | `{ connected, source, adapterName, protocol, vin, dtcCodes, pids, tx, rx, err }` | Цикл опроса ELM327 / терминал |
| `moondrive:gps` | `{ available, latitude, longitude, speedKmh, headingDeg, altitudeM, accuracyM }` | Обновление `LocationListener` |
| `moondrive:media` | `{ active, packageName, appName, iconDataUrl, title, artist, album, artworkDataUrl, isPlaying, durationSec, positionSec }` | Смена трека / состояния в `MediaSession` |
| `moondrive:lux` | `{ lux }` | Изменение датчика освещённости |
| `moondrive:hardware` | `{ wifiEnabled, wifiSsid, hotspotEnabled, bluetoothEnabled, gsmEnabled, gsmOperator, airplaneMode, gpsEnabled, pairedDevices, connectedDevices, capabilities, volume, brightness }` | Смена состояния модулей или громкости |
| `moondrive:permissions` | `{ permissions, allGranted, allRuntimeGranted, recheckedAfterSettings, changedKeys, lastRequest, summary }` | Ответ на runtime-диалог, возврат из настроек (`onResume`), `recheckPermissions` |
| `moondrive:system` | `{ id, timestamp, level, category, code, operation, status, message, details? }` | Новая запись в журнале системных событий и ошибок |
| `moondrive:launcher` | `{ action: 'home_pressed' \| 'role_result', launcher }` | Нажатие кнопки HOME или завершение выбора главного экрана |
| `moondrive:phone` | `{ state: 'idle' \| 'ringing' \| 'dialing' \| 'active', number, name, contacts, callLogs }` | Входящий/активный звонок, синхронизация |
| `moondrive:apps` | `{ apps: InstalledAndroidApp[] }` | Установка / удаление APK |

---

## 3. Обычные права Android vs системные привилегии магнитолы

| Функция | Обычный APK | Требует системных прав / OEM API магнитолы |
|---|---|---|
| **HOME-лаунчер и запуск приложений** | Полностью работает (`CATEGORY_HOME`, `PackageManager`) | — |
| **GPS и датчик света** | Полностью работает (`ACCESS_FINE_LOCATION`, `SensorManager`) | На части дешёвых ГУ датчик света отсутствует (нужен авторежим по времени или габаритам из CAN) |
| **Музыка (`MediaSession`)** | Полностью работает через `NotificationListenerService` (пользователь 1 раз выдаёт доступ к уведомлениям) | Системное автовыдача без диалога — только системному приложению |
| **OBD-II (BT SPP / BLE / USB OTG)** | Полностью работает (`BLUETOOTH_CONNECT`, `BLUETOOTH_SCAN`, `UsbManager`) | На некоторых ГУ встроенный BT урезан под HFP-only — тогда надёжнее USB-ELM327 или BLE |
| **Громкость мультимедиа** | Работает (`AudioManager`) | Раздельное управление каналами navi/radio/MCU — через OEM сервис ГУ |
| **Яркость экрана** | Работает после разрешения `ACTION_MANAGE_WRITE_SETTINGS` | Автояркость/подсветка клавиш по габаритам — через OEM/MCU |
| **Контакты / Журнал / Звонки** | Работает с `READ_CONTACTS`, `READ_CALL_LOG`, `CALL_PHONE` для локального/Android-стека | Внешний Bluetooth HFP на китайских ГУ (FYTS/TS10/UIS7862) часто живёт в отдельном MCU-модуле `com.syu.bt` / `com.qf.bt`, а не в стандартном Android `Telecom` |
| **Тумблеры Wi-Fi / BT / GPS / 4G / Hotspot** | На Android 10+ программное вкл/выкл Wi-Fi и Mobile Data закрыто — можно только открыть `Settings.Panel` / системные настройки | Тихое переключение Wi-Fi, 4G/LTE, Hotspot, GPS без диалогов — только с system signature / root / OEM API |
| **FM-радио, CAN-шина кузова, Reboot/Shutdown** | Стандартного Android API не существует | Всегда завязано на конкретную платформу ГУ (FYT, Topway TS10/TS18, MTC/HCT, AC8227L и т.д.) или внешний USB/WS CAN-адаптер |
