import type {
  CurrencyCode,
  FontFamilyKey,
  FontScaleIdx,
  LanguageCode,
  ObdThresholdKey,
  QuickMapAppTarget,
  QuickMusicAppTarget,
  StatusBarIconId,
  TireCountryCode,
} from '../types/launcher';

export const FONT_SCALE_PRESETS: {
  idx: FontScaleIdx;
  scale: number;
  short: string;
  pct: string;
  label: string;
}[] = [
  { idx: 0, scale: 0.85, short: 'S', pct: '85%', label: 'Мелкий' },
  { idx: 1, scale: 1, short: 'M', pct: '100%', label: 'Обычный' },
  { idx: 2, scale: 1.15, short: 'L', pct: '115%', label: 'Крупный' },
  { idx: 3, scale: 1.28, short: 'XL', pct: '128%', label: 'Максимум' },
];

export const FONT_FAMILY_OPTIONS: { value: FontFamilyKey; label: string; cssFont: string }[] = [
  { value: 'oswald', label: 'Oswald', cssFont: '"Oswald", "Plus Jakarta Sans", system-ui, sans-serif' },
  { value: 'dm-sans', label: 'DM Sans', cssFont: '"DM Sans", system-ui, -apple-system, sans-serif' },
  { value: 'noto-sans', label: 'Noto Sans', cssFont: '"Noto Sans", system-ui, -apple-system, sans-serif' },
];

export const STATUS_ICON_CATALOG: {
  id: StatusBarIconId;
  label: string;
  group: 'system' | 'obd';
}[] = [
  { id: 'weather', label: 'Погода', group: 'system' },
  { id: 'maint', label: 'Статус обслуживания', group: 'system' },
  { id: 'data', label: 'Передача данных', group: 'system' },
  { id: 'gsm', label: 'Сеть GSM', group: 'system' },
  { id: 'wifi', label: 'WiFi', group: 'system' },
  { id: 'bt', label: 'Bluetooth', group: 'system' },
  { id: 'gps', label: 'GPS', group: 'system' },
  { id: 'hotspot', label: 'Точка доступа', group: 'system' },
  { id: 'alerts', label: 'Уведомления', group: 'system' },
  { id: 'wakelock', label: 'Экран активен', group: 'system' },
  { id: 'theme', label: 'Смена темы', group: 'system' },
  { id: 'fuel', label: 'Уровень топлива', group: 'obd' },
  { id: 'coolant', label: 'Температура ОЖ', group: 'obd' },
  { id: 'voltage', label: 'Напряжение АКБ', group: 'obd' },
  { id: 'rpm', label: 'Обороты двигателя', group: 'obd' },
  { id: 'speed', label: 'Скорость (ЭБУ)', group: 'obd' },
  { id: 'oilTemp', label: 'Температура масла', group: 'obd' },
  { id: 'oilPress', label: 'Давление масла', group: 'obd' },
  { id: 'cons', label: 'Мгновенный расход', group: 'obd' },
  { id: 'load', label: 'Нагрузка двигателя', group: 'obd' },
  { id: 'iat', label: 'Температура впуска', group: 'obd' },
  { id: 'outTemp', label: 'За бортом (ЭБУ)', group: 'obd' },
];

export const QUICK_MAP_OPTIONS: { id: QuickMapAppTarget; label: string }[] = [
  { id: 'google', label: 'Google Карты' },
  { id: 'waze', label: 'Waze' },
  { id: 'yandex', label: 'Яндекс Карты' },
  { id: '2gis', label: '2ГИС' },
];

export const QUICK_MUSIC_OPTIONS: { id: QuickMusicAppTarget; label: string; packageName?: string }[] = [
  { id: 'builtin', label: 'Встроенный плеер' },
  { id: 'yandex', label: 'Яндекс Музыка', packageName: 'ru.yandex.music' },
  { id: 'spotify', label: 'Spotify', packageName: 'com.spotify.music' },
  { id: 'youtube_music', label: 'YouTube Music', packageName: 'com.google.android.apps.youtube.music' },
  { id: 'vk_music', label: 'VK Музыка', packageName: 'com.vkontakte.android' },
  { id: 'apple_music', label: 'Apple Music', packageName: 'com.apple.android.music' },
  { id: 'custom', label: 'Своё приложение' },
];

