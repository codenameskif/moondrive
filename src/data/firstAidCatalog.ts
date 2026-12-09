import type { MandatoryGearItem } from '../types/launcher';

export interface FirstAidPresetItem {
  key: string;
  name: string;
  defaultQty: number;
  note: string;
}

export type KitStandardCountry = 'kz' | 'ru' | 'us';

/**
 * Стандартный перечень вложений автомобильной аптечки (РК).
 */
export const KZ_STANDARD_KIT_PRESETS: FirstAidPresetItem[] = [
  {
    key: 'peroxide-3',
    name: 'Перекись водорода 3%',
    defaultQty: 1,
    note: 'Первичная очистка раны от крови, грязи, инородных частиц. Пропитать салфетку, обработать края раны.',
  },
  {
    key: 'bandage-sterile-5x10',
    name: 'Бинт марлевый стерильный 5 м × 10 см',
    defaultQty: 1,
    note: 'Наложение стерильной повязки на открытую рану. Не касаться внутренней стороны.',
  },
  {
    key: 'bandage-nonsterile-5x10',
    name: 'Бинт марлевый нестерильный 5 м × 10 см',
    defaultQty: 1,
    note: 'Фиксация перевязочного материала и шин (поверх стерильной салфетки).',
  },
  {
    key: 'bandage-nonsterile-7x14',
    name: 'Бинт марлевый нестерильный 7 м × 14 см',
    defaultQty: 1,
    note: 'Фиксация крупных повязок, перевязка конечностей (бедро, голень).',
  },
  {
    key: 'gauze-wipes-sterile',
    name: 'Салфетки марлевые стерильные',
    defaultQty: 1,
    note: 'Впитывание крови и защита раны от инфекции. Использовать в несколько слоёв.',
  },
  {
    key: 'dressing-pack-ipp',
    name: 'Пакет перевязочный стерильный (ИПП)',
    defaultQty: 1,
    note: 'Экстренная остановка кровотечения, герметизация раны (проникающие ранения груди/живота).',
  },
  {
    key: 'cotton-sterile-50g',
    name: 'Вата медицинская стерильная 50 г',
    defaultQty: 1,
    note: 'Обработка кожи вокруг раны, нанесение антисептика.',
  },
  {
    key: 'tourniquet',
    name: 'Жгут кровоостанавливающий',
    defaultQty: 1,
    note: 'Временная остановка массивного артериального кровотечения (выше раны, с указанием времени наложения).',
  },
  {
    key: 'plaster-bactericidal',
    name: 'Бактерицидный лейкопластырь',
    defaultQty: 1,
    note: 'Закрытие небольших порезов, ссадин. Защита от загрязнения.',
  },
  {
    key: 'plaster-roll',
    name: 'Лейкопластырь медицинский (рулонный)',
    defaultQty: 1,
    note: 'Фиксация повязок и перевязочных материалов (не сдавливая ткани).',
  },
  {
    key: 'tubular-bandage-1',
    name: 'Бинт эластичный трубчатый №1',
    defaultQty: 1,
    note: 'Фиксация повязок на пальцах.',
  },
  {
    key: 'tubular-bandage-3',
    name: 'Бинт эластичный трубчатый №3',
    defaultQty: 1,
    note: 'Фиксация повязок на кисти.',
  },
  {
    key: 'tubular-bandage-6',
    name: 'Бинт эластичный трубчатый №6',
    defaultQty: 1,
    note: 'Фиксация повязок на нижних конечностях.',
  },
  {
    key: 'gloves-medical',
    name: 'Перчатки медицинские нестерильные',
    defaultQty: 1,
    note: 'Защита рук при оказании первой помощи. Обязательно надевать перед контактом с кровью.',
  },
  {
    key: 'scissors-blunt',
    name: 'Ножницы тупоконечные',
    defaultQty: 1,
    note: 'Разрезание одежды и перевязочных материалов без риска травмы кожи пострадавшего.',
  },
];

