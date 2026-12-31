import type {
  CarTelemetry,
  ObdDemoScenario,
  ObdDiagnosticsState,
  ObdThresholdKey,
  SafetySettings,
  TempUnit,
} from '../types/launcher';
import { getAppLocale, t } from './i18n';
import { formatCodeCountRu } from './units';

export function convTemp(tempC: number, unit: TempUnit): number {
  return unit === 'f' ? (tempC * 9) / 5 + 32 : tempC;
}

export function tempUnitLabel(unit: TempUnit): string {
  return unit === 'f' ? '°F' : '°C';
}

export interface ObdPidDef {
  k: string;
  n: string;
  u: string;
  p: string | null;
  len: number;
  f: ((b: number[]) => number) | null;
  max: number;
  dec: number;
  fast?: boolean;
  slow?: boolean;
  sg?: boolean;
  at?: string;
  calc?: boolean;
  isTemp?: boolean;
}

const PD = (
  k: string,
  n: string,
  u: string,
  p: string | null,
  len: number,
  f: ((b: number[]) => number) | null,
  max: number,
  dec = 0,
  o: Partial<ObdPidDef> = {},
): ObdPidDef => ({ k, n, u, p, len, f, max, dec, ...o });

export const OBD_PIDS: ObdPidDef[] = [
  PD('spd', 'Скорость (по ЭБУ)', 'км/ч', '0D', 1, (b) => b[0], 240, 0, { fast: true }),
  PD('rpm', 'Обороты двигателя', 'об/мин', '0C', 2, (b) => (b[0] * 256 + b[1]) / 4, 8000, 0, { fast: true }),
  PD('tmp', 'Охлаждающая жидкость', '°C', '05', 1, (b) => b[0] - 40, 120, 0, { fast: true, isTemp: true }),
  PD('volt', 'Бортсеть', 'В', null, 0, null, 16, 1, { fast: true, at: 'ATRV' }),
  PD('load', 'Нагрузка двигателя', '%', '04', 1, (b) => (b[0] * 100) / 255, 100, 0, { fast: true }),
  PD('thr', 'Положение дросселя', '%', '11', 1, (b) => (b[0] * 100) / 255, 100, 0, { fast: true }),
  PD('ped', 'Педаль газа', '%', '49', 1, (b) => (b[0] * 100) / 255, 100),
  PD('iat', 'Воздух на впуске', '°C', '0F', 1, (b) => b[0] - 40, 80, 0, { isTemp: true }),
  PD('map', 'Давление во впуске', 'кПа', '0B', 1, (b) => b[0], 250),
  PD('maf', 'Расход воздуха (ДМРВ)', 'г/с', '10', 2, (b) => (b[0] * 256 + b[1]) / 100, 100, 1),
  PD('stft', 'Коррекция смеси, краткосрочная', '%', '06', 1, (b) => ((b[0] - 128) * 100) / 128, 25, 1, { sg: true }),
  PD('ltft', 'Коррекция смеси, долгосрочная', '%', '07', 1, (b) => ((b[0] - 128) * 100) / 128, 25, 1, { sg: true }),
  PD('adv', 'Угол опережения зажигания', '°', '0E', 1, (b) => b[0] / 2 - 64, 60, 1),
  PD('o2a', 'Лямбда-зонд до катализатора', 'В', '14', 1, (b) => b[0] / 200, 1, 2),
  PD('o2b', 'Лямбда-зонд после катализатора', 'В', '15', 1, (b) => b[0] / 200, 1, 2),
  PD('cat', 'Температура катализатора', '°C', '3C', 2, (b) => (b[0] * 256 + b[1]) / 10 - 40, 900, 0, { slow: true, isTemp: true }),
  PD('baro', 'Атмосферное давление', 'кПа', '33', 1, (b) => b[0], 110, 0, { slow: true }),
  PD('fuel', 'Топливо в баке', '%', '2F', 1, (b) => (b[0] * 100) / 255, 100, 0, { slow: true }),
  PD('out', 'Температура снаружи', '°C', '46', 1, (b) => b[0] - 40, 50, 0, { slow: true, isTemp: true }),
  PD('oil', 'Температура масла', '°C', '5C', 1, (b) => b[0] - 40, 150, 0, { slow: true, isTemp: true }),
  PD('oilp', 'Давление масла', 'бар', null, 0, null, 6.5, 2, { fast: true }),
  PD('rt', 'Время работы двигателя', 'мин', '1F', 2, (b) => (b[0] * 256 + b[1]) / 60, 60, 0, { slow: true }),
  PD('odo', 'Пробег по ЭБУ', 'км', 'A6', 4, (b) => (((b[0] * 256 + b[1]) * 256 + b[2]) * 256 + b[3]) / 10, 999999, 0, { slow: true }),
  PD('fuelRate','Расход по ЭБУ','L/h','5E',2,b=>(256*b[0]+b[1])*.05,100,2,{slow:true}),
  PD('boost', 'Наддув', 'kPa', null, 0, null, 1000, 2, { calc: true }),
  PD('boostPeak', 'Пиковый наддув', 'kPa', null, 0, null, 1000, 2, { calc: true }),
  PD('underboost', 'Низкий наддув (оценка)', '', null, 0, null, 1000, 0, { calc: true }),
  PD('gear', 'Передача (оценка)', '', null, 0, null, 1000, 0, { calc: true }),
  PD('estimatedRate', 'Расход в час', 'L/h', null, 0, null, 1000, 2, { calc: true }),
  PD('idleL', 'Холостой ход (сумма)', 'L', null, 0, null, 1000, 2, { calc: true }),
  PD('costKm', 'Стоимость километра', '¤/km', null, 0, null, 1000, 2, { calc: true }),
  PD('recentCons', 'Расход за последние поездки', 'L/100km', null, 0, null, 1000, 2, { calc: true }),
  PD('soot', 'Заполнение DPF', '%', null, 0, null, 1000, 2, { calc: true }),
  PD('regen', 'Регенерация DPF', '', null, 0, null, 1000, 0, { calc: true }),
  PD('dpfDelta', 'Перепад давления DPF', 'kPa', null, 0, null, 1000, 2, { calc: true }),
  PD('egt', 'Температура выхлопа', '°C', null, 0, null, 1000, 2, { calc: true, isTemp: true }),
  PD('cons', 'Мгновенный расход', 'л/100км', null, 0, null, 25, 1, { calc: true }),
];

