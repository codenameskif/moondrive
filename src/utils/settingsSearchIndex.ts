import type { SettingsCategory } from '../components/views/SettingsView';
import { getLang, t } from './i18n';

export interface SettingsSearchItem {
  id: string;
  category: SettingsCategory;
  categoryLabelKey: string;
  titleKey: string;
  keywords: string;
}

export const SETTINGS_SEARCH_INDEX: SettingsSearchItem[] = [
  {id:'wheel',category:'gestures',categoryLabelKey:'Жесты и кнопки',titleKey:'Кнопки руля',keywords:'steering wheel key обучение пульт руль кнопки на руле'},
  {id:'track',category:'wx',categoryLabelKey:'Карта и погода',titleKey:'Обратный след',keywords:'GPX TrackBack трек след обратный маршрут импорт экспорт запись'},
  {id:'box',category:'maint',categoryLabelKey:'Автомобиль',titleKey:'Автомобильный чёрный ящик',keywords:'black box черный ящик событие телеметрия запись авария csv json'},
  {id:'usb',category:'connections',categoryLabelKey:'Подключения',titleKey:'Устройства USB и автоматизация Android',keywords:'USB GPS TPMS CANable SLCAN NMEA Intent Tasker MacroDroid Automate'},
  {id:'clean',category:'backup',categoryLabelKey:'Копия и сброс',titleKey:'Очистить временный кэш карты',keywords:'очистка кэш данные журналы полный сброс'},
  {id:'updates',category:'apk',categoryLabelKey:'Система и обновления',titleKey:'Проверить обновления',keywords:'обновление apk update ota'},
  {id:'profile',category:'view',categoryLabelKey:'Экран',titleKey:'Профиль',keywords:'adaptive performance lite balanced ultra производительность адаптивный профиль быстродействие'},
  {id:'speedvol',category:'media',categoryLabelKey:'Звук и музыка',titleKey:'Компенсация громкости от скорости',keywords:'громкость по скорости speed volume'},
  {id:'tpms',category:'connections',categoryLabelKey:'Подключения',titleKey:'Bluetooth TPMS (датчики шин)',keywords:'давление датчики колес TPMS шины pressure tyres'},
  {id:'rules',category:'automation',categoryLabelKey:'Сценарии',titleKey:'Автоматические сценарии',keywords:'геозона автозапуск двигатель зажигание acc запуск события правила зона маршрут'},
  {id:'logs',category:'backup',categoryLabelKey:'Копия и сброс',titleKey:'Логи и отчёт об ошибках',keywords:'отчет отчёт лог ошибки crash logs'},
  {id:'speed',category:'safe',categoryLabelKey:'Безопасность',titleKey:'Оповещение о превышении скорости',keywords:'скорость лимит ограничение порог speed'},
  {id:'country',category:'system',categoryLabelKey:'Общие',titleKey:'Страна',keywords:'страна регион country'},
  {id:'money',category:'system',categoryLabelKey:'Общие',titleKey:'Валюта расчётов',keywords:'валюта деньги тенге'},
  {id:'lang',category:'system',categoryLabelKey:'Общие',titleKey:'Язык',keywords:'язык language'},
  {id:'fuel-check',category:'maint',categoryLabelKey:'Автомобиль',titleKey:'После заправки',keywords:'качество топлива бензин заправка fuel quality жанармай'},
  {id:'tank',category:'maint',categoryLabelKey:'Автомобиль',titleKey:'Объём бака (литры)',keywords:'бак объем топливо цена'},
  {id:'tyreregion',category:'maint',categoryLabelKey:'Автомобиль',titleKey:'Настройка дат смены резины',keywords:'шины сезон регион зимняя летняя'},
  {id:'homeapp',category:'system',categoryLabelKey:'Общие',titleKey:'Лаунчер по умолчанию (HOME)',keywords:'домой запуск launcher home'},
  // Экран (view)
  {
    id: 'view-brightness',
    category: 'view',
    categoryLabelKey: 'Экран',
    titleKey: 'Яркость экрана',
    keywords: 'brightness screen dim slider подсветка экран яркость затемнение',
  },
  {
    id: 'view-autobrightness',
    category: 'view',
    categoryLabelKey: 'Экран',
    titleKey: 'Автояркость по времени суток',
    keywords: 'auto brightness night evening day lux sensor датчик света автояркость время суток',
  },
  {
    id: 'view-layout',
    category: 'view',
    categoryLabelKey: 'Экран',
    titleKey: 'Макет главного экрана',
    keywords: 'home layout widgets preset колонки виджеты макет сетка главный рабочий стол редактор workspace panorama portrait cockpit ultrawide vision',
  },
  {
    id: 'view-bg',
    category: 'view',
    categoryLabelKey: 'Экран',
    titleKey: 'Фон главного экрана',
    keywords: 'wallpaper photo night background theme фото затемнение сакура луна обои аэродинамика матовый фон',
  },
  {
    id: 'view-dock-pos',
    category: 'view',
    categoryLabelKey: 'Экран',
    titleKey: 'Расположение панели',
    keywords: 'dock position bottom left right док панель слева справа снизу',
  },
  {
    id: 'view-dock-max',
    category: 'view',
    categoryLabelKey: 'Экран',
    titleKey: 'Количество значков в панели',
    keywords: 'dock icons count pinned док иконки значки количество',
  },
  {
    id: 'view-driver-name',
    category: 'view',
    categoryLabelKey: 'Экран',
    titleKey: 'Имя водителя в приветствии',
    keywords: 'driver name greeting имя водитель приветствие',
  },
  {
    id: 'view-car-brand-logo',
    category: 'view',
    categoryLabelKey: 'Экран',
    titleKey: 'Логотип автомобиля при запуске',
    keywords: 'car brand logo emblem startup boot greeting марка логотип авто запуск приветствие эмблема',
  },
  {
    id: 'view-theme-mode',
    category: 'view',
    categoryLabelKey: 'Экран',
    titleKey: 'Тема оформления',
    keywords: 'dark light theme night amoled oled темная светлая ночь день амолед тема',
  },
  {
    id: 'view-accent',
    category: 'view',
    categoryLabelKey: 'Экран',
    titleKey: 'Акцентный цвет',
    keywords: 'accent color theme палитра цвет акцент',
  },
  {
    id: 'view-font',
    category: 'view',
    categoryLabelKey: 'Экран',
    titleKey: 'Размер шрифта',
    keywords: 'font size scale text family шрифт масштаб текст крупный мелкий',
  },
  {
    id: 'view-wakelock',
    category: 'view',
    categoryLabelKey: 'Экран',
    titleKey: 'Не выключать экран в поездке (Wake Lock)',
    keywords: 'wake lock screen sleep always on блокировка сна экран не гаснет',
  },
  {
    id: 'view-effects',
    category: 'view',
    categoryLabelKey: 'Экран',
    titleKey: 'Эффекты',
    keywords: 'animations blur fps performance reduce motion эффекты анимация плавность размытие',
  },

  // Строка состояния (bar)
  {
    id: 'bar-general',
    category: 'bar',
    categoryLabelKey: 'Строка состояния',
    titleKey: 'Строка состояния',
    keywords: 'status bar clock seconds time 24 12 date calendar pill часы дата секунды строка',
  },
  {
    id: 'bar-icons',
    category: 'bar',
    categoryLabelKey: 'Строка состояния',
    titleKey: 'Текущий порядок в строке',
    keywords: 'status icons wifi bt gps obd order hide значки порядок скрыть статусбар',
  },

  // Карта и погода (wx)
  {
    id: 'wx-navi',
    category: 'wx',
    categoryLabelKey: 'Карта и погода',
    titleKey: 'Внешний навигатор для кнопки «Карты»',
    keywords: 'navigator maps google waze yandex 2gis offline 3d навигация карты оффлайн яндекс гугл',
  },
  {
    id: 'wx-tomtom',
    category: 'wx',
    categoryLabelKey: 'Карта и погода',
    titleKey: 'Маршрутизация TomTom',
    keywords: 'tomtom routing api key пробки трафик ключ маршрутизация навигация',
  },
  {
    id: 'wx-city',
    category: 'wx',
    categoryLabelKey: 'Карта и погода',
    titleKey: 'Город для прогноза',
    keywords: 'weather city gps forecast celsius fahrenheit погода город температура прогноз цельсий фаренгейт',
  },

  // Музыка (media)
  {
    id: 'media-quick-app',
    category: 'media',
    categoryLabelKey: 'Звук и музыка',
    titleKey: 'Звук и музыка',
    keywords: 'music player spotify yandex vk eq equalizer volume speed fm radio звука эквалайзер плеер обложки радио',
  },
  {
    id: 'media-source-volumes',
    category: 'media',
    categoryLabelKey: 'Звук и музыка',
    titleKey: 'Раздельная громкость источников',
    keywords: 'volume mixer channels media navigation call system громкость каналы медиа навигация звонки системные микшер',
  },
  {
    id: 'media-ducking',
    category: 'media',
    categoryLabelKey: 'Звук и музыка',
    titleKey: 'Приглушение музыки (ducking)',
    keywords: 'ducking mute lower navigation reverse gear приглушение музыка подсказки задний ход',
  },
  {
    id: 'media-parking-alert',
    category: 'media',
    categoryLabelKey: 'Звук и музыка',
    titleKey: 'Оповещение парковки',
    keywords: 'parking timer alert sound bell chime парковка таймер сигнал мелодия колокольчик',
  },

  // Жесты (gestures)
  {
    id: 'gestures-main',
    category: 'gestures',
    categoryLabelKey: 'Жесты и кнопки',
    titleKey: 'Жесты свайпа по экрану',
    keywords: 'gestures swipe brightness volume zones sensitivity invert жесты свайп яркость громкость зоны чувствительность инвертировать',
  },
  {
    id: 'gestures-zones',
    category: 'gestures',
    categoryLabelKey: 'Жесты и кнопки',
    titleKey: 'Карта зон и проверка жеста',
    keywords: 'left right zone левая правая зона жесты тест',
  },
  {
    id: 'gestures-sensitivity',
    category: 'gestures',
    categoryLabelKey: 'Жесты и кнопки',
    titleKey: 'Чувствительность свайпа',
    keywords: 'sensitivity low medium high скорость точность чувствительность свайпа',
  },

  // Сценарии (automation)
  {
    id: 'automation-rules',
    category: 'automation',
    categoryLabelKey: 'Сценарии',
    titleKey: 'Сценарии автоматизации',
    keywords: 'automation rules scenarios trigger action if then dudu bluetooth headlights speed brightness сценарии правила автоматизация если то фары скорость яркость музыка фокус',
  },

  // Обслуживание (maint)
  {
    id: 'maint-reminders',
    category: 'maint',
    categoryLabelKey: 'Обслуживание',
    titleKey: 'Напоминания по пробегу',
    keywords: 'maintenance odometer oil service reminders пробег одометр масло замена то сервис интервал',
  },
  {
    id: 'maint-autosync',
    category: 'maint',
    categoryLabelKey: 'Обслуживание',
    titleKey: 'Автопробег и напоминания по ТО',
    keywords: 'auto sync odometer trip mileage автосинхронизация пробег автопробег',
  },
  {
    id: 'maint-units',
    category: 'system',
    categoryLabelKey: 'Общие',
    titleKey: 'Единицы измерения',
    keywords: 'units kmh mph km mi bar psi скорость единицы давления единицы км мили',
  },
  {
    id: 'maint-tires',
    category: 'maint',
    categoryLabelKey: 'Обслуживание',
    titleKey: 'Сезонная резина',
    keywords: 'tires winter summer шины резина зима лето шиномонтаж',
  },

  // Безопасность (safe)
  {
    id: 'safe-driving',
    category: 'safe',
    categoryLabelKey: 'Безопасность',
    titleKey: 'Безопасность',
    keywords: 'driving mode speed limit overspeed obd alerts fatigue eco cameras osm вождение лимит скорости превышение усталость камеры эко',
  },
  {
    id: 'safe-obd-thresholds',
    category: 'safe',
    categoryLabelKey: 'Безопасность',
    titleKey: 'Пороги предупреждений OBD-II',
    keywords: 'obd thresholds coolant voltage rpm oil fuel stft ltft пороги перегрев обороты напряжение температура',
  },

  // Аптечка и ЧС (kit)
  {
    id: 'kit-firstaid',
    category: 'kit',
    categoryLabelKey: 'Аптечка и ЧС',
    titleKey: 'Аптечка и ЧС',
    keywords: 'first aid kit tourniquet extinguisher emergency аптечка жгут огнетушитель знак помощь чс',
  },

  // Основное (system)
  {
    id: 'sys-general',
    category: 'system',
    categoryLabelKey: 'Общие',
    titleKey: 'Общие',
    keywords: 'country currency language region launcher home страна валюта язык регион лаунчер по умолчанию',
  },
  {
    id: 'sys-touch-sounds',
    category: 'system',
    categoryLabelKey: 'Общие',
    titleKey: 'Звук нажатия кнопок',
    keywords: 'sound click button touch tap feedback ios soft wood glass mechanical звук нажатие кнопки клик отклик вариант стиль мягкий механика стекло дерево',
  },
  {
    id: 'sys-demo-trip',
    category: 'system',
    categoryLabelKey: 'Общие',
    titleKey: 'Демо-поездка (без OBD-адаптера)',
    keywords: 'demo trip gps obd simulation emulator демо поездка симуляция без адаптера эмулятор',
  },

  // Связь и авто (connections)
  {
    id: 'sys-connections',
    category: 'connections',
    categoryLabelKey: 'Подключения',
    titleKey: 'Подключения',
    keywords: 'wifi bluetooth bt obd can tpms elm327 ble serial mcu sleep вайфай блютуз обд эбу связи подключения сон',
  },
  {
    id: 'sys-headunit-shortcuts',
    category: 'connections',
    categoryLabelKey: 'Подключения',
    titleKey: 'Ярлыки CarPlay / Android Auto / DVR / 360°',
    keywords: 'carplay android auto dvr 360 avm camera zlink carlink ярлык регистратор камера круговой обзор',
  },

  // Копия и сброс (backup)
  {
    id: 'sys-backup',
    category: 'backup',
    categoryLabelKey: 'Копия и сброс',
    titleKey: 'Копия и сброс',
    keywords: 'backup export import restore logs diagnostics reset database бэкап резерв копия экспорт импорт восстановление логи сброс база',
  },

  // Система и обновления (apk)
  {
    id: 'apk-system',
    category: 'apk',
    categoryLabelKey: 'Система и обновления',
    titleKey: 'Система и обновления',
    keywords: 'permissions diagnostics logs anr разрешения диагностика сбои',
  },

  // О программе (about)
  {
    id: 'about-moondrive',
    category: 'about',
    categoryLabelKey: 'О программе',
    titleKey: 'О программе',
    keywords: 'about version moondrive github crash log android о программе версия журнал сбоев гитхаб',
  },
];