/**
 * Стандартный перечень автомобильной аптечки РФ (Приказ Минздрава № 260н).
 */
export const RU_STANDARD_KIT_PRESETS: FirstAidPresetItem[] = [
  {
    key: 'ru-mask',
    name: 'Маска медицинская нестерильная',
    defaultQty: 2,
    note: 'Защита органов дыхания при оказании первой помощи (минимум 2 шт. по стандарту РФ).',
  },
  {
    key: 'ru-gloves',
    name: 'Перчатки медицинские нестерильные',
    defaultQty: 2,
    note: 'Защита рук при контакте с кровью и ранами (минимум 2 пары).',
  },
  {
    key: 'ru-cpr-device',
    name: 'Устройство для ИВЛ «Рот-Устройство-Рот»',
    defaultQty: 2,
    note: 'Безопасное проведение искусственного дыхания при СЛР (минимум 2 шт.).',
  },
  {
    key: 'ru-tourniquet',
    name: 'Жгут кровоостанавливающий',
    defaultQty: 1,
    note: 'Временная остановка массивного артериального кровотечения с фиксацией времени наложения.',
  },
  {
    key: 'ru-bandage-5x10',
    name: 'Бинт марлевый 5 м × 10 см',
    defaultQty: 3,
    note: 'Наложение и фиксация повязок на средних ранах и конечностях.',
  },
  {
    key: 'ru-bandage-7x14',
    name: 'Бинт марлевый 7 м × 14 см',
    defaultQty: 3,
    note: 'Широкий бинт для фиксации крупных повязок и иммобилизации.',
  },
  {
    key: 'ru-gauze-sterile',
    name: 'Салфетки марлевые стерильные (16 × 14 см)',
    defaultQty: 2,
    note: 'Закрытие открытых ран, остановка капиллярного/венозного кровотечения.',
  },
  {
    key: 'ru-plaster-roll',
    name: 'Лейкопластырь фиксирующий рулонный (2 × 500 см)',
    defaultQty: 1,
    note: 'Фиксация повязок и марлевых салфеток на коже.',
  },
  {
    key: 'ru-space-blanket',
    name: 'Покрывало спасательное изотермическое (160 × 210 см)',
    defaultQty: 1,
    note: 'Защита пострадавшего от переохлаждения (серебром внутрь) или перегрева.',
  },
  {
    key: 'ru-scissors',
    name: 'Ножницы для разрезания повязок и одежды',
    defaultQty: 1,
    note: 'Безопасное разрезание плотной одежды и бинтов с тупым концом.',
  },
  {
    key: 'ru-notebook',
    name: 'Блокнот и маркер (карандаш)',
    defaultQty: 1,
    note: 'Запись точного времени наложения жгута и данных пострадавшего для скорой помощи.',
  },
];

/**
 * Стандартный перечень автомобильной аптечки США (ANSI/ISEA Z308.1 & Red Cross).
 */