export const OBD_PID_BY_KEY: Record<string, ObdPidDef> = Object.fromEntries(OBD_PIDS.map((p) => [p.k, p]));
export const HERO_OBD_PIDS = ['spd', 'rpm', 'tmp', 'volt'];

export const FREEZE_FRAME_PIDS: Array<[string, string, string, (b: number[]) => number, number, boolean?]> = [
  ['0C', 'Обороты', 'об/мин', (b) => (b[0] * 256 + b[1]) / 4, 0],
  ['0D', 'Скорость', 'км/ч', (b) => b[0], 0],
  ['05', 'Охлаждение', '°C', (b) => b[0] - 40, 0, true],
  ['04', 'Нагрузка', '%', (b) => (b[0] * 100) / 255, 0],
  ['11', 'Дроссель', '%', (b) => (b[0] * 100) / 255, 0],
  ['0B', 'Давление впуска', 'кПа', (b) => b[0], 0],
  ['0F', 'Впуск', '°C', (b) => b[0] - 40, 0, true],
  ['06', 'Коррекция кратк.', '%', (b) => ((b[0] - 128) * 100) / 128, 1],
  ['07', 'Коррекция долг.', '%', (b) => ((b[0] - 128) * 100) / 128, 1],
];

export const DTCD: Record<string, string> = {
  P0016: 'Рассинхронизация датчиков коленвала и распредвала',
  P0100: 'ДМРВ: неисправность цепи',
  P0101: 'ДМРВ: показания вне диапазона',
  P0102: 'ДМРВ: низкий сигнал',
  P0103: 'ДМРВ: высокий сигнал',
  P0105: 'Датчик давления во впуске: цепь',
  P0106: 'Датчик давления во впуске: диапазон',
  P0110: 'Датчик температуры воздуха: цепь',
  P0112: 'Датчик температуры воздуха: низкий сигнал',
  P0113: 'Датчик температуры воздуха: высокий сигнал',
  P0115: 'Датчик температуры ОЖ: цепь',
  P0116: 'Датчик температуры ОЖ: диапазон',
  P0117: 'Датчик температуры ОЖ: низкий сигнал',
  P0118: 'Датчик температуры ОЖ: высокий сигнал',
  P0120: 'Датчик дросселя: цепь',
  P0121: 'Датчик дросселя: диапазон',
  P0122: 'Датчик дросселя: низкий сигнал',
  P0123: 'Датчик дросселя: высокий сигнал',
  P0125: 'Двигатель долго прогревается',
  P0128: 'Термостат: температура ниже нормы',
  P0130: 'Лямбда-зонд 1 (банк 1): цепь',
  P0131: 'Лямбда-зонд 1 (банк 1): низкий сигнал',
  P0132: 'Лямбда-зонд 1 (банк 1): высокий сигнал',
  P0133: 'Лямбда-зонд 1 (банк 1): медленный отклик',
  P0134: 'Лямбда-зонд 1 (банк 1): нет активности',
  P0135: 'Лямбда-зонд 1 (банк 1): подогрев',
  P0136: 'Лямбда-зонд 2 (банк 1): цепь',
  P0137: 'Лямбда-зонд 2 (банк 1): низкий сигнал',
  P0138: 'Лямбда-зонд 2 (банк 1): высокий сигнал',
  P0141: 'Лямбда-зонд 2 (банк 1): подогрев',
  P0171: 'Бедная смесь (банк 1)',
  P0172: 'Богатая смесь (банк 1)',
  P0174: 'Бедная смесь (банк 2)',
  P0175: 'Богатая смесь (банк 2)',
  P0201: 'Форсунка 1: цепь',
  P0202: 'Форсунка 2: цепь',
  P0203: 'Форсунка 3: цепь',
  P0204: 'Форсунка 4: цепь',
  P0217: 'Перегрев двигателя',
  P0218: 'Перегрев АКПП',
  P0230: 'Реле бензонасоса: цепь',
  P0300: 'Пропуски зажигания (несколько цилиндров)',
  P0301: 'Пропуски зажигания: цилиндр 1',
  P0302: 'Пропуски зажигания: цилиндр 2',
  P0303: 'Пропуски зажигания: цилиндр 3',
  P0304: 'Пропуски зажигания: цилиндр 4',
  P0305: 'Пропуски зажигания: цилиндр 5',
  P0306: 'Пропуски зажигания: цилиндр 6',
  P0325: 'Датчик детонации: цепь',
  P0327: 'Датчик детонации: низкий сигнал',
  P0335: 'Датчик коленвала: цепь',
  P0336: 'Датчик коленвала: диапазон',
  P0340: 'Датчик распредвала: цепь',
  P0341: 'Датчик распредвала: диапазон',
  P0351: 'Катушка зажигания 1: цепь',
  P0352: 'Катушка зажигания 2: цепь',
  P0353: 'Катушка зажигания 3: цепь',
  P0354: 'Катушка зажигания 4: цепь',
  P0401: 'Рециркуляция (EGR): недостаточный поток',
  P0402: 'Рециркуляция (EGR): избыточный поток',
  P0420: 'Катализатор (банк 1): эффективность ниже нормы',
  P0430: 'Катализатор (банк 2): эффективность ниже нормы',
  P0440: 'Система улавливания паров (EVAP): неисправность',
  P0441: 'EVAP: неверный поток продувки',
  P0442: 'EVAP: малая утечка',
  P0443: 'EVAP: клапан адсорбера',
  P0446: 'EVAP: клапан вентиляции',
  P0455: 'EVAP: большая утечка (проверьте крышку бака)',
  P0456: 'EVAP: очень малая утечка',
  P0500: 'Датчик скорости автомобиля',
  P0501: 'Датчик скорости: диапазон',
  P0505: 'Регулятор холостого хода: неисправность',
  P0506: 'Холостой ход ниже нормы',
  P0507: 'Холостой ход выше нормы',
  P0520: 'Датчик давления масла: цепь',
  P0521: 'Датчик давления масла: диапазон',
  P0522: 'Давление масла: низкий сигнал',
  P0524: 'Давление масла слишком низкое',
  P0562: 'Напряжение бортсети низкое',
  P0563: 'Напряжение бортсети высокое',
  P0571: 'Выключатель стоп-сигнала: цепь',
  P0601: 'Блок управления: ошибка памяти',
  P0605: 'Блок управления: ошибка ПЗУ',
  P0615: 'Реле стартера: цепь',
  P0700: 'Неисправность АКПП',
  P0705: 'Датчик положения селектора АКПП',
  P0715: 'Датчик скорости входного вала АКПП',
  P0720: 'Датчик скорости выходного вала АКПП',
  P0730: 'АКПП: неверное передаточное число',
  P0740: 'Гидротрансформатор: цепь',
  P0741: 'Гидротрансформатор: блокировка не работает',
  P0750: 'Соленоид АКПП A: неисправность',
  U0100: 'Потеряна связь с блоком двигателя',
  U0101: 'Потеряна связь с блоком АКПП',
  U0121: 'Потеряна связь с блоком ABS',
  U0140: 'Потеряна связь с блоком кузова',
  U0155: 'Потеряна связь с панелью приборов',
  C0035: 'Датчик скорости колеса: передний левый',
  C0040: 'Датчик скорости колеса: передний правый',
  C0045: 'Датчик скорости колеса: задний левый',
  C0050: 'Датчик скорости колеса: задний правый',
  B0001: 'Подушка безопасности водителя: цепь',
  B0010: 'Подушка безопасности пассажира: цепь',
};