// Bidirectional QWERTY <-> ЙЦУКЕН map for typo-proof search when keyboard layout is wrong
const EN_LAYOUT = "qwertyuiop[]asdfghjkl;'zxcvbnm,.";
const RU_LAYOUT = 'йцукенгшщзхъфывапролджэячсмитьбю';

function swapKeyboardLayout(input: string): string {
  let out = '';
  let changed = false;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    const enIdx = EN_LAYOUT.indexOf(ch);
    if (enIdx !== -1) {
      out += RU_LAYOUT[enIdx];
      changed = true;
      continue;
    }
    const ruIdx = RU_LAYOUT.indexOf(ch);
    if (ruIdx !== -1) {
      out += EN_LAYOUT[ruIdx];
      changed = true;
      continue;
    }
    out += ch;
  }
  return changed ? out : input;
}

interface NormalizedEntry {
  item: SettingsSearchItem;
  titleLower: string;
  categoryLower: string;
  haystack: string;
  titleWords: string[];
}

let cachedLangKey = '';
let cachedNormalizedEntries: NormalizedEntry[] = [];

function getNormalizedEntries(): NormalizedEntry[] {
  const lang = getLang();
  if (cachedLangKey === lang && cachedNormalizedEntries.length === SETTINGS_SEARCH_INDEX.length) {
    return cachedNormalizedEntries;
  }
  cachedLangKey = lang;
  cachedNormalizedEntries = SETTINGS_SEARCH_INDEX.map((item) => {
    const localizedTitle = t(item.titleKey).toLowerCase();
    const localizedCategory = t(item.categoryLabelKey).toLowerCase();
    const titleCombined = `${localizedTitle} ${item.titleKey.toLowerCase()}`;
    const haystack = [
      titleCombined,
      localizedCategory,
      item.categoryLabelKey.toLowerCase(),
      item.keywords.toLowerCase(),
    ].join(' ');
    return {
      item,
      titleLower: localizedTitle,
      categoryLower: localizedCategory,
      haystack,
      titleWords: titleCombined.split(/[\s/()·,.-]+/).filter(Boolean),
    };
  });
  return cachedNormalizedEntries;
}

