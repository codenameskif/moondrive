# MoonDrive Android Core — Архитектура и протокол Native Bridge

Документ описывает архитектуру нативной оболочки на **Kotlin** для головного устройства (Android 6.0+ / API 23+) и её протокол обмена с веб-интерфейсом MoonDrive (`src/types/nativeBridge.ts`, `src/utils/nativeBridge.ts`).

### Сборка фронтенда для Android WebView
- В `vite.config.ts` задан `base: './'`, а в `index.html` используются относительные пути (`./src/main.tsx`).
- Собранную папку `dist/` нужно поместить в `android/app/src/main/assets/www/` и отдавать через `androidx.webkit.WebViewAssetLoader` (например, `https://appassets.androidplatform.net/assets/www/index.html`) — это избавляет от ограничений `file://` для ES-модулей и локальных ресурсов.

---

## 1. Структура Kotlin-модулей

```text
android/app/src/main/java/com/moondrive/launcher/
├── ui/
│   ├── LauncherActivity.kt          # HOME-активность (CATEGORY_HOME / DEFAULT), WebView host, BACK/HOME lifecycle
│   └── WebViewConfigurator.kt       # WebSettings, WebViewAssetLoader (assets/www/), JS bridge
├── bridge/
│   ├── MoonDriveJsBridge.kt         # @JavascriptInterface для window.MoonDriveBridge (все вызовы в UI/IO потоки)
│   └── NativeEventDispatcher.kt     # Потокобезопасная отправка CustomEvent в WebView через evaluateJavascript
├── obd/
│   ├── ObdManager.kt                # Единый менеджер ELM327 (очередь AT/PID команд, init ATZ/ATE0/ATSP0, цикл опроса)
│   ├── ObdBtSppTransport.kt         # Классический Bluetooth SPP (RFCOMM UUID 00001101-...) для дешёвых ELM327
│   ├── ObdBleTransport.kt           # BLE GATT UART (FFF0 / FFE0 / E7810A71...)
│   ├── ObdUsbSerialTransport.kt     # USB OTG UART (CH340 / CP2102 / FTDI через usb-serial-for-android)
│   └── Elm327PidDecoder.kt          # Декодер стандартных PID (010C, 010D, 0105, ATRV...) -> moondrive:obd
├── media/
│   ├── MediaNotificationListener.kt # NotificationListenerService -> MediaSessionManager.getActiveSessions()
│   ├── MediaSessionController.kt    # Чтение title/artist/album/bitmap, play/pause/next/prev/seek -> moondrive:media
│   └── FmTunerBridge.kt             # Адаптер под OEM/MCU FM-тюнер магнитолы (при наличии)
├── location/
│   ├── LocationTracker.kt           # FusedLocationProviderClient / LocationManager -> moondrive:gps
│   └── LuxSensorTracker.kt          # SensorManager (TYPE_LIGHT) -> moondrive:lux
├── phone/
│   ├── ContactsSyncHelper.kt        # ContactsContract + CallLog.Calls (при синхронизации через системный BT-стек ГУ)
│   └── HfpCallObserver.kt           # Telecom/PhoneState/OEM BT broadcast -> moondrive:phone
└── system/
    ├── AppCatalogManager.kt         # PackageManager (ACTION_MAIN + CATEGORY_LAUNCHER) + запуск сторонних APK
    ├── HardwareController.kt        # SystemCapabilities, AudioManager, WRITE_SETTINGS, Settings.Panel fallback для Android 10+
    └── PowerController.kt           # Перезагрузка / сон / выключение (системные или OEM intents)
```

---

## 2. Протокол обмена React ↔ Kotlin

### 2.1 Вызовы из React в Kotlin (`window.MoonDriveBridge`)
Все методы в `@JavascriptInterface` принимают примитивы или JSON-строку и возвращают примитивы / JSON-строку.