export function dtcText(code: string): string {
  if (DTCD[code]) return t(DTCD[code]);
  const codeType = code[0];
  const d = code[1];
  if (codeType === 'P') {
    return d === '0'
      ? t('Стандартный код двигателя или трансмиссии (SAE). Точную расшифровку смотрите в справочнике.')
      : d === '2'
        ? t('Расширенный стандартный код (двигатель, топливо, зажигание).')
        : t('Код производителя: расшифровка зависит от марки автомобиля.');
  }
  if (codeType === 'C') return t('Код шасси (тормоза, подвеска, рулевое).');
  if (codeType === 'B') return t('Код кузовной электроники.');
  return t('Код сети связи между блоками.');
}

export const URGENCY_LABELS = ['Можно ехать', 'Проверить', 'Срочно к мастеру', 'Не ехать'];

export function dtcSubsystem(code: string): string {
  switch (code[0]) {
    case 'P':
      return t('Двигатель / КПП');
    case 'C':
      return t('Шасси / ABS / ESP');
    case 'B':
      return t('Кузов / Безопасность');
    case 'U':
      return t('Сеть CAN');
    default:
      return t('Диагностика ЭБУ');
  }
}

export function dtcUrgency(code: string): [number, string] {
  if (/^P(0217|0218|052[0-4])$/.test(code)) {
    return [3, t('Остановитесь и заглушите двигатель: риск серьёзной поломки.')];
  }
  if (/^P03(0\d|1[0-2])$/.test(code)) {
    return [
      2,
      t('Пропуски зажигания губят катализатор. Ехать только недалеко и без нагрузки; мигающая лампа Check Engine означает остановку.'),
    ];
  }
  if (/^P04[4-5]\d$/.test(code)) {
    return [0, t('Чаще всего негерметична крышка бака или система улавливания паров.')];
  }
  if (code[0] === 'C') return [2, t('Тормоза, ABS или ESP могут работать с ограничением. Ехать аккуратно.')];
  if (code[0] === 'U') return [1, t('Сбой связи между блоками. Проверьте АКБ, клеммы и проводку.')];
  if (code[0] === 'B') return [1, t('Кузовная электроника. Если это подушки безопасности, они могут не сработать.')];
  return [1, t('Ехать можно, но проверьте в ближайшее время. Это общая оценка по типу кода, не диагностика.')];
}

