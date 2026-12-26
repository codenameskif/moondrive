import type { SettingsCategory } from '../components/views/SettingsView';
import { t } from './i18n';

export interface SettingsSearchItem {
  id: string;
  category: SettingsCategory;
  categoryLabelKey: string;
  titleKey: string;
  keywords: string;
}

export const SETTINGS_SEARCH_INDEX: SettingsSearchItem[] = [
  // Экран (view)
  {
    id: 'view-brightness',
    category: 'view',
    categoryLabelKey: 'Экран',
    titleKey: 'Яркость экрана',
    keywords: 'brightness screen dim slider подсветка',
  },
  {
    id: 'view-autobrightness',
    category: 'view',
    categoryLabelKey: 'Экран',
    titleKey: 'Автояркость по времени суток',
    keywords: 'auto brightness night evening day время суток',
  },
  {
    id: 'view-layout',
    category: 'view',
    categoryLabelKey: 'Экран',
    titleKey: 'Макет главного экрана',
    keywords: 'home layout widgets preset колонки виджеты макет',
  },
  {
    id: 'view-widget-style',
    category: 'view',
    categoryLabelKey: 'Экран',
    titleKey: 'Стилизация виджетов на главном экране',
    keywords: 'widgets format style compact expanded cards виджеты формат стиль компактный расширенный карточки',
  },
  {
    id: 'view-bg',
    category: 'view',
    categoryLabelKey: 'Экран',
    titleKey: 'Фон главного экрана',
    keywords: 'wallpaper background theme обои аэродинамика матовый',
  },
  {
    id: 'view-dock-pos',
    category: 'view',
    categoryLabelKey: 'Экран',
    titleKey: 'Расположение панели',
    keywords: 'dock position bottom left right слева справа снизу',
  },
  {
    id: 'view-dock-max',
    category: 'view',
    categoryLabelKey: 'Экран',
    titleKey: 'Количество значков в панели',
    keywords: 'dock icons count pinned иконки количество',
  },
  {
    id: 'view-driver-name',
    category: 'view',
    categoryLabelKey: 'Экран',
    titleKey: 'Имя водителя в приветствии',
    keywords: 'driver name greeting профиль имя',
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
    keywords: 'dark light theme night темная светлая',
  },
  {
    id: 'view-accent',
    category: 'view',
    categoryLabelKey: 'Экран',
    titleKey: 'Акцентный цвет',
    keywords: 'accent color theme палитра цвет',
  },
  {
    id: 'view-font',
    category: 'view',
    categoryLabelKey: 'Экран',
    titleKey: 'Размер шрифта',
    keywords: 'font size scale text шрифт масштаб',
  },
  {
    id: 'view-wakelock',
    category: 'view',
    categoryLabelKey: 'Экран',
    titleKey: 'Не выключать экран в поездке (Wake Lock)',
    keywords: 'wake lock screen sleep always on блокировка сна',
  },
  {
    id: 'view-effects',
    category: 'view',
    categoryLabelKey: 'Экран',
    titleKey: 'Эффекты',
    keywords: 'animations blur fps performance эффекты производительность',
  },

  // Строка состояния (bar)
  {
    id: 'bar-general',
    category: 'bar',
    categoryLabelKey: 'Строка состояния',
    titleKey: 'Строка состояния',
    keywords: 'status bar clock seconds time 24 12 date calendar часы дата секунды',
  },
  {
    id: 'bar-icons',
    category: 'bar',
    categoryLabelKey: 'Строка состояния',
    titleKey: 'Текущий порядок в строке',
    keywords: 'status icons wifi bt gps obd order значки порядок скрыть',
  },

  // Карта и погода (wx)
  {
    id: 'wx-navi',
    category: 'wx',
    categoryLabelKey: 'Карта и погода',
    titleKey: 'Внешний навигатор для кнопки «Карты»',
    keywords: 'navigator maps google waze yandex 2gis навигация карты',
  },
  {
    id: 'wx-city',
    category: 'wx',
    categoryLabelKey: 'Карта и погода',
    titleKey: 'Погода',
    keywords: 'weather city gps forecast celsius fahrenheit погода город температура',
  },

  // Музыка (media)
  {
    id: 'media-quick-app',
    category: 'media',
    categoryLabelKey: 'Музыка',
    titleKey: 'Музыка',
    keywords: 'music player spotify yandex vk eq volume speed звука эквалайзер плеер обложки',
  },
  {
    id: 'media-source-volumes',
    category: 'media',
    categoryLabelKey: 'Музыка',
    titleKey: 'Раздельная громкость источников',
    keywords: 'volume mixer channels media navigation call system громкость каналы медиа навигация звонки системные',
  },
  {
    id: 'media-ducking',
    category: 'media',
    categoryLabelKey: 'Музыка',
    titleKey: 'Приглушение музыки (ducking)',
    keywords: 'ducking mute lower navigation reverse gear приглушение музыка подсказки задний ход',
  },

  // Жесты (gestures)
  {
    id: 'gestures-main',
    category: 'gestures',
    categoryLabelKey: 'Жесты',
    titleKey: 'Жесты свайпа по экрану',
    keywords: 'gestures swipe brightness volume zones sensitivity invert жесты свайп яркость громкость зоны чувствительность инверсия',
  },
  {
    id: 'gestures-zones',
    category: 'gestures',
    categoryLabelKey: 'Жесты',
    titleKey: 'Карта зон и проверка жеста',
    keywords: 'left right zone левая правая зона жесты',
  },
  {
    id: 'gestures-sensitivity',
    category: 'gestures',
    categoryLabelKey: 'Жесты',
    titleKey: 'Чувствительность свайпа',
    keywords: 'sensitivity low medium high скорость точность чувствительность свайпа',
  },

  // Сценарии (automation)
  {
    id: 'automation-rules',
    category: 'automation',
    categoryLabelKey: 'Сценарии',
    titleKey: 'Сценарии автоматизации',
    keywords: 'automation rules scenarios trigger action if then dudu bluetooth headlights speed brightness сценарии правила автоматизация если то фары скорость яркость музыка',
  },

  // Обслуживание (maint)
  {
    id: 'maint-reminders',
    category: 'maint',
    categoryLabelKey: 'Обслуживание',
    titleKey: 'Напоминания по пробегу',
    keywords: 'maintenance odometer oil service reminders пробег одометр масло замена ТО',
  },
  {
    id: 'maint-autosync',
    category: 'maint',
    categoryLabelKey: 'Обслуживание',
    titleKey: 'Автопробег и напоминания по ТО',
    keywords: 'auto sync odometer trip mileage автосинхронизация пробег',
  },
  {
    id: 'maint-units',
    category: 'maint',
    categoryLabelKey: 'Обслуживание',
    titleKey: 'Единицы измерения',
    keywords: 'units kmh mph km mi bar psi топливо бак цена валюта единицы',
  },
  {
    id: 'maint-tires',
    category: 'maint',
    categoryLabelKey: 'Обслуживание',
    titleKey: 'Сезонная резина',
    keywords: 'tires tpms winter summer шины резина давление зима лето',
  },

  // Безопасность (safe)
  {
    id: 'safe-driving',
    category: 'safe',
    categoryLabelKey: 'Безопасность',
    titleKey: 'Безопасность',
    keywords: 'driving mode speed limit overspeed obd alerts fatigue eco вождение лимит скорости превышение',
  },

  // Аптечка и ЧС (kit)
  {
    id: 'kit-firstaid',
    category: 'kit',
    categoryLabelKey: 'Аптечка и ЧС',
    titleKey: 'Аптечка и ЧС',
    keywords: 'first aid kit tourniquet extinguisher emergency аптечка жгут огнетушитель знак',
  },

  // Основное (system)
  {
    id: 'sys-general',
    category: 'system',
    categoryLabelKey: 'Основное',
    titleKey: 'Основное',
    keywords: 'country currency language region launcher home страна валюта язык регион лаунчер',
  },
  {
    id: 'sys-touch-sounds',
    category: 'system',
    categoryLabelKey: 'Основное',
    titleKey: 'Звук нажатия кнопок',
    keywords: 'sound click button touch tap feedback ios soft wood glass mechanical звук нажатие кнопки клик отклик вариант стиль мягкий механика стекло дерево',
  },
  {
    id: 'sys-demo-trip',
    category: 'system',
    categoryLabelKey: 'Основное',
    titleKey: 'Демо-поездка (без OBD-адаптера)',
    keywords: 'demo trip gps obd simulation emulator демо поездка симуляция без адаптера',
  },

  // Связь и авто (connections)
  {
    id: 'sys-connections',
    category: 'connections',
    categoryLabelKey: 'Связь и авто',
    titleKey: 'Связь и авто',
    keywords: 'wifi bluetooth obd can tpms elm327 ble serial mcu sleep связи подключения',
  },
  {
    id: 'sys-headunit-shortcuts',
    category: 'connections',
    categoryLabelKey: 'Связь и авто',
    titleKey: 'Ярлыки CarPlay / Android Auto / DVR / 360°',
    keywords: 'carplay android auto dvr 360 avm camera zlink carlink ярлык регистратор камера круговой обзор',
  },

  // Копия и сброс (backup)
  {
    id: 'sys-backup',
    category: 'backup',
    categoryLabelKey: 'Копия и сброс',
    titleKey: 'Копия и сброс',
    keywords: 'backup export import restore logs diagnostics reset бэкап резерв копия экспорт импорт восстановление логи сброс',
  },

  // Система и обновления (apk)
  {
    id: 'apk-system',
    category: 'apk',
    categoryLabelKey: 'Система и обновления',
    titleKey: 'Система и обновления',
    keywords: 'language update ota apk permissions diagnostics logs язык обновление разрешения',
  },

  // О программе (about)
  {
    id: 'about-moondrive',
    category: 'about',
    categoryLabelKey: 'О программе',
    titleKey: 'О программе',
    keywords: 'about version moondrive github update crash log android о программе версия обновления журнал сбоев',
  },
];

export function filterSettingsSearch(query: string): SettingsSearchItem[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return [];
  const terms = normalized.split(/\s+/).filter(Boolean);
  return SETTINGS_SEARCH_INDEX.filter((item) => {
    const haystack = [
      item.titleKey,
      t(item.titleKey),
      item.categoryLabelKey,
      t(item.categoryLabelKey),
      item.keywords,
    ]
      .join(' ')
      .toLowerCase();
    return terms.every((term) => haystack.includes(term));
  });
}