function scoreTerms(entries: NormalizedEntry[], terms: string[]): SettingsSearchItem[] {
  const scored: { item: SettingsSearchItem; score: number }[] = [];

  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    let matched = true;
    let score = 0;

    for (let j = 0; j < terms.length; j += 1) {
      const term = terms[j];
      if (!entry.haystack.includes(term)) {
        matched = false;
        break;
      }
      if (entry.titleLower === term) {
        score += 100;
      } else if (entry.titleLower.startsWith(term)) {
        score += 60;
      } else if (entry.titleWords.some((w) => w.startsWith(term))) {
        score += 40;
      } else if (entry.titleLower.includes(term)) {
        score += 25;
      } else if (entry.categoryLower.includes(term)) {
        score += 12;
      } else {
        score += 5;
      }
    }

    if (matched) {
      scored.push({ item: entry.item, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.map((entry) => entry.item);
}

export function filterSettingsSearch(query: string): SettingsSearchItem[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return [];
  const terms = normalized.split(/\s+/).filter(Boolean);
  if (terms.length === 0) return [];

  const entries = getNormalizedEntries();
  const direct = scoreTerms(entries, terms);
  if (direct.length > 0) return direct;

  // Fallback for mistyped EN/RU keyboard layout (e.g. "zhrjcnm" -> "яркость")
  const swapped = swapKeyboardLayout(normalized);
  if (swapped !== normalized) {
    const swappedTerms = swapped.split(/\s+/).filter(Boolean);
    return scoreTerms(entries, swappedTerms);
  }
  return [];
}