/** Safe recursive-descent arithmetic evaluator for A, B, C, D OBD bytes (no eval) */
export function evalPidFormula(expr: string, bytes: number[]): number | null {
  const clean = expr.replace(/\s+/g, '').toUpperCase();
  if (!clean) return null;
  let pos = 0;
  const peek = () => clean[pos] || '';
  const consume = () => clean[pos++] || '';
  const vars: Record<string, number> = {
    A: bytes[0] ?? 0,
    B: bytes[1] ?? 0,
    C: bytes[2] ?? 0,
    D: bytes[3] ?? 0,
  };
  function parseExpr(): number {
    let left = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = consume();
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }
  function parseTerm(): number {
    let left = parseFactor();
    while (peek() === '*' || peek() === '/') {
      const op = consume();
      const right = parseFactor();
      if (op === '/' && right === 0) return Number.NaN;
      left = op === '*' ? left * right : left / right;
    }
    return left;
  }
  function parseFactor(): number {
    const ch = peek();
    if (ch === '-') {
      consume();
      return -parseFactor();
    }
    if (ch === '+') {
      consume();
      return parseFactor();
    }
    if (ch === '(') {
      consume();
      const val = parseExpr();
      if (consume() !== ')') return Number.NaN;
      return val;
    }
    if (ch in vars) {
      consume();
      return vars[ch];
    }
    let numStr = '';
    while (/[0-9.]/.test(peek())) numStr += consume();
    if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(numStr)) return Number.NaN;
    return Number.parseFloat(numStr);
  }
  try {
    const res = parseExpr();
    if (pos !== clean.length) return null;
    return Number.isFinite(res) ? res : null;
  } catch {
    return null;
  }
}

export const hx2 = (n: number): string => `0${n.toString(16)}`.slice(-2).toUpperCase();

export const obBytes = (h: string): number[] => {
  const b: number[] = [];
  for (let i = 0; i + 2 <= h.length; i += 2) {
    const v = Number.parseInt(h.slice(i, i + 2), 16);
    if (!Number.isNaN(v)) b.push(v);
  }
  return b;
};

export const obCode = (h4: string): string => {
  const b1 = Number.parseInt(h4.slice(0, 2), 16);
  return (
    'PCBU'[b1 >> 6] +
    ((b1 >> 4) & 3) +
    (b1 & 15).toString(16).toUpperCase() +
    h4.slice(2, 4).toUpperCase()
  );
};

export function obMsgs(raw: string): string[] {
  const lines = String(raw)
    .split(/[\r\n]+/)
    .map((x) => x.trim())
    .filter(Boolean);
  const out: string[] = [];
  let cur: string | null = null;
  for (let i = 0; i < lines.length; i++) {
    const pf = /^[0-9A-F]:/i.test(lines[i]);
    const h = lines[i].replace(/^[0-9A-F]:\s*/i, '').replace(/[>\s]+/g, '').toUpperCase();
    if (!/^[0-9A-F]+$/.test(h)) continue;
    if (/^[0-9A-F]{3}$/.test(h) && /^[0-9A-F]:/i.test(lines[i + 1] || '')) continue;
    if (pf) {
      if (cur === null) {
        cur = h;
        out.push(cur);
      } else {
        cur += h;
        out[out.length - 1] = cur;
      }
    } else {
      cur = null;
      out.push(h);
    }
  }
  return out;
}

export function parseDtcService(raw: string, svcPrefix: string, isCan: boolean | null = null): string[] {
  const codes: string[] = [];
  obMsgs(raw).forEach((m) => {
    if (!m.startsWith(svcPrefix)) return;
    let rest = m.slice(2);
    let cnt: number | null = null;
    if (isCan === true || (isCan === null && rest.length % 4 === 2)) {
      cnt = Number.parseInt(rest.slice(0, 2), 16);
      rest = rest.slice(2);
    }
    let got = 0;
    for (let k = 0; k + 4 <= rest.length; k += 4) {
      if (cnt !== null && got >= cnt) break;
      const h = rest.slice(k, k + 4);
      if (h === '0000') continue;
      got++;
      const c = obCode(h);
      if (!codes.includes(c)) codes.push(c);
    }
  });
  return codes;
}

