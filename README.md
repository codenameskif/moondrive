# MoonDrive

Минималистичный автомобильный лаунчер для головных устройств Android (Android 6.0+ / WebView + Kotlin Native Bridge) с акцентом на безопасность в движении, мультимедиа, диагностику OBD-II и быстрое управление модулями автомобиля.

## Возможности

- **Лаунчер и режим вождения**: быстрый запуск навигации и приложений, экран вождения со спидометром (GPS/OBD), управлением звуком и блокировкой.
- **Мультимедиа**: встроенный FM/медиа-интерфейс и интеграция с системными `MediaSession` Android (`MediaController`, NotificationListener).
- **Телефония и контакты**: исходящие звонки, входящие уведомления, журнал вызовов и контакты; в системном журнале событий номера маскируются до последних 3 цифр.
- **OBD-II (ELM327) и телеметрия**:
  - Поддержка Bluetooth SPP, BLE GATT и USB OTG Serial (`CH340`, `CP210x`, `FTDI`, `PL2303`), а также встроенного демо-эмулятора.
  - Чтение DTC (`03`/`07`/`0A`), статус MIL и мониторы готовности (`0101`), стоп-кадр (`02`), VIN (`0902`), кастомные UDS/OBD PID и пресеты.
  - Безопасный рекурсивный парсер формул (`evalPidFormula`) без `eval` и allowlist raw-команд (`ObdCommandPolicy`: только безопасные AT-команды, сервисы чтения и сброс DTC `04`).
- **Обслуживание и навигация**: учёт интервалов ТО по пробегу и времени, погода и дорожные предупреждения, авторежим день/ночь и настраиваемый статус-бар (включая спутники и точность GPS).

## Стек

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons, Vitest
- **Android Core**: Kotlin, `WebViewAssetLoader`, `LocationManager` + `GnssStatus`, `MediaSessionManager`, `TelecomManager`, Bluetooth/USB ELM327

## Локальная разработка

Требования: Node.js 22+, Bun (или npm), Android SDK / JDK 17 для сборки APK.

```bash
# Установка зависимостей
bun install --frozen-lockfile

# Запуск dev-сервера (http://localhost:3000)
npm run dev

# Проверка типов TypeScript
npm run lint

# Юнит-тесты (OBD-парсеры, формулы, пресеты, allowlist)
npm test
```

## Сборка Android APK

Веб-бандл в `android/app/src/main/assets/www` генерируется автоматически при сборке и не хранится в репозитории:

```bash
npm run build:android
cd android
./gradlew testDebugUnitTest assembleDebug --no-daemon
```
