# MoonDrive 1.7.0 Navigation

- Независимое ядро маршрутов и Road Assist; восстановление геометрии, защита GPS, перестроение с ограничением частоты, единая большая и мини-карта.
- Поиск сохранённых мест, координаты и промежуточные точки, приоритет POI вдоль маршрута, отмена старых запросов.
- OSRM + опциональный HTTPS Valhalla + импортируемый локальный направленный граф; возобновляемые офлайн-пакеты.
- Интерфейс Vision и оригинальные фоновые файлы сохранены. Голосовая навигация не добавлена.
- Android 1.7.0 (versionCode 20). update.json и .github не изменены.
- Подробнее о настройках, ограничениях и импорте графа: NAVIGATION_1.7.md.

# MoonDrive 1.6.1 Vision Stable

### Русский
- Интерфейс Vision, все 11 фонов, палитра, Dock, оригинальные рисунки и изображения сохранены. Ручной выбор разрешения не возвращался.
- Удалены принудительная замена виджетов на прогрев двигателя и замена температуры салона при обновлении. Настройки рабочих столов, размеры, режим «Такси», метрики и резервные копии сохраняются. Значения по умолчанию версии 1.6 остаются для новых установок.
- Связь работает при ручном добавлении в Dock; стандартный Dock не менялся.
- Google Sans и JetBrains Mono встроены в APK как WOFF2 (оригинальные файлы с SIL OFL). Русский, казахский и английский текст интерфейса работает офлайн; отсутствующие в самой моноширинной гарнитуре символы используют обычный системный fallback.
- Lite сохраняет оригинальные фоны и отключает тяжёлые эффекты. Полноэкранная векторная карта использует Eco, когда поддерживаются WebGL и BigInt; иначе доступны схема сохранённого маршрута/трека и внешний навигатор. Нет замены реальной карты вымышленными улицами.
- GPS: возраст координат учитывается даже при обновлении количества спутников; устаревшие скорость и курс удаляются через 15 секунд, координаты — через 30 секунд. При возвращении из сна проверяется текущее состояние.
- Часы, анимации, фоновые кэши и запросы погоды учитывают жизненный цикл. Отложенная загрузка полноэкранной погоды, меньшие кэши карты и меньше повторной обработки неизменных данных.
- У погодной колонки доступна прокрутка, если её высоты недостаточно.
- Удалены неиспользуемые зависимости и файлы Google AI Studio. Сохраняются npm lockfile, полный Android-проект, Gradle wrapper, база камер и GitHub Actions.
- Android versionName 1.6.1, versionCode 19, minSdk 23, targetSdk 35. Манифест update.json не изменён: публикация производится через release workflow.

### English
- Preserve the Vision interface and original wallpapers; retain user desktops, widgets, vehicle metrics and Taxi settings during upgrade.
- Bundle the original typefaces locally. Pause invisible UI/network work, retain Lite wallpapers and offer an Eco vector map or an explicitly labelled saved-route schematic.
- Expire stale GPS data, restore live UI state on resume, and keep short-screen weather details scrollable. Remove unused development dependencies.

### Қазақша
- Vision интерфейсі және барлық түпнұсқа фондар сақталды. Жаңартқанда пайдаланушының жұмыс үстелі, виджеттері, автокөлік көрсеткіштері және «Такси» параметрлері өзгермейді.
- Қаріптер офлайн қолжетімді. Lite режимі фондарды сақтайды; карта жеңілдетілген режимде жұмыс істейді немесе сақталған бағыт сызбасын көрсетеді.
- Ескірген GPS деректері тазаланады, ұйқыдан кейін күй жаңартылады. Шағын экрандағы ауа райы деректері айналдыру арқылы қолжетімді.

---

# MoonDrive 1.6.0 Vision

Интерфейс первого макета Vision реализован в рабочем проекте; см. [VISION_1.6.md](VISION_1.6.md).

---

# MoonDrive 1.5.1 Adaptive — UI update

### Русский
- Убрана постоянная плашка рабочих столов с главного экрана, переключение перенесено в центр управления.
- Компактная боковая панель управления с фиксированной кнопкой закрытия; регуляторы, мультимедиа, плитки и быстрые действия.
- Свернутая диагностика Adaptive и один селектор профиля. Ручное разрешение убрано; старые значения сбрасываются в auto.
- Android versionCode 17.

### English
- Dashboard toolbar removed; switch workspaces from the compact control sheet.
- Fixed close control, compact level controls and playback; on-demand Adaptive diagnostics.
- Automatic viewport sizing only; saved manual presets are safely migrated to auto.