export function parseMilAndReadiness(raw: string): {
  mil: { on: boolean; n: number };
  readiness: { diesel: boolean; items: Array<{ name: string; ready: boolean }> };
} | null {
  const msg = obMsgs(raw).find((x) => x.startsWith('4101') && x.length >= 12);
  if (!msg) return null;
  const b = obBytes(msg.slice(4));
  if (b.length < 4) return null;
  const mil = { on: !!(b[0] & 128), n: b[0] & 127 };
  const diesel = !!(b[1] & 8);
  const names = diesel
    ? [
        t('Катализатор NMHC'),
        t('Катализатор NOx/SCR'),
        null,
        t('Давление наддува'),
        null,
        t('Датчик выхлопных газов'),
        t('Сажевый фильтр (DPF)'),
        t('Рециркуляция (EGR/VVT)'),
      ]
    : [
        t('Катализатор'),
        t('Подогрев катализатора'),
        t('Пары топлива (EVAP)'),
        t('Вторичный воздух'),
        t('Кондиционер (хладагент)'),
        t('Датчики кислорода'),
        t('Подогрев датчиков кислорода'),
        t('Рециркуляция выхлопа (EGR)'),
      ];
  const items: Array<{ name: string; ready: boolean }> = [];
  (
    [
      [t('Пропуски зажигания'), 1, 16],
      [t('Топливная система'), 2, 32],
      [t('Компоненты двигателя'), 4, 64],
    ] as const
  ).forEach(([label, supBit, incBit]) => {
    if (b[1] & supBit) items.push({ name: label, ready: !(b[1] & incBit) });
  });
  names.forEach((n, idx) => {
    if (n && b[2] & (1 << idx)) {
      items.push({ name: n, ready: !(b[3] & (1 << idx)) });
    }
  });
  return { mil, readiness: { diesel, items } };
}

export function parseObdHexBytes(raw: string, pidPrefix: string): number[] | null {
  const clean = String(raw).replace(/[\r\n> ]+/g, '').toUpperCase();
  if (clean.includes('NODATA') || clean.includes('ERROR') || clean.includes('UNABLE') || clean === 'TIMEOUT') {
    return null;
  }
  const idx = clean.indexOf(pidPrefix.toUpperCase());
  if (idx === -1) return null;
  const dataHex = clean.slice(idx + pidPrefix.length);
  const bytes: number[] = [];
  for (let i = 0; i + 1 < dataHex.length; i += 2) {
    const byte = Number.parseInt(dataHex.slice(i, i + 2), 16);
    if (Number.isNaN(byte)) break;
    bytes.push(byte);
  }
  return bytes;
}

export function parseVinFromRaw(raw: string): string {
  const frames = raw.split(/[\r\n]+/).map(line => line.trim().match(/^([0-9A-F]):/i)).filter(Boolean);
  if (frames.some((frame, index) => Number.parseInt(frame![1], 16) !== index)) return '';
  const msgs = obMsgs(raw);
  for (const m of msgs) {
    if (m.startsWith('490201') && m.length >= 40) {
      const chars = String.fromCharCode(...obBytes(m.slice(6, 40)));
      if (/^[A-HJ-NPR-Z0-9]{17}$/.test(chars)) return chars;
    }
  }
  return '';
}

export function extractCustomPidBytes(raw: string, cleanCmd: string): number[] | null {
  const msgs = obMsgs(raw);
  const modeNum = Number.parseInt(cleanCmd.slice(0, 2), 16);
  const respPrefix = Number.isNaN(modeNum)
    ? ''
    : `0${(modeNum + 0x40).toString(16)}`.slice(-2).toUpperCase() + cleanCmd.slice(2);
  for (const m of msgs) {
    if (respPrefix && m.startsWith(respPrefix)) {
      return obBytes(m.slice(respPrefix.length));
    }
  }
  const clean = String(raw).replace(/[\r\n> ]+/g, '').toUpperCase();
  if (respPrefix) {
    const idx = clean.indexOf(respPrefix);
    if (idx !== -1) return obBytes(clean.slice(idx + respPrefix.length));
  }
  return null;
}

const ALLOWED_OBD_AT_REGEX = /^AT[A-Z0-9@]{1,14}$/;
const ALLOWED_OBD_HEADER_AT_REGEX = /^AT(?:FC)?SH(?:[0-9A-F]{3}|[0-9A-F]{6}|[0-9A-F]{8})$/;

const ALLOWED_OBD_RAW_PATTERNS = [
  /^06[0-9A-F]{2}$/,
  /^01[0-9A-F]{2}$/,
  /^02[0-9A-F]{2,4}$/,
  /^03$/,
  /^04$/,
  /^07$/,
  /^09[0-9A-F]{2}$/,
  /^0A$/,
  /^19[0-9A-F]{2,6}$/,
  /^21[0-9A-F]{2,6}$/,
  /^22[0-9A-F]{4,6}$/,
];

export function normalizeObdRawCommand(raw: string): string | null {
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  for (let i = 0; i < trimmed.length; i += 1) {
    const code = trimmed.charCodeAt(i);
    if (code < 0x20 || code > 0x7e) return null;
    if (!/[A-Za-z0-9 @]/.test(trimmed[i])) return null;
  }
  const normalized = trimmed.replace(/ /g, '').toUpperCase();
  if (normalized.length < 2 || normalized.length > 16) return null;
  return normalized;
}