export const CURRENCY_OPTIONS: { code: CurrencyCode; symbol: string; name: string }[] = [
  { code: 'RUB', symbol: '₽', name: 'Рубль' },
  { code: 'KZT', symbol: '₸', name: 'Тенге' },
  { code: 'BYN', symbol: 'Br', name: 'Бел. рубль' },
  { code: 'UAH', symbol: '₴', name: 'Гривна' },
  { code: 'UZS', symbol: 'сум', name: 'Сум' },
  { code: 'KGS', symbol: 'с', name: 'Сом' },
  { code: 'USD', symbol: '$', name: 'Доллар' },
  { code: 'EUR', symbol: '€', name: 'Евро' },
];

export const TIRE_COUNTRY_RULES: {
  code: TireCountryCode;
  name: string;
  defaultCurrency: CurrencyCode;
  lawNote: string;
  winterStartMonth: number;
  winterStartDay: number;
  summerStartMonth: number;
  summerStartDay: number;
}[] = [
  {
    code: 'ru',
    name: 'Россия',
    defaultCurrency: 'RUB',
    lawNote: 'ТР ТС 018/2011: зимние шины обязательны 1 дек – 1 мар',
    winterStartMonth: 12,
    winterStartDay: 1,
    summerStartMonth: 3,
    summerStartDay: 1,
  },
  {
    code: 'kz',
    name: 'Казахстан',
    defaultCurrency: 'KZT',
    lawNote: 'ТР ТС 018/2011: зимние шины обязательны 1 дек – 1 мар',
    winterStartMonth: 12,
    winterStartDay: 1,
    summerStartMonth: 3,
    summerStartDay: 1,
  },
  {
    code: 'by',
    name: 'Беларусь',
    defaultCurrency: 'BYN',
    lawNote: 'ПДД РБ: зимние шины обязательны 1 дек – 1 мар',
    winterStartMonth: 12,
    winterStartDay: 1,
    summerStartMonth: 3,
    summerStartDay: 1,
  },
  {
    code: 'ua',
    name: 'Украина',
    defaultCurrency: 'UAH',
    lawNote: 'Рекомендуемый зимний период: 1 ноя – 1 апр',
    winterStartMonth: 11,
    winterStartDay: 1,
    summerStartMonth: 4,
    summerStartDay: 1,
  },
  {
    code: 'eu',
    name: 'ЕС / Германия («O bis O»)',
    defaultCurrency: 'EUR',
    lawNote: 'От октября до Пасхи (рекомендуемо): 1 окт – 1 апр',
    winterStartMonth: 10,
    winterStartDay: 1,
    summerStartMonth: 4,
    summerStartDay: 1,
  },
  {
    code: 'fi',
    name: 'Скандинавия (FI / SE)',
    defaultCurrency: 'EUR',
    lawNote: 'Обязательный зимний период: 1 ноя – 1 апр',
    winterStartMonth: 11,
    winterStartDay: 1,
    summerStartMonth: 4,
    summerStartDay: 1,
  },
  {
    code: 'ca',
    name: 'Канада (Квебек)',
    defaultCurrency: 'USD',
    lawNote: 'Обязательные зимние шины: 1 дек – 15 мар',
    winterStartMonth: 12,
    winterStartDay: 1,
    summerStartMonth: 3,
    summerStartDay: 15,
  },
];

export const MONTHS_SHORT_RU = [
  'янв',
  'фев',
  'мар',
  'апр',
  'май',
  'июн',
  'июл',
  'авг',
  'сен',
  'окт',
  'ноя',
  'дек',
];

export const MAINT_PRESETS: { title: string; intervalKm: number; intervalDays: number }[] = [
  { title: 'Замена масла ДВС', intervalKm: 8000, intervalDays: 365 },
  { title: 'Плановое ТО', intervalKm: 15000, intervalDays: 365 },
  { title: 'Масляный фильтр', intervalKm: 8000, intervalDays: 365 },
  { title: 'Воздушный фильтр', intervalKm: 15000, intervalDays: 365 },
  { title: 'Салонный фильтр', intervalKm: 15000, intervalDays: 365 },
  { title: 'Топливный фильтр', intervalKm: 30000, intervalDays: 730 },
  { title: 'Масло в АКПП / КПП', intervalKm: 60000, intervalDays: 1460 },
  { title: 'Свечи зажигания', intervalKm: 30000, intervalDays: 730 },
  { title: 'Тормозные колодки', intervalKm: 35000, intervalDays: 730 },
  { title: 'Тормозные диски', intervalKm: 70000, intervalDays: 1460 },
  { title: 'Тормозная жидкость', intervalKm: 40000, intervalDays: 730 },
  { title: 'Антифриз / ОЖ', intervalKm: 60000, intervalDays: 1095 },
  { title: 'Ремень ГРМ', intervalKm: 60000, intervalDays: 1460 },
  { title: 'Сход-развал', intervalKm: 20000, intervalDays: 365 },
  { title: 'Аккумулятор (АКБ)', intervalKm: 0, intervalDays: 1095 },
  { title: 'Заправка кондиционера', intervalKm: 0, intervalDays: 730 },
  { title: 'Техосмотр', intervalKm: 0, intervalDays: 365 },
  { title: 'Страховка', intervalKm: 0, intervalDays: 365 },
];