export const US_STANDARD_KIT_PRESETS: FirstAidPresetItem[] = [
  {
    key: 'us-adhesive-bandages',
    name: 'Лейкопластыри бактерицидные (набор разных размеров)',
    defaultQty: 1,
    note: 'Adhesive Bandages Assorted — для мелких порезов, ссадин и мозолей.',
  },
  {
    key: 'us-gauze-pads',
    name: 'Салфетки марлевые стерильные 10 × 10 см',
    defaultQty: 4,
    note: 'Sterile Gauze Pads (4×4 in) — прямое давление и стерильное закрытие раны.',
  },
  {
    key: 'us-roller-bandage',
    name: 'Бинт фиксирующий эластичный / марлевый',
    defaultQty: 2,
    note: 'Roller Conforming Bandage — удержание салфеток и фиксация повязок.',
  },
  {
    key: 'us-trauma-pad',
    name: 'Травматологическая давящая повязка (Trauma Pad)',
    defaultQty: 2,
    note: 'Combine / Abdominal Pad — остановка сильного кровотечения на крупных ранах.',
  },
  {
    key: 'us-triangular-bandage',
    name: 'Косынка перевязочная треугольная',
    defaultQty: 1,
    note: 'Triangular Sling Bandage — поддержка травмированной руки или фиксация шины.',
  },
  {
    key: 'us-tourniquet',
    name: 'Турникет / кровоостанавливающий жгут',
    defaultQty: 1,
    note: 'CAT / Emergency Tourniquet — экстренная остановка артериального кровотечения.',
  },
  {
    key: 'us-antiseptic-wipes',
    name: 'Антисептические спиртовые / БЗК салфетки',
    defaultQty: 10,
    note: 'Antiseptic Towelettes (BZK) — обработка кожи вокруг раны и очистка рук.',
  },
  {
    key: 'us-antibiotic-burn',
    name: 'Гель от ожогов / мазь с антибиотиком (пакетики)',
    defaultQty: 1,
    note: 'Burn Gel & Antibiotic Ointment — первая помощь при мелких ожогах и ссадинах.',
  },
  {
    key: 'us-gloves',
    name: 'Перчатки нитриловые медицинские (пары)',
    defaultQty: 2,
    note: 'Nitrile Exam Gloves (без латекса) — защита при оказании помощи.',
  },
  {
    key: 'us-cpr-mask',
    name: 'Маска-клапан для СЛР (CPR Barrier)',
    defaultQty: 1,
    note: 'CPR Breathing Barrier — односторонний клапан для искусственного дыхания.',
  },
  {
    key: 'us-space-blanket',
    name: 'Одеяло спасательное изотермическое',
    defaultQty: 1,
    note: 'Emergency Space Blanket — защита от шока и переохлаждения.',
  },
  {
    key: 'us-shears',
    name: 'Тактические / атравматические ножницы',
    defaultQty: 1,
    note: 'Trauma Shears — разрезание ремня безопасности, плотной ткани и повязок.',
  },
  {
    key: 'us-cold-pack',
    name: 'Мгновенный охлаждающий пакет',
    defaultQty: 1,
    note: 'Instant Cold Compress — уменьшение отёка при ушибах, вывихах и перегреве.',
  },
  {
    key: 'us-medical-tape',
    name: 'Медицинский пластырь рулонный',
    defaultQty: 1,
    note: 'Adhesive Medical Tape — надёжная фиксация повязок и шин.',
  },
];

export const KIT_STANDARD_CATALOG: Record<
  KitStandardCountry,
  {
    id: KitStandardCountry;
    label: string;
    shortLabel: string;
    title: string;
    subtitle: string;
    items: FirstAidPresetItem[];
  }
> = {
  kz: {
    id: 'kz',
    label: 'Казахстан',
    shortLabel: 'РК',
    title: 'Стандарт Казахстана (РК)',
    subtitle: 'Перечень Минздрава РК — 15 обязательных позиций для автоаптечки',
    items: KZ_STANDARD_KIT_PRESETS,
  },
  ru: {
    id: 'ru',
    label: 'Россия',
    shortLabel: 'РФ',
    title: 'Стандарт России (РФ)',
    subtitle: 'Приказ Минздрава РФ № 260н — перевязочные, ИВЛ-маски, термоодеяло и жгут',
    items: RU_STANDARD_KIT_PRESETS,
  },
  us: {
    id: 'us',
    label: 'США',
    shortLabel: 'США',
    title: 'Стандарт США (ANSI / Red Cross)',
    subtitle: 'Стандарт ANSI Z308.1 и рекомендации Red Cross для автопутешествий',
    items: US_STANDARD_KIT_PRESETS,
  },
};