export function isAllowedObdRawCommand(raw: string): boolean {
  const normalized = normalizeObdRawCommand(raw);
  if (!normalized) return false;
  if (normalized.startsWith('AT')) {
    if (normalized.startsWith('ATPP') || normalized.startsWith('ATBR')) return false;
    if (normalized.startsWith('ATSH') || normalized.startsWith('ATFCSH')) {
      return ALLOWED_OBD_HEADER_AT_REGEX.test(normalized);
    }
    return ALLOWED_OBD_AT_REGEX.test(normalized);
  }
  return ALLOWED_OBD_RAW_PATTERNS.some((pattern) => pattern.test(normalized));
}

export function evaluateObdMetricLevel(
  key: ObdThresholdKey,
  value: number | null | undefined,
  thresholds: SafetySettings['obdThresholds'],
  alertsEnabled: boolean,
): 'ok' | 'warn' | 'bad' {
  if (!alertsEnabled || value === null || value === undefined || !Number.isFinite(value)) return 'ok';
  const cfg = thresholds[key];
  if (!cfg || !cfg.enabled) return 'ok';
  if (key === 'voltage') {
    const lowCrit = cfg.lowCrit ?? 11.8;
    const lowWarn = cfg.lowWarn ?? 12.6;
    if (value >= cfg.crit || value <= lowCrit) return 'bad';
    if (value >= cfg.warn || value <= lowWarn) return 'warn';
    return 'ok';
  }
  if (key === 'fuel') {
    if (value <= cfg.crit) return 'bad';
    if (value <= cfg.warn) return 'warn';
    return 'ok';
  }
  if (key === 'stft' || key === 'ltft') {
    const abs = Math.abs(value);
    if (abs >= cfg.crit) return 'bad';
    if (abs >= cfg.warn) return 'warn';
    return 'ok';
  }
  if (value >= cfg.crit) return 'bad';
  if (value >= cfg.warn) return 'warn';
  return 'ok';
}

/* ============================================================================
   ELM327 v1.5 + CAN-Bus Demo Emulator (inspired by TRON obEmu)
   ============================================================================ */
const emuHex = (arr: number[]): string =>
  arr.map((x) => `0${(Math.round(x) & 255).toString(16)}`.slice(-2).toUpperCase()).join(' ');

export class Elm327DemoEmulator {
  private t = 40;
  private dtc: string[] = ['P0300', 'P0171'];
  private mil = true;
  private scenario: ObdDemoScenario = 'normal';
  private scenarioStartT = 40;

  public reset(): void {
    this.t = 40;
    this.dtc = ['P0300', 'P0171'];
    this.mil = true;
    this.scenario = 'normal';
    this.scenarioStartT = 40;
  }

  public setScenario(next: ObdDemoScenario): void {
    this.scenario = next;
    this.scenarioStartT = this.t;
  }

  public getScenario(): ObdDemoScenario {
    return this.scenario;
  }

  public sampleValues() {
    this.t += 0.35;
    const t = this.t;
    const scenarioElapsed = Math.max(0, t - this.scenarioStartT);
    const spd = Math.round(Math.max(0, 68 + 60 * Math.sin(t * 0.085)));
    const gearIdx = [0, 9, 22, 38, 58, 86].filter((x) => spd >= x).length - 1;
    const ratios = [58, 33, 22, 16.5, 13, 10.8];
    const ratio = ratios[Math.max(0, gearIdx)];
    const rpm = Math.round(
      spd < 3 ? 820 + Math.sin(t * 3) * 30 : Math.max(900, spd * ratio + Math.sin(t * 5) * 40),
    );
    const warm = Math.min(1, t / 220);
    const ld = Math.min(100, 15 + spd * 0.42 + Math.sin(t) * 4);
    const oilVis = Math.max(0.75, 1.32 - warm * 0.48);
    const oilp = Number(
      Math.min(6.2, Math.max(0.85, (0.98 + (rpm / 1000) * 0.86) * oilVis + Math.sin(t * 1.4) * 0.08)).toFixed(2),
    );
    const maf = Number((3 + spd * 0.22).toFixed(1));
    const cons =
      spd >= 5 ? Number((((maf * 3600) / (14.7 * 745) / spd) * 100).toFixed(1)) : null;

    let tmp = Math.round(55 + warm * 37);
    let volt = Number((14.1 + Math.sin(t * 0.3) * 0.15).toFixed(1));
    if (this.scenario === 'voltage-drop') {
      // Simulate alternator voltage gradually sagging from 14.1V to 13.0V before hitting hard 12.6V threshold
      const dropProgress = Math.min(1, scenarioElapsed / 6.5);
      volt = Number((14.1 - dropProgress * 1.1).toFixed(1));
    } else if (this.scenario === 'coolant-rise') {
      // Simulate post-warmup coolant creeping from 90°C to 99°C before hitting 100°C warn threshold
      const riseProgress = Math.min(1, scenarioElapsed / 6.5);
      tmp = Math.round(90 + riseProgress * 9);
    }

    return {
      spd,
      rpm,
      tmp,
      volt,
      load: Math.round(ld),
      thr: Math.round(Math.max(0, ld * 0.55 - 4)),
      ped: Math.round(Math.max(0, ld * 0.5 - 3)),
      iat: Math.round(31 + Math.sin(t * 0.05) * 2),
      map: Math.round(35 + ld * 0.8),
      maf,
      stft: Number((Math.sin(t * 0.4) * 2).toFixed(1)),
      ltft: 3.2,
      adv: Number((14 + ld * 0.12).toFixed(1)),
      o2a: Number((0.45 + Math.sin(t * 0.9) * 0.3).toFixed(2)),
      o2b: 0.65,
      cat: Math.round(420 + spd * 2),
      baro: 101,
      fuel: 62,
      out: 14,
      oil: Math.round(60 + warm * 38),
      oilp,
      rt: Math.round(t / 6),
      odo: Math.round(48250 + t / 10),
      cons,
      soc: Math.round(78 + Math.sin(t * 0.03) * 4),
      tires: {
        fl: Number((2.2 + Math.sin(t * 0.17) * 0.03).toFixed(2)),
        fr: Number((2.25 + Math.cos(t * 0.14) * 0.03).toFixed(2)),
        rl: Number((2.15 + Math.sin(t * 0.12) * 0.03).toFixed(2)),
        rr: Number((1.85 + Math.cos(t * 0.19) * 0.03).toFixed(2)),
      },
    };
  }