export const OBD_THRESHOLD_META: {
  key: ObdThresholdKey;
  label: string;
  unit: string;
  step: number;
  min: number;
  max: number;
  hint: string;
}[] = [
  { key: 'coolant', label: 'Охлаждающая жидкость', unit: '°C', step: 1, min: 70, max: 135, hint: 'Сигнал при нагреве охлаждающей жидкости выше порога' },
  { key: 'voltage', label: 'Аккумулятор', unit: 'V', step: 0.1, min: 9, max: 18, hint: 'Сигнал при повышенном или пониженном напряжении бортсети' },
  { key: 'rpm', label: 'RPM', unit: 'rpm', step: 100, min: 2000, max: 9000, hint: 'Сигнал при превышении заданных оборотов двигателя' },
  { key: 'load', label: 'Нагрузка двигателя', unit: '%', step: 1, min: 50, max: 105, hint: 'Расчётная нагрузка на двигатель по данным ЭБУ' },
  { key: 'iat', label: 'Впускной воздух', unit: '°C', step: 1, min: 20, max: 110, hint: 'Сигнал при высокой температуре воздуха на впуске' },
  { key: 'fuel', label: 'Топливо', unit: '%', step: 1, min: 2, max: 40, hint: 'Сигнал при снижении остатка топлива в баке ниже порога' },
  { key: 'stft', label: 'Краткосрочная коррекция топлива', unit: '%', step: 1, min: 5, max: 40, hint: 'Отклонение STFT в плюс или минус сверх допустимого диапазона' },
  { key: 'ltft', label: 'Долгосрочная коррекция топлива', unit: '%', step: 1, min: 5, max: 40, hint: 'Отклонение LTFT в плюс или минус сверх допустимого диапазона' },
  { key: 'oil', label: 'Моторное масло', unit: '°C', step: 1, min: 80, max: 165, hint: 'Сигнал при перегреве моторного масла (PID 5C)' },
];

export const LANGUAGE_OPTIONS: { code: LanguageCode; label: string; sub: string }[] = [
  { code: 'auto', label: 'Автоматически', sub: 'Автоматически: язык системы' },
  { code: 'ru', label: 'Русский', sub: 'Русский интерфейс' },
  { code: 'en', label: 'English', sub: 'English interface' },
  { code: 'kk', label: 'Қазақша', sub: 'Қазақша интерфейс' },
  { code: 'uk', label: 'Українська', sub: 'Український інтерфейс' },
];

export const DEFAULT_CUSTOM_PID_PRESETS: Array<{
  name: string;
  header: string;
  cmd: string;
  formula: string;
  unit: string;
  decimals: number;
  max: number;
}> = [
  { name: 'Температура АКПП (ATF)', header: '7E1', cmd: '221E1C', formula: 'A-40', unit: '°C', decimals: 0, max: 140 },
  { name: 'Давление масла (ЭБУ)', header: '7E0', cmd: '221470', formula: '(A*256+B)*0.01', unit: 'бар', decimals: 2, max: 7 },
  { name: 'Давление в шине ПЛ (TPMS)', header: '750', cmd: '2110', formula: 'A*1.373/100', unit: 'бар', decimals: 1, max: 3.5 },
  { name: 'Уровень заряда гибрида / SoC', header: '7E4', cmd: '220105', formula: 'A*100/255', unit: '%', decimals: 1, max: 100 },
  { name: 'Давление топлива (Rail)', header: '', cmd: '0123', formula: '(A*256+B)*10', unit: 'кПа', decimals: 0, max: 200000 },
];