export const DEFAULT_MANDATORY_GEAR_ITEMS: MandatoryGearItem[] = [
  {
    id: 'gear-extinguisher',
    name: 'Огнетушитель (ОП-2 / порошковый)',
    category: 'extinguisher',
    present: false,
    tracksExpiry: true,
    exp: '',
    note: 'Стрелка манометра должна быть в зелёной зоне; проверяйте срок перезарядки.',
  },
  {
    id: 'gear-triangle',
    name: 'Знак аварийной остановки',
    category: 'triangle',
    present: false,
    tracksExpiry: false,
    exp: '',
    note: 'Выставляется не ближе 15 м в населённом пункте и 30 м вне его.',
  },
  {
    id: 'gear-vest',
    name: 'Световозвращающий жилет',
    category: 'vest',
    present: false,
    tracksExpiry: false,
    exp: '',
    note: 'Хранить в салоне под рукой для выхода на дорогу вне города в тёмное время.',
  },
  {
    id: 'gear-tow',
    name: 'Буксировочный трос',
    category: 'tow',
    present: false,
    tracksExpiry: false,
    exp: '',
    note: 'Со светоотражающими флажками, рабочая нагрузка не менее 3–5 т.',
  },
];

export const EMERGENCY_CALL_NUMBERS = [
  { num: '112', label: 'Единый номер', primary: true },
  { num: '103', label: 'Скорая помощь', primary: false },
  { num: '102', label: 'Полиция', primary: false },
  { num: '101', label: 'Спасатели / МЧС', primary: false },
] as const;

export const FIRST_AID_ALGORITHM_CHAIN = [
  'Обстановка',
  'Сознание',
  'Дыхание',
  '112',
  'СЛР / положение',
  'Остановка крови',
  'Осмотр',
] as const;

export const FIRST_AID_10_STEPS: Array<{ step: number; title: string; detail: string }> = [
  {
    step: 1,
    title: 'Оцените обстановку и безопасность',
    detail: 'Убедитесь, что вам и пострадавшему ничего не угрожает (движение, огонь, разлитое топливо). Включите аварийку, выставьте знак.',
  },
  {
    step: 2,
    title: 'Определите наличие сознания',
    detail: 'Аккуратно потормошите за плечи, спросите громко: «Вам помочь?». При наличии сознания → перейдите к шагу 7.',
  },
  {
    step: 3,
    title: 'Восстановите проходимость дыхательных путей',
    detail: 'Запрокиньте голову, выдвиньте нижнюю челюсть. Проверьте дыхание (слух, зрение, осязание). Если дыхание есть → шаг 6.',
  },
  {
    step: 4,
    title: 'Вызовите скорую и спецслужбы',
    detail: 'Позвоните 112 или 103. Привлеките помощника или используйте громкую связь. Назовите точный ориентир и число пострадавших.',
  },
  {
    step: 5,
    title: 'Начните сердечно-лёгочную реанимацию',
    detail: 'При отсутствии дыхания и сознания: 30 надавливаний на грудину и 2 вдоха (с устройством ИВЛ при наличии). Продолжайте до признаков жизни → шаг 6.',
  },
  {
    step: 6,
    title: 'Устойчивое боковое положение',
    detail: 'При появлении дыхания и пульса поверните пострадавшего на бок для поддержания проходимости дыхательных путей.',
  },
  {
    step: 7,
    title: 'Обзорный осмотр и остановка кровотечения',
    detail: 'Прямое давление на рану, давящая повязка. При массивном артериальном кровотечении — жгут выше раны или пальцевое прижатие артерии.',
  },
  {
    step: 8,
    title: 'Подробный осмотр',
    detail: 'Выявите признаки травм, переломов, ожогов. Окажите помощь (холод, иммобилизация подручными средствами).',
  },
  {
    step: 9,
    title: 'Оптимальное положение тела',
    detail: 'Придайте комфортную позу (полусидя при одышке, приподнятые ноги при шоке), если нет травмы позвоночника.',
  },
  {
    step: 10,
    title: 'Контроль и поддержка до приезда СМП',
    detail: 'Постоянно контролируйте сознание и дыхание. Говорите спокойно, укройте пострадавшего от холода или жары.',
  },
];

export const MONTHS_NOMINATIVE_RU = [
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
] as const;