  public toTelemetryPatch(v: ReturnType<Elm327DemoEmulator['sampleValues']>): Partial<CarTelemetry> {
    return {
      gear: v.spd < 2 ? 'P' : 'D',
      speedKmh: v.spd,
      rpm: v.rpm,
      odometerKm: v.odo,
      fuelLevelPct: v.fuel,
      batterySoc: v.soc,
      voltage12v: v.volt,
      coolantTempC: v.tmp,
      outsideTempC: v.out,
      cabinTempC: 22,
      doorsLocked: v.spd > 15,
      trunkOpen: false,
      headlightsOn: true,
      tiresBar: {
        fl: { bar: v.tires.fl, tempC: 31 },
        fr: { bar: v.tires.fr, tempC: 32 },
        rl: { bar: v.tires.rl, tempC: 29 },
        rr: { bar: v.tires.rr, tempC: 28 },
      },
    };
  }

  public execCommand(rawCmd: string): string {
    const c = rawCmd.toUpperCase().replace(/\s+/g, '');
    const v = this.sampleValues();
    if (c === 'ATDPN') return 'A6';
    if (c === 'ATDP') return 'ISO 15765-4 (CAN 11/500)';
    if (c === 'ATZ') return 'ELM327 v1.5';
    if (c === 'ATRV') return `${v.volt.toFixed(1)}V`;
    if (c === 'OILP') return `${v.oilp.toFixed(2)} BAR`;
    if (/^AT/.test(c)) return 'OK';

    const pidTable: Record<string, number[]> = {
      '04': [v.load * 2.55],
      '05': [v.tmp + 40],
      '06': [v.stft * 1.28 + 128],
      '07': [v.ltft * 1.28 + 128],
      '0B': [v.map],
      '0C': [(v.rpm * 4) >> 8, (v.rpm * 4) & 255],
      '0D': [v.spd],
      '0E': [(v.adv + 64) * 2],
      '0F': [v.iat + 40],
      '10': [Math.round(v.maf * 100) >> 8, Math.round(v.maf * 100) & 255],
      '11': [v.thr * 2.55],
      '14': [v.o2a * 200, 255],
      '15': [v.o2b * 200, 255],
      '1F': [(v.rt * 60) >> 8, (v.rt * 60) & 255],
      '23': [0x05, 0xdc],
      '2F': [v.fuel * 2.55],
      '33': [v.baro],
      '3C': [Math.round((v.cat + 40) * 10) >> 8, Math.round((v.cat + 40) * 10) & 255],
      '46': [v.out + 40],
      '49': [v.ped * 2.55],
      '5C': [v.oil + 40],
      A6: [
        Math.round(v.odo * 10) >>> 24,
        (Math.round(v.odo * 10) >>> 16) & 255,
        (Math.round(v.odo * 10) >>> 8) & 255,
        Math.round(v.odo * 10) & 255,
      ],
    };

    if (c === '0100' || c === '0120' || c === '0140' || c === '0160' || c === '0180' || c === '01A0') {
      const base = Number.parseInt(c.slice(2), 16);
      if (base > 160) return 'NO DATA';
      let mask = 0;
      Object.keys(pidTable).forEach((p) => {
        const n = Number.parseInt(p, 16);
        if (n > base && n <= base + 32) mask |= 1 << (31 - (n - base - 1));
      });
      if (base < 160) mask |= 1;
      return `41 ${hx2(base)} ${emuHex([mask >>> 24, (mask >>> 16) & 255, (mask >>> 8) & 255, mask & 255])}`;
    }

    if (c === '0101') {
      return `41 01 ${emuHex([this.mil ? 128 + this.dtc.length : 0])} 07 E5 00`;
    }

    if (/^01[0-9A-F]{2}$/.test(c)) {
      const p = c.slice(2);
      return pidTable[p] ? `41 ${p} ${emuHex(pidTable[p])}` : 'NO DATA';
    }

    if (c === '221E1C') return `62 1E 1C ${emuHex([Math.round(v.oil + 36)])}`;
    if (c === '221470') {
      const x = Math.round(v.oilp * 100);
      return `62 14 70 ${emuHex([x >> 8, x & 255])}`;
    }
    if (c === '2110') {
      return `61 10 ${emuHex([
        Math.round(v.tires.fl * 72.8),
        Math.round(v.tires.fr * 72.8),
        Math.round(v.tires.rl * 72.8),
        Math.round(v.tires.rr * 72.8),
      ])}`;
    }
    if (c === '220105') return `62 01 05 ${emuHex([Math.round((v.soc * 255) / 100)])}`;

    if (c === '03') {
      if (!this.dtc.length) return '43 00';
      const pairs = this.dtc.map((code) => {
        const t = 'PCBU'.indexOf(code[0]);
        const b1 = (t << 6) | (Number.parseInt(code[1], 10) << 4) | Number.parseInt(code[2], 16);
        return emuHex([b1, Number.parseInt(code.slice(3, 5), 16)]);
      });
      return `43 ${`0${this.dtc.length}`.slice(-2)} ${pairs.join(' ')}`;
    }
    if (c === '07') return '47 00';
    if (c === '0A') return '4A 00';
    if (c === '04') {
      this.dtc = [];
      this.mil = false;
      return '44';
    }
    if (c === '0902') {
      return '014\r0: 49 02 01 57 56 57\r1: 5A 5A 5A 31 4B 5A 41\r2: 4D 36 39 33 39 31 33';
    }
    if (c === '020200') {
      return this.dtc.length ? '42 02 00 03 00' : 'NO DATA';
    }
    const ffMatch = /^02([0-9A-F]{2})00$/.exec(c);
    if (ffMatch && pidTable[ffMatch[1]] && this.dtc.length) {
      return `42 ${ffMatch[1]} 00 ${emuHex(pidTable[ffMatch[1]])}`;
    }
    return 'NO DATA';
  }
}