| Категория | Методы в `MoonDriveJsBridge` | Назначение |
|---|---|---|
| **OBD2 / CAN** | `getTelemetry(): String?` | Текущий JSON-снимок `CarTelemetry` |
| | `getObdStatus(): String?` / `getCanStatus(): String?` | Реальное состояние подключения OBD/CAN (`{ available, connected, source, adapterName, protocol }`) |
| | `getModuleStates(): String?` | Сводное состояние модулей (`obd`, `can`, `telemetry`, `gps`, `bluetooth`, `media`, `fm`) |
| | `connectObd(transport, addressOrPort?): Boolean` | Подключение (`bt-spp` \| `ble` \| `usb-serial` \| `can`) |
| | `disconnectObd()` | Закрытие транспорта и остановка опроса |
| | `sendObdRaw(cmd): String?` | Отправка одиночной AT/PID команды (для терминала, DTC, Freeze Frame) |
| | `sendCommand(command, payloadJson?): Boolean` | Универсальная CAN/системная команда (возвращает `true` только при успехе) |
| **GPS / Свет** | `getLocation(): String?` | Последние координаты `GpsReading` |
| | `setGpsEnabled(enabled: Boolean)` | Вкл/выкл подписки на локацию |
| | `getLux(): Int?` | Текущая освещённость (люкс) |
| **MediaSession / FM** | `getExternalMediaState(): String?` | JSON `ExternalMediaSessionState` |
| | `getActiveMediaApp(): String?` | JSON `{ name, packageName, iconDataUrl }` |
| | `openMediaApp(packageName?)` | Запуск активного аудиоприложения |
| | `mediaControl(action, positionSec?): Boolean` | `play` \| `pause` \| `toggle` \| `next` \| `prev` \| `seek` (интерфейс ждёт подтверждения через `moondrive:media`) |
| | `setFmFrequency(freq): Boolean` | Настройка частоты FM-тюнера ГУ |
| | `openMediaListenerSettings()` | `ACTION_NOTIFICATION_LISTENER_SETTINGS` |
| **Аудио / Экран / Модули** | `getSystemCapabilities(): String` | JSON `SystemCapabilities` (какие переключатели реально доступны на этом Android/ГУ) |
| | `setVolume(percent: Int)` | `AudioManager.setStreamVolume(STREAM_MUSIC, ...)` |
| | `setBrightness(percent: Int)` | `Settings.System.SCREEN_BRIGHTNESS` |
| | `getHardwareState(): String?` | JSON `HardwareModules` |
| | `setHardwareModule(module, enabled): String \| Boolean` | Возвращает `true`/`false` или JSON `{ status: 'changed' \| 'rejected' \| 'unavailable', enabled?, reason?, openedSettings? }` |
| | `getBluetoothDevices(): String?` | Список устройств из `BluetoothAdapter.bondedDevices` с реальным флагом `connected` (A2DP/HFP/SPP) |
| | `connectBluetoothDevice(address): Boolean` / `disconnectBluetoothDevice(address): Boolean` | Подключение/отключение реального BT-профиля (должно возвращать `true` только при фактическом запуске/выполнении) |
| **Телефон** | `dial(number)` / `answerCall()` / `endCall()` | Управление звонками |
| | `getContacts(): String?` / `getCallLogs(): String?` | Контакты и журнал вызовов |
| **Лаунчер / Система** | `getInstalledApps(): String` | JSON-список `InstalledAndroidApp[]` с иконками (Base64 PNG) |
| | `launchApp(packageName): Boolean` | `startActivity(getLaunchIntentForPackage(...))` |
| | `openNavigation(target, lat?, lon?)` | Запуск Яндекс Карт / Google Maps / Waze / 2ГИС по Intent |
| | `openLauncherChooser()` | Открыть выбор домашнего экрана (HOME) |
| | `openSystemSettings(section?): Boolean` | Переход в системные настройки / `Settings.Panel` (`main`, `wifi`, `bluetooth`, `display`, `location`) |
| | `reboot()` / `shutdown()` | Перезагрузка или выключение (при наличии привилегий) |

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