### Қазақша
- Жұмыс үстелін таңдау басқару орталығына көшірілді.
- Ықшам басқару панелі және жиналмалы Adaptive диагностикасы.
- Экран өлшемі автоматты анықталады; бұрынғы қолмен қойылған өлшемдер auto күйіне қайтарылады.

---

# MoonDrive 1.5.0 Adaptive

### Русский
- Adaptive, Lite, Balanced, Ultra; выбор качества по памяти, CPU, возможностям WebView и частоте кадров, реакция на нехватку памяти.
- Более лёгкий старт: асинхронный каталог приложений, отложенные кэши и второстепенные экраны; ограничение эффектов и визуализатора.
- Совместимость с WebView: проверки возможностей, упрощённая карта и нативный аварийный интерфейс при сбоях загрузки.
- Пресеты разрешения, адаптивная сетка и безопасные системные отступы; управление оборудованием по доступным возможностям.
- Локальная диагностика, сохранение рабочих столов и настроек Cockpit; Android versionCode 16.

### English
- Automatic and manual performance profiles, resource-aware visual effects, bounded frame-rate sampling, and low-memory handling.
- Deferred caches and screen loading, async app enumeration, legacy feature guards, and native recovery HOME.
- Compact, portrait and wide-screen layouts, capability-aware hardware controls, local performance report. Cockpit settings preserved.

### Қазақша
- Adaptive, Lite, Balanced, Ultra өнімділік режимдері; жад пен WebView мүмкіндіктеріне қарай бейімделу.
- Қосымшаларды асинхронды жүктеу, жеңіл графикалық әсерлер және WebView ақауынан кейінгі нативті қалпына келтіру экраны.
- Әртүрлі экрандарға бейімделу, жабдық мүмкіндіктеріне сәйкес басқару және жергілікті диагностика. Cockpit баптаулары сақталады.

---

# MoonDrive 1.4.0 Cockpit

### Русский
- Пять рабочих столов (Cockpit, Minimal, Navigation, Performance и Classic) и до трёх пользовательских.
- Редактор виджетов с шестью размерами, проверкой пересечений, обменом, перетаскиванием и сохранением.
- Настраиваемые быстрые действия, собственный фон/стиль и содержимое виджетов для каждого стола.
- Центр управления с аппаратными возможностями по данным Android-моста и локальными аудио/темой.
- Автопереключение по достоверной скорости с задержкой и гистерезисом; адаптация портретных и широких экранов.
- Сохранение Classic и прежних настроек; Android versionCode 15.

### English
- Five workspaces and up to three custom workspaces; editable widget grid, quick actions, per-workspace appearance.
- Configurable control center with capability-aware native actions and audio/display controls.
- Opt-in context switching, hysteresis, stable-speed delay, portrait and wide layouts; old grid preserved in Classic.

### Қазақша
- Бес жұмыс үстелі және үш қосымша жеке жұмыс үстелі; виджеттердің орналасуы мен өлшемдерін өзгерту.
- Жылдам әрекеттер, жеке фон және стиль; басқару орталығы Android мүмкіндіктерін ескереді.
- Сенімді жылдамдыққа негізделген автоматты ауысу; портреттік және кең экрандар; Classic бұрынғы торды сақтайды.

---

# Previous release: 1.3.3

### Русский
- Адаптивный каталог приложений: поиск, закреплённые и недавние запускаемые Android-приложения.
- Надёжная обработка ответа нативного моста; обновление списка после возврата в лаунчер.
- Сохранение раскладки, темы и региональных настроек при миграции.
- Нет ложного нуля при отсутствии скорости; улучшения навигации между каталогом и OBD.
- Воспроизводимая сборка npm и проверка подписи APK перед публикацией.

### English
- Adaptive app directory: search, pinned apps and recent Android launches.
- Native launch feedback, catalogue refresh on return, non-destructive profile migration.
- Missing-speed state, improved app/OBD navigation and reproducible npm build.
- APK signature verification before release publication.

### Қазақша
- Бейімделетін қолданбалар каталогы: іздеу, бекітілген және соңғы Android қолданбалары.
- Нативті іске қосу нәтижесін өңдеу, каталогты жаңарту және параметрлерді сақтау.
- Жылдамдық дерегі жоқ кезде бөлек күй, OBD навигациясы және npm тұрақты жинағы.
- Жариялау алдында APK қолтаңбасын тексеру.