export function createInitialObdState(): ObdDiagnosticsState {
  return {
    demo: false,
    vin: '',
    mil: null,
    readiness: null,
    dtc: null,
    dtcBusy: false,
    ff: null,
    ffBusy: false,
    values: {},
    history: Object.fromEntries(OBD_PIDS.map((p) => [p.k, []])),
    driftHistory: {},
    minMax: {},
    log: [],
    showPoll: false,
    counters: {
      tx: 0,
      rx: 0,
      timeouts: 0, canErrors: 0, otherErrors: 0,
    },
  };
}

export function exportObdReport(
  adapterName: string | null,
  obd: ObdDiagnosticsState,
  tu: TempUnit,
): string {
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const lines: string[] = [];
  lines.push(t('=== MoonDrive Диагностический отчёт OBD-II ==='));
  lines.push(t('Дата: {}', new Date().toLocaleString(getAppLocale())));
  lines.push(t('Адаптер: {}', adapterName || t('Не подключён')));
  lines.push(t('VIN: {}', obd.vin || t('Не получен')));
  lines.push(
    t(
      'Check Engine (MIL): {}',
      obd.mil
        ? obd.mil.on
          ? t('ГОРИТ ({})', formatCodeCountRu(obd.mil.n))
          : t('Не горит')
        : t('Нет данных'),
    ),
  );
  lines.push('');
  lines.push(t('--- Текущие показатели ---'));
  OBD_PIDS.forEach((p) => {
    const val = obd.values[p.k];
    if (val != null && Number.isFinite(val)) {
      const displayVal = p.isTemp ? convTemp(val, tu) : val;
      const unit = p.isTemp ? tempUnitLabel(tu) : t(p.u);
      lines.push(`${t(p.n)}: ${displayVal.toFixed(p.dec)} ${unit}`);
    }
  });
  if (obd.dtc) {
    lines.push('');
    lines.push(t('--- Коды неисправностей (DTC) ---'));
    const all = [...obd.dtc.st, ...obd.dtc.pe, ...obd.dtc.pm];
    if (!all.length) lines.push(t('Ошибок нет'));
    else all.forEach((c) => lines.push(`${c} — ${dtcText(c)}`));
  }
  if (obd.ff && !obd.ff.none && obd.ff.code) {
    lines.push('');
    lines.push(t('--- Стоп-кадр ({}) ---', obd.ff.code));
    obd.ff.vals?.forEach(([k, v]) => lines.push(`${t(k)}: ${v}`));
  }
  lines.push('');
  lines.push(t('--- Журнал обмена (последние 60 записей) ---'));
  obd.log.slice(-60).forEach((x) => {
    const d = new Date(x.t);
    lines.push(
      `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())} [${x.kind}] ${x.msg}`,
    );
  });
  if(obd.engineReport&&!obd.demo)lines.push(obd.engineReport());
  return lines.join('\n');
}
