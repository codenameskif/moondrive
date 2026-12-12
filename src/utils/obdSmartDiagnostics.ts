import { DEFAULT_OBD_THRESHOLDS } from '../data/defaults';
import type {
  ObdDriftSample,
  ObdThresholdKey,
  SafetySettings,
  TempUnit,
} from '../types/launcher';
import { t } from './i18n';
import {
  convTemp,
  dtcSubsystem,
  dtcText,
  dtcUrgency,
  evaluateObdMetricLevel,
  tempUnitLabel,
  URGENCY_LABELS,
} from './obdDiagnostics';

export type DtcDriveVerdict = 'can_drive' | 'caution' | 'stop';

export interface DtcDetailedGuide {
  code: string;
  title: string;
  subsystem: string;
  urgencyLevel: 0 | 1 | 2 | 3;
  urgencyLabel: string;
  driveVerdict: DtcDriveVerdict;
  driveVerdictLabel: string;
  plainExplanation: string;
  drivingAdvice: string;
  whatToCheck: string[];
  isExactMatch: boolean;
}

export interface DtcCorrelatedFinding {
  id: string;
  codes: string[];
  title: string;
  explanation: string;
  priorityCheck: string;
}

export interface DtcBundleAnalysis {
  codes: string[];
  worstUrgency: 0 | 1 | 2 | 3;
  driveVerdict: DtcDriveVerdict;
  driveVerdictLabel: string;
  headline: string;
  summary: string;
  correlatedFindings: DtcCorrelatedFinding[];
  liveCorroboration: string | null;
  guides: DtcDetailedGuide[];
}

interface RawDtcGuideTemplate {
  urgency: 0 | 1 | 2 | 3;
  drive: DtcDriveVerdict;
  plain: () => string;
  advice: () => string;
  checks: () => string[];
}

function verdictLabel(verdict: DtcDriveVerdict): string {
  switch (verdict) {
    case 'stop':
      return t('Нельзя ехать — остановитесь');
    case 'caution':
      return t('Ехать аккуратно до СТО');
    case 'can_drive':
    default:
      return t('Можно продолжать движение');
  }
}

const EXACT_DTC_TEMPLATES: Record<string, RawDtcGuideTemplate> = {
  P0300: {
    urgency: 2,
    drive: 'caution',
    plain: () =>
      t(
        'В нескольких цилиндрах топливо воспламеняется с перебоями: мотор может подтраивать на холостых, терять тягу при разгоне и перегревать катализатор несгоревшим бензином.',
      ),
    advice: () =>
      t(
        'Если Check Engine горит ровно — доедьте спокойно без высоких оборотов и резких обгонов. Если лампа начала мигать — остановитесь и заглушите двигатель, чтобы не расплавить катализатор.',
      ),
    checks: () => [
      t('Свечи и катушки зажигания (состояние электродов, нагар, пробой изолятора)'),
      t('Подсос неучтённого воздуха во впуске и вакуумных шлангах (особенно при наличии P0171)'),
      t('Давление топлива в рампе и загрязнение топливных форсунок'),
    ],
  },
  P0171: {
    urgency: 1,
    drive: 'caution',
    plain: () =>
      t(
        'В двигатель поступает больше воздуха или меньше топлива, чем рассчитано — блок управления вынужден максимально обогащать смесь. Возможны провалы при разгоне и повышенная температура сгорания.',
      ),
    advice: () =>
      t(
        'Продолжать поездку можно в спокойном режиме без полной нагрузки и длительной езды на высоких оборотах. Запланируйте проверку впуска и топливоподачи в ближайшее время.',
      ),
    checks: () => [
      t('Гофра после фильтра, вакуумные трубки и клапан ВКГ (PCV) на подсос воздуха'),
      t('Датчик расхода воздуха (ДМРВ / MAF) и чистота его чувствительного элемента'),
      t('Давление бензонасоса, топливный фильтр и производительность форсунок'),
    ],
  },
  P0174: {
    urgency: 1,
    drive: 'caution',
    plain: () =>
      t(
        'Бедная топливная смесь по второму ряду цилиндров (Bank 2): слишком много лишнего воздуха или нехватка топлива. В паре с P0171 почти всегда указывает на общую причину до разделения коллектора.',
      ),
    advice: () =>
      t(
        'Ехать можно аккуратно, избегая тяжёлых нагрузок и резких ускорений, пока не устраните подсос воздуха или проблему с подачей топлива.',
      ),
    checks: () => [
      t('Герметичность впускного тракта и вакуумных соединений после ДМРВ'),
      t('Чистота датчика ДМРВ (MAF) и показания давления во впуске (MAP)'),
      t('Давление топлива в рампе и герметичность выпускного коллектора до лямбды'),
    ],
  },
  P0172: {
    urgency: 1,
    drive: 'caution',
    plain: () =>
      t(
        'Топливная смесь переобогащена: в цилиндры льётся слишком много бензина или поступает мало воздуха. Растёт расход топлива, свечи быстрее покрываются чёрным нагаром.',
      ),
    advice: () =>
      t(
        'Доехать до места или сервиса можно. Не затягивайте с проверкой: лишнее топливо смывает масло со стенок цилиндров и перегружает катализатор.',
      ),
    checks: () => [
      t('Воздушный фильтр и показания ДМРВ / датчика давления во впуске'),
      t('Зависший клапан продувки адсорбера (EVAP) или подтекающие форсунки'),
      t('Корректность датчика температуры ОЖ (если занижает — ЭБУ постоянно «греет» смесь)'),
    ],
  },
  P0175: {
    urgency: 1,
    drive: 'caution',
    plain: () =>
      t(
        'Богатая топливная смесь по второму ряду цилиндров (Bank 2): переизбыток топлива или недостаток воздуха, приводящий к повышенному расходу и риску закоксовки катализатора.',
      ),
    advice: () =>
      t(
        'Доехать до дома или СТО можно в обычном спокойном темпе без длительной езды на высоких оборотах.',
      ),
    checks: () => [
      t('Состояние воздушного фильтра и чистота ДМРВ (MAF)'),
      t('Герметичность топливных форсунок и давление регулятора топлива'),
      t('Корректность первого кислородного датчика (Bank 2 Sensor 1)'),
    ],
  },
  P0420: {
    urgency: 0,
    drive: 'can_drive',
    plain: () =>
      t(
        'Каталитический нейтрализатор очищает выхлоп хуже заложенной нормы (задний лямбда-зонд видит колебания, похожие на передний). На механическую работу мотора сама по себе ошибка не влияет, если соты не забиты.',
      ),
    advice: () =>
      t(
        'Движение можно продолжать в штатном режиме. Срочно на сервис нужно только если машина резко потеряла тягу и не набирает обороты — это признак забитого катализатора.',
      ),
    checks: () => [
      t('Подсос воздуха / негерметичность выхлопной системы около гофры и фланцев'),
      t('Сопутствующие ошибки по смеси (P0171/P0172) или пропускам (P0300) — сначала лечат их'),
      t('Показания первого и второго лямбда-зондов и противодавление/состояние сот катализатора'),
    ],
  },
  P0430: {
    urgency: 0,
    drive: 'can_drive',
    plain: () =>
      t(
        'Снижена эффективность катализатора по второму ряду цилиндров (Bank 2). Часто возникает после некачественного топлива или старения каталитического слоя.',
      ),
    advice: () =>
      t(
        'Ехать можно. Загляните на диагностику в плановом порядке, а при потере тяги проверьте пропускную способность выпуска.',
      ),
    checks: () => [
      t('Герметичность выпускного тракта перед вторым кислородным датчиком'),
      t('Работа второго лямбда-зонда и отсутствие пропусков зажигания'),
      t('Состояние сот катализатора эндоскопом при падении мощности'),
    ],
  },
  P0562: {
    urgency: 2,
    drive: 'caution',
    plain: () =>
      t(
        'Напряжение в бортовой сети опустилось ниже нормы при работе автомобиля: аккумулятор недозаряжается или теряет контакт, из-за чего электроника и блоки CAN могут отключаться.',
      ),
    advice: () =>
      t(
        'Выключите лишних потребителей (подогревы, обогрев стекол) и двигайтесь к сервису или месту стоянки: при разряде АКБ двигатель может заглохнуть в дороге.',
      ),
    checks: () => [
      t('Клеммы аккумулятора и массовые провода на кузов и двигатель'),
      t('Натяжение и целостность приводного ремня генератора'),
      t('Зарядное напряжение генератора под нагрузкой (должно быть ~13.8–14.5 В)'),
    ],
  },
  P0563: {
    urgency: 2,
    drive: 'caution',
    plain: () =>
      t(
        'Слишком высокое напряжение бортовой сети (перезаряд): реле-регулятор генератора подаёт избыточный ток, что опасно для электроники и вызывает выкипание АКБ.',
      ),
    advice: () =>
      t(
        'Ограничьте поездку коротким маршрутом до электрика; при напряжении выше 15.5–16 В лучше не ехать, чтобы не повредить блоки управления.',
      ),
    checks: () => [
      t('Реле-регулятор напряжения и щёточный узел генератора'),
      t('Окисление силовых клемм и провода контроля напряжения к ЭБУ'),
    ],
  },
  P0217: {
    urgency: 3,
    drive: 'stop',
    plain: () =>
      t(
        'Зафиксирован критический перегрев двигателя по температуре охлаждающей жидкости: дальнейшая езда грозит деформацией ГБЦ и задирами цилиндров.',
      ),
    advice: () =>
      t(
        'Немедленно съедьте на обочину и заглушите двигатель. Не открывайте крышку расширительного бачка на горячем моторе — можно обжечься паром.',
      ),
    checks: () => [
      t('Уровень антифриза (после остывания двигателя) и наличие течей под машиной'),
      t('Включение вентилятора радиатора и целостность приводного ремня помпы'),
      t('Открытие термостата (прогревается ли нижний патрубок радиатора)'),
    ],
  },
  P0218: {
    urgency: 3,
    drive: 'stop',
    plain: () =>
      t(
        'Перегрев рабочей жидкости автоматической коробки передач: масло теряет свойства, фрикционы и гидроблок испытывают ускоренный износ.',
      ),
    advice: () =>
      t(
        'Остановитесь в безопасном месте и дайте трансмиссии остыть на холостых или заглушив мотор. Буксировка прицепа и активный разгон запрещены.',
      ),
    checks: () => [
      t('Уровень и состояние масла ATF, а также чистота радиатора охлаждения АКПП'),
      t('Работа основного вентилятора охлаждения и отсутствие течи теплообменника'),
    ],
  },
  P0524: {
    urgency: 3,
    drive: 'stop',
    plain: () =>
      t(
        'Давление моторного масла упало ниже критического порога: детали двигателя работают в условиях масляного голодания.',
      ),
    advice: () =>
      t(
        'Немедленно остановитесь и заглушите двигатель! Продолжение движения даже несколько минут способно вывести мотор из строя.',
      ),
    checks: () => [
      t('Уровень масла по щупу и возможную течь фильтра, пробки или сальников'),
      t('Исправность датчика давления масла и масляного насоса (проверка манометром на СТО)'),
    ],
  },
  P0128: {
    urgency: 0,
    drive: 'can_drive',
    plain: () =>
      t(
        'Двигатель не набирает рабочую температуру за расчётное время — обычно из-за заклинившего в открытом положении термостата. Выше расход топлива и слабее греет печка.',
      ),
    advice: () =>
      t(
        'Движение разрешено, но мотор постоянно работает недогретым. Планово замените термостат и проверьте датчик ОЖ.',
      ),
    checks: () => [
      t('Работа термостата (не нагревается ли радиатор сразу вместе с мотором)'),
      t('Уровень антифриза и показания датчика температуры ОЖ на холодную'),
    ],
  },
  P0135: {
    urgency: 0,
    drive: 'can_drive',
    plain: () =>
      t(
        'Неисправна цепь подогрева первого кислородного датчика: после холодного пуска лямбда дольше выходит на рабочий режим, что чуть увеличивает расход на прогреве.',
      ),
    advice: () =>
      t(
        'Ехать можно без ограничений. Проверьте разъём датчика, предохранитель подогрева и сам элемент при ближайшем визите на СТО.',
      ),
    checks: () => [
      t('Разъём и проводка под днищем около первого лямбда-зонда'),
      t('Предохранитель подогрева кислородных датчиков и сопротивление нагревателя'),
    ],
  },
  P0335: {
    urgency: 2,
    drive: 'caution',
    plain: () =>
      t(
        'Сбой сигнала датчика положения коленвала: без него ЭБУ не видит точное вращение двигателя, из-за чего мотор может внезапно глохнуть или не заводиться.',
      ),
    advice: () =>
      t(
        'Добирайтесь до сервиса осторожно: существует риск остановки двигателя на ходу или отказа повторного запуска после глушения.',
      ),
    checks: () => [
      t('Разъём, жгут проводов датчика коленвала и чистота задающего диска'),
      t('Сопротивление датчика (ДПКВ) и питание 5/12 В'),
    ],
  },
  P0340: {
    urgency: 2,
    drive: 'caution',
    plain: () =>
      t(
        'Ошибка цепи датчика распредвала: нарушена синхронизация фаз газораспределения и впрыска, возможен затруднённый пуск и потеря динамики.',
      ),
    advice: () =>
      t(
        'Ехать можно аккуратно прямо на диагностику. Если появился посторонний стук цепи/ремня ГРМ — остановитесь и вызовите эвакуатор.',
      ),
    checks: () => [
      t('Разъём и проводка датчика распредвала (ДПРВ), уровень и чистота масла (клапан VVT)'),
      t('Состояние ремня/цепи ГРМ и меток фаз газораспределения'),
    ],
  },
  P0016: {
    urgency: 2,
    drive: 'caution',
    plain: () =>
      t(
        'Рассинхронизация датчиков коленвала и распредвала: фазы ГРМ сместились либо растянулась цепь, либо подклинивает фазорегулятор.',
      ),
    advice: () =>
      t(
        'Двигайтесь плавно на СТО без высоких оборотов. При металлическом шелесте или троении лучше не рисковать проскоком цепи/ремня.',
      ),
    checks: () => [
      t('Состояние и растяжение цепи / ремня ГРМ и натяжителя'),
      t('Клапан управления фазами (VVT / Vanos) и давление/чистота моторного масла'),
    ],
  },
  P0442: {
    urgency: 0,
    drive: 'can_drive',
    plain: () =>
      t(
        'Обнаружена небольшая негерметичность системы улавливания паров бензина (EVAP). На безопасность и ресурс двигателя практически не влияет.',
      ),
    advice: () =>
      t(
        'Можно спокойно ехать дальше. Первым делом проверьте, плотно ли закручена крышка бензобака.',
      ),
    checks: () => [
      t('Уплотнительное кольцо и защёлка крышки топливного бака'),
      t('Шланги адсорбера и клапан продувки паров топлива под капотом'),
    ],
  },
  P0455: {
    urgency: 0,
    drive: 'can_drive',
    plain: () =>
      t(
        'Большая утечка в системе паров топлива (EVAP) — чаще всего просто забыта или неплотно закручена пробка бензобака.',
      ),
    advice: () =>
      t(
        'Ехать можно. Закрутите крышку бака до щелчков; если запах бензина сохраняется — проверьте магистрали адсорбера.',
      ),
    checks: () => [
      t('Крышка бензобака (затяжка до щелчка и состояние резинки)'),
      t('Патрубки и клапан вентиляции адсорбера'),
    ],
  },
  P0700: {
    urgency: 2,
    drive: 'caution',
    plain: () =>
      t(
        'Общий запрос неисправности от блока управления автоматической коробкой: АКПП может перейти в аварийный режим (фиксация одной передачи).',
      ),
    advice: () =>
      t(
        'Если коробка едет без сильных ударов и пробуксовок — спокойно доедьте до сервиса для чтения внутренних кодов блока TCM.',
      ),
    checks: () => [
      t('Считать внутренние коды блока управления АКПП (TCM)'),
      t('Уровень масла в коробке, проводка и разъёмы селектора/соленоидов'),
    ],
  },
  U0100: {
    urgency: 2,
    drive: 'caution',
    plain: () =>
      t(
        'Один из блоков автомобиля потерял связь по шине CAN с блоком управления двигателем (ECM). Часто случается при просадке напряжения или окислении разъёмов.',
      ),
    advice: () =>
      t(
        'Если двигатель работает ровно и приборы не гаснут — аккуратно доедьте на проверку. Если мотор заглох или появились сбои ABS/ЭУР — остановитесь.',
      ),
    checks: () => [
      t('Заряд АКБ, клеммы и силовые предохранители питания ЭБУ'),
      t('Жгут и разъёмы витой пары CAN-шины на предмет влаги и окислов'),
    ],
  },
  U0121: {
    urgency: 2,
    drive: 'caution',
    plain: () =>
      t(
        'Нет связи с блоком ABS по шине CAN: антиблокировочная система и стабилизация ESP временно отключены, обычные гидравлические тормоза остаются.',
      ),
    advice: () =>
      t(
        'Увеличьте дистанцию и тормозите заранее, особенно на скользкой дороге: ABS и ESP сейчас не страхуют колёса от блокировки.',
      ),
    checks: () => [
      t('Предохранители блока ABS/ESP и напряжение бортсети'),
      t('Главный разъём гидроблока ABS на влагу и окисление'),
    ],
  },
};

function resolveSmartGuideTemplate(code: string): { template: RawDtcGuideTemplate; isExact: boolean } {
  if (EXACT_DTC_TEMPLATES[code]) {
    return { template: EXACT_DTC_TEMPLATES[code], isExact: true };
  }

  // Cylinder-specific misfires P0301..P0312
  const cylMatch = /^P03(0[1-9]|1[0-2])$/.exec(code);
  if (cylMatch) {
    const cylNum = Number.parseInt(cylMatch[1], 10);
    return {
      isExact: true,
      template: {
        urgency: 2,
        drive: 'caution',
        plain: () =>
          t(
            'Несгорание топлива именно в {}-м цилиндре: мотор работает неровно и вибрирует, а несгоревший бензин перегревает катализатор.',
            cylNum,
          ),
        advice: () =>
          t(
            'Доедьте спокойно на небольших оборотах. Если лампа Check Engine заморгала — остановитесь, чтобы сохранить катализатор.',
          ),
        checks: () => [
          t('Свеча и катушка зажигания {}-го цилиндра (удобно поменять катушку местами с соседним цилиндром)', cylNum),
          t('Топливная форсунка {}-го цилиндра и её разъём', cylNum),
          t('Компрессия в {}-м цилиндре, если свеча и катушка исправны', cylNum),
        ],
      },
    };
  }

  // Ignition coil circuit P0351..P0358
  const coilMatch = /^P035([1-8])$/.exec(code);
  if (coilMatch) {
    const cylNum = coilMatch[1];
    return {
      isExact: true,
      template: {
        urgency: 2,
        drive: 'caution',
        plain: () =>
          t(
            'Обрыв или короткое замыкание в цепи управления катушкой зажигания цилиндра {}: цилиндр полностью выключен из работы.',
            cylNum,
          ),
        advice: () =>
          t(
            'Движение допустимо только на короткую дистанцию без нагрузки: мотор сильно вибрирует, катализатор перегружается.',
          ),
        checks: () => [
          t('Разъём и провода катушки цилиндра {} на перелом и окисление', cylNum),
          t('Замена катушки зажигания цилиндра {}', cylNum),
        ],
      },
    };
  }

  // Fuel injector circuit P0201..P0208
  const injMatch = /^P020([1-8])$/.exec(code);
  if (injMatch) {
    const cylNum = injMatch[1];
    return {
      isExact: true,
      template: {
        urgency: 2,
        drive: 'caution',
        plain: () =>
          t(
            'Нарушена электрическая цепь форсунки цилиндра {}: топливо не впрыскивается или подаётся с перебоями, цилиндр не тянет.',
            cylNum,
          ),
        advice: () =>
          t(
            'Доехать до сервиса можно осторожно на малых нагрузках; избегайте резких обгонов.',
          ),
        checks: () => [
          t('Фишка и жгут проводки форсунки цилиндра {}', cylNum),
          t('Сопротивление обмотки форсунки и управляющий импульс от ЭБУ', cylNum),
        ],
      },
    };
  }

  // Oil pressure family P0520..P0523
  if (/^P052[0-3]$/.test(code)) {
    return {
      isExact: true,
      template: {
        urgency: 3,
        drive: 'stop',
        plain: () =>
          t(
            'Неисправность датчика или критически низкий сигнал давления масла: ЭБУ не может гарантировать нормальную смазку двигателя.',
          ),
        advice: () =>
          t(
            'Остановитесь и проверьте уровень масла на щупе. Если масло ушло или горит красная маслёнка — не заводите мотор.',
          ),
        checks: () => [
          t('Уровень масла в картере и герметичность масляного фильтра'),
          t('Разъём, проводка и сам датчик давления масла'),
        ],
      },
    };
  }

  // EVAP family P0440..P0459
  if (/^P04[4-5]\d$/.test(code)) {
    return {
      isExact: false,
      template: {
        urgency: 0,
        drive: 'can_drive',
        plain: () =>
          t(
            'Неисправность в системе улавливания паров топлива (EVAP): пары бензина не герметично отводятся в адсорбер, но двигатель работает безопасно.',
          ),
        advice: () =>
          t(
            'Продолжать движение можно без ограничений. Проверьте крышку бака и клапан адсорбера в свободное время.',
          ),
        checks: () => [
          t('Плотность затяжки и уплотнитель крышки бензобака'),
          t('Клапан продувки адсорбера и резиновые трубки EVAP'),
        ],
      },
    };
  }

  // ABS wheel speed sensors C0035..C0050
  if (/^C00(35|40|45|50)$/.test(code) || code[0] === 'C') {
    const [, fallbackAdvice] = dtcUrgency(code);
    return {
      isExact: /^C00(35|40|45|50)$/.test(code),
      template: {
        urgency: 2,
        drive: 'caution',
        plain: () =>
          t(
            'Сбой датчика или исполнительного узла шасси (ABS / ESP): электронные помощники торможения и курсовой устойчивости могут отключиться.',
          ),
        advice: () => fallbackAdvice,
        checks: () => [
          t('Проводка и разъём датчика скорости в колёсной арке (часто перетирается или закисает)'),
          t('Загрязнение магнитного кольца подшипника ступицы и давление в шинах'),
        ],
      },
    };
  }

  if (code[0] === 'B') {
    return {
      isExact: false,
      template: {
        urgency: 1,
        drive: 'caution',
        plain: () =>
          t(
            'Ошибка кузовной электроники или систем безопасности (подушки, преднатяжители, климат, свет). На работу двигателя обычно не влияет.',
          ),
        advice: () =>
          t(
            'Ехать можно, но если горит значок подушек безопасности (Airbag/SRS) — при ДТП они могут не раскрыться. Запланируйте диагностику.',
          ),
        checks: () => [
          t('Разъёмы под передними сиденьями (частая причина по подушкам/ремням)'),
          t('Состояние аккумулятора и предохранителей салонного блока'),
        ],
      },
    };
  }

  if (code[0] === 'U') {
    return {
      isExact: false,
      template: {
        urgency: 1,
        drive: 'caution',
        plain: () =>
          t(
            'Потеря или искажение пакетов между электронными блоками по цифровой шине CAN — часто следствие слабого аккумулятора или окисленного разъёма.',
          ),
        advice: () =>
          t(
            'Если машина едет штатно и тормоза с рулём работают нормально — доедьте спокойно на проверку электрики и напряжения АКБ.',
          ),
        checks: () => [
          t('Напряжение АКБ (ниже 12.2 В блоки CAN часто выдают ошибки связи)'),
          t('Надёжность массы на кузове и разъёмов проблемного блока'),
        ],
      },
    };
  }

  // Intelligent SAE P-code group fallback
  const [fallbackUrg, fallbackAdvice] = dtcUrgency(code);
  const urg: 0 | 1 | 2 | 3 =
    fallbackUrg === 3 ? 3 : fallbackUrg === 2 ? 2 : fallbackUrg === 0 ? 0 : 1;
  const drive: DtcDriveVerdict = urg >= 3 ? 'stop' : urg === 0 ? 'can_drive' : 'caution';

  let plainText = () =>
    t(
      'Электронный блок управления зафиксировал отклонение параметра от заводской нормы по данному узлу. Точную проверку выполняют по живым показателям и стоп-кадру.',
    );
  let checksFn = () => [
    t('Проверьте целостность разъёма и проводки соответствующего датчика'),
    t('Сравните живые показания датчиков и стоп-кадр (Mode 02) во вкладке «Датчики»'),
  ];

  if (/^P0[1-2]/.test(code)) {
    plainText = () =>
      t(
        'Ошибка в контуре подачи топлива или измерения воздуха (ДМРВ, ДАД, лямбда, температура ОЖ/воздуха): возможен повышенный расход или потеря тяги.',
      );
    checksFn = () => [
      t('Состояние воздушного фильтра, герметичность впуска и разъёмы датчиков'),
      t('Топливные коррекции STFT/LTFT и температуру ОЖ в разделе «Датчики»'),
    ];
  } else if (/^P07/.test(code)) {
    plainText = () =>
      t(
        'Неисправность трансмиссии (АКПП/вариатор/робот): коробка может переключаться с рывками или ограничить выбор передач.',
      );
    checksFn = () => [
      t('Уровень и температура трансмиссионного масла'),
      t('Разъём на корпусе коробки и коды блока управления TCM'),
    ];
  }

  return {
    isExact: false,
    template: {
      urgency: urg,
      drive,
      plain: plainText,
      advice: () => fallbackAdvice,
      checks: checksFn,
    },
  };
}

export function getDtcDetailedGuide(rawCode: string): DtcDetailedGuide {
  const code = rawCode.trim().toUpperCase();
  const { template, isExact } = resolveSmartGuideTemplate(code);
  return {
    code,
    title: dtcText(code),
    subsystem: dtcSubsystem(code),
    urgencyLevel: template.urgency,
    urgencyLabel: t(URGENCY_LABELS[template.urgency]),
    driveVerdict: template.drive,
    driveVerdictLabel: verdictLabel(template.drive),
    plainExplanation: template.plain(),
    drivingAdvice: template.advice(),
    whatToCheck: template.checks(),
    isExactMatch: isExact,
  };
}

export function analyzeDtcSet(
  rawCodes: string[],
  liveValues?: Record<string, number | null>,
): DtcBundleAnalysis {
  const uniqueCodes = Array.from(
    new Set(rawCodes.map((c) => c.trim().toUpperCase()).filter(Boolean)),
  );
  const guides = uniqueCodes.map((c) => getDtcDetailedGuide(c));

  let worstUrgency: 0 | 1 | 2 | 3 = 0;
  let driveVerdict: DtcDriveVerdict = 'can_drive';
  for (const g of guides) {
    if (g.urgencyLevel > worstUrgency) worstUrgency = g.urgencyLevel;
    if (g.driveVerdict === 'stop') {
      driveVerdict = 'stop';
    } else if (g.driveVerdict === 'caution' && driveVerdict !== 'stop') {
      driveVerdict = 'caution';
    }
  }

  const correlatedFindings: DtcCorrelatedFinding[] = [];
  const hasAny = (re: RegExp) => uniqueCodes.some((c) => re.test(c));
  const findAll = (re: RegExp) => uniqueCodes.filter((c) => re.test(c));

  const misfireCodes = findAll(/^P03(0\d|1[0-2])$/);
  const leanCodes = findAll(/^P017[14]$/);
  const richCodes = findAll(/^P017[25]$/);
  const catCodes = findAll(/^P04[23]0$/);
  const canCommCodes = findAll(/^U0\d{3}$/);

  if (misfireCodes.length > 0 && leanCodes.length > 0) {
    const pairCodes = [...leanCodes, ...misfireCodes];
    correlatedFindings.push({
      id: 'lean-misfire',
      codes: pairCodes,
      title: t('Общая причина: бедная смесь вызывает пропуски зажигания'),
      explanation: t(
        'Когда в цилиндры попадает лишний воздух или мало бензина ({}), смесь горит плохо и появляются пропуски ({}). Не спешите менять свечи и катушки — начните с проверки подсоса воздуха и давления топлива.',
        leanCodes.join(', '),
        misfireCodes.join(', '),
      ),
      priorityCheck: t('Проверка впуска дымогенератором/осмотром и замер ДМРВ / давления в рампе'),
    });
  }

  if (misfireCodes.length > 0 && catCodes.length > 0) {
    correlatedFindings.push({
      id: 'misfire-cat',
      codes: [...misfireCodes, ...catCodes],
      title: t('Пропуски зажигания перегружают катализатор'),
      explanation: t(
        'Несгоревшее топливо из-за пропусков ({}) догорает в катализаторе и снижает его эффективность ({}). Сначала устраните пропуски, иначе новый катализатор тоже пострадает.',
        misfireCodes.join(', '),
        catCodes.join(', '),
      ),
      priorityCheck: t('Устранить пропуски зажигания до замены катализатора'),
    });
  }

  if (leanCodes.includes('P0171') && leanCodes.includes('P0174')) {
    correlatedFindings.push({
      id: 'both-banks-lean',
      codes: ['P0171', 'P0174'],
      title: t('Обеднение сразу в обоих рядах цилиндров'),
      explanation: t(
        'Обе половины двигателя жалуются на нехватку топлива — причина почти точно общая: подсос после воздушного фильтра, грязный ДМРВ или падение давления бензонасоса.',
      ),
      priorityCheck: t('Общий впускной патрубок, ДМРВ (MAF) и давление топлива'),
    });
  }

  if (richCodes.length > 0 && misfireCodes.length > 0) {
    correlatedFindings.push({
      id: 'rich-misfire',
      codes: [...richCodes, ...misfireCodes],
      title: t('Переобогащение смеси и пропуски зажигания'),
      explanation: t(
        'Избыток топлива ({}) заливает свечи и вызывает пропуски ({}) — возможна текущая форсунка или неисправный клапан адсорбера.',
        richCodes.join(', '),
        misfireCodes.join(', '),
      ),
      priorityCheck: t('Проверить герметичность форсунок, свечи на нагар и клапан EVAP'),
    });
  }

  if (hasAny(/^P0562$/) && canCommCodes.length > 0) {
    correlatedFindings.push({
      id: 'low-volt-can',
      codes: ['P0562', ...canCommCodes],
      title: t('Сбои связи CAN вызваны просадкой напряжения'),
      explanation: t(
        'При падении напряжения бортсети (P0562) блоки управления теряют связь друг с другом ({}). После восстановления заряда АКБ и клемм ошибки связи обычно уходят.',
        canCommCodes.join(', '),
      ),
      priorityCheck: t('Заряд АКБ, генератор и клеммы массы'),
    });
  }

  let liveCorroboration: string | null = null;
  if (liveValues) {
    const ltft = liveValues.ltft;
    const stft = liveValues.stft;
    const volt = liveValues.volt;
    const tmp = liveValues.tmp;
    if (
      (leanCodes.length > 0 || richCodes.length > 0) &&
      typeof ltft === 'number' &&
      Number.isFinite(ltft) &&
      Math.abs(ltft) >= 7
    ) {
      const stftText =
        typeof stft === 'number' && Number.isFinite(stft)
          ? `, STFT ${stft > 0 ? '+' : ''}${stft.toFixed(1)}%`
          : '';
      liveCorroboration = t(
        'Живые параметры подтверждают отклонение смеси: LTFT {}{}%{}',
        ltft > 0 ? '+' : '',
        ltft.toFixed(1),
        stftText,
      );
    } else if (
      (hasAny(/^P0562$/) || canCommCodes.length > 0) &&
      typeof volt === 'number' &&
      Number.isFinite(volt) &&
      volt < 12.6
    ) {
      liveCorroboration = t('Сейчас бортсеть просела до {} В — проверьте питание и зарядку', volt.toFixed(1));
    } else if (
      hasAny(/^P0217$/) &&
      typeof tmp === 'number' &&
      Number.isFinite(tmp) &&
      tmp >= 98
    ) {
      liveCorroboration = t('Текущая температура ОЖ повышена: {} °C', Math.round(tmp));
    }
  }

  const label = verdictLabel(driveVerdict);
  const headline =
    uniqueCodes.length === 0
      ? t('Активных кодов неисправности нет')
      : correlatedFindings.length > 0
        ? correlatedFindings[0].title
        : guides.length === 1
          ? `${guides[0].code} — ${guides[0].title}`
          : label;

  const summary =
    uniqueCodes.length === 0
      ? t('Все системы ЭБУ в норме.')
      : correlatedFindings.length > 0
        ? correlatedFindings[0].explanation
        : guides[0].drivingAdvice;

  return {
    codes: uniqueCodes,
    worstUrgency,
    driveVerdict,
    driveVerdictLabel: label,
    headline,
    summary,
    correlatedFindings,
    liveCorroboration,
    guides,
  };
}

/* ============================================================================
   Early Parameter Drift Detection (pre-Check Engine / pre-threshold)
   ============================================================================ */

export type DriftChannelKey = 'voltage' | 'coolant' | 'oil' | 'fuelTrim' | 'oilp';

export interface TelemetryDriftFinding {
  id: string;
  channel: DriftChannelKey;
  severity: 'warn' | 'crit';
  label: string;
  currentText: string;
  deltaText: string;
  slopeText: string;
  title: string;
  detail: string;
  actionHint: string;
  suppressedByHardThreshold: boolean;
}

export interface DriftChannelSnapshot {
  channel: DriftChannelKey;
  label: string;
  available: boolean;
  currentFormatted: string;
  deltaFormatted: string;
  direction: 'stable' | 'rising' | 'falling';
  status: 'ok' | 'warn' | 'crit' | 'threshold';
  statusText: string;
  detail: string;
  sampleCount: number;
}

export interface TelemetryDriftReport {
  findings: TelemetryDriftFinding[];
  activeFindings: TelemetryDriftFinding[];
  channels: DriftChannelSnapshot[];
}

export function appendDriftSample(
  history: Record<string, ObdDriftSample[]> | undefined,
  key: string,
  value: number,
  nowMs: number,
  minIntervalMs = 5_000,
  maxPoints = 120,
): ObdDriftSample[] {
  const existing = history?.[key] ?? [];
  if (!Number.isFinite(value)) return existing;
  if (existing.length === 0) {
    return [{ t: nowMs, v: value }];
  }
  const last = existing[existing.length - 1];
  if (nowMs - last.t < minIntervalMs) {
    // Update the latest bucket in-place if within interval so recent sudden spikes aren't missed
    const updated = [...existing];
    updated[updated.length - 1] = { t: last.t, v: value };
    return updated;
  }
  return [...existing, { t: nowMs, v: value }].slice(-maxPoints);
}

function normalizeSamples(
  timed: ObdDriftSample[] | undefined,
  rawSeries: number[] | undefined,
  fallbackIntervalMs = 1500,
): ObdDriftSample[] {
  if (timed && timed.length >= 2) {
    return timed.filter((p) => Number.isFinite(p.t) && Number.isFinite(p.v));
  }
  if (!rawSeries || rawSeries.length === 0) return [];
  const valid = rawSeries.filter((v) => Number.isFinite(v));
  const now = Date.now();
  return valid.map((v, idx) => ({
    t: now - (valid.length - 1 - idx) * fallbackIntervalMs,
    v,
  }));
}

function linearSlopePerMin(points: ObdDriftSample[]): number {
  if (points.length < 2) return 0;
  const t0 = points[0].t;
  let sumX = 0;
  let sumY = 0;
  let sumXX = 0;
  let sumXY = 0;
  const n = points.length;
  for (const pt of points) {
    const x = (pt.t - t0) / 60_000;
    const y = pt.v;
    sumX += x;
    sumY += y;
    sumXX += x * x;
    sumXY += x * y;
  }
  const denom = n * sumXX - sumX * sumX;
  if (Math.abs(denom) < 1e-6) return 0;
  return (n * sumXY - sumX * sumY) / denom;
}

function isMonotonicTrend(values: number[], direction: 'up' | 'down'): boolean {
  if (values.length < 4) return false;
  let matchingSteps = 0;
  let oppositeSteps = 0;
  for (let i = 1; i < values.length; i += 1) {
    const diff = values[i] - values[i - 1];
    if (direction === 'down') {
      if (diff <= -0.02) matchingSteps += 1;
      else if (diff >= 0.04) oppositeSteps += 1;
    } else {
      if (diff >= 0.2) matchingSteps += 1;
      else if (diff <= -0.4) oppositeSteps += 1;
    }
  }
  return matchingSteps >= Math.max(2, Math.floor((values.length - 1) * 0.55)) && oppositeSteps === 0;
}

export function analyzeTelemetryDrift(input: {
  values: Record<string, number | null | undefined>;
  history?: Record<string, number[]>;
  driftHistory?: Record<string, ObdDriftSample[]>;
  thresholds?: SafetySettings['obdThresholds'];
  alertsEnabled?: boolean;
  tempUnit?: TempUnit;
}): TelemetryDriftReport {
  const {
    values,
    history,
    driftHistory,
    thresholds = DEFAULT_OBD_THRESHOLDS,
    alertsEnabled = true,
    tempUnit = 'c',
  } = input;

  const tUnit = tempUnitLabel(tempUnit);
  const rpm = values.rpm ?? null;
  const engineRunning = rpm === null || !Number.isFinite(rpm) ? true : rpm >= 550;

  const findings: TelemetryDriftFinding[] = [];
  const channels: DriftChannelSnapshot[] = [];

  // 1. Battery / Alternator Voltage Drift
  {
    const voltSamples = normalizeSamples(driftHistory?.volt, history?.volt);
    const curVolt =
      values.volt !== null && values.volt !== undefined && Number.isFinite(values.volt)
        ? values.volt
        : voltSamples.length > 0
          ? voltSamples[voltSamples.length - 1].v
          : null;
    const hardVoltLvl = evaluateObdMetricLevel('voltage', curVolt, thresholds, alertsEnabled);
    const hardActive = hardVoltLvl !== 'ok';

    if (curVolt === null) {
      channels.push({
        channel: 'voltage',
        label: t('Бортсеть 12V'),
        available: false,
        currentFormatted: '—',
        deltaFormatted: '—',
        direction: 'stable',
        status: 'ok',
        statusText: t('Ожидание'),
        detail: t('Нет данных напряжения'),
        sampleCount: 0,
      });
    } else {
      const recent = voltSamples.slice(-16);
      const baselinePeak =
        voltSamples.length >= 4
          ? Math.max(...voltSamples.slice(0, Math.max(2, Math.floor(voltSamples.length * 0.6))).map((p) => p.v))
          : curVolt;
      const dropFromPeak = baselinePeak - curVolt;
      const slope = linearSlopePerMin(recent);
      const recentValues = recent.map((p) => p.v);
      const steadyDrop = isMonotonicTrend(recentValues, 'down');

      const runningAlternatorSag =
        engineRunning &&
        voltSamples.length >= 5 &&
        ((dropFromPeak >= 0.55 && curVolt < 13.6) ||
          (steadyDrop && curVolt < 13.5 && dropFromPeak >= 0.35) ||
          (slope <= -0.22 && curVolt < 13.6 && dropFromPeak >= 0.4));

      const lowWarnThr = thresholds.voltage.lowWarn ?? 12.6;
      const parkedBatteryDrain =
        !engineRunning &&
        voltSamples.length >= 5 &&
        dropFromPeak >= 0.25 &&
        curVolt <= Math.max(12.75, lowWarnThr + 0.15);

      const overchargeCreep =
        engineRunning &&
        voltSamples.length >= 5 &&
        curVolt >= 14.75 &&
        curVolt - Math.min(...voltSamples.map((p) => p.v)) >= 0.45 &&
        slope >= 0.15;

      const deltaVal = voltSamples.length >= 2 ? curVolt - voltSamples[0].v : 0;
      const deltaFmt =
        Math.abs(deltaVal) < 0.05
          ? t('{} В', '0.0')
          : `${deltaVal > 0 ? '+' : '−'}${t('{} В', Math.abs(deltaVal).toFixed(1))}`;

      if (alertsEnabled && (runningAlternatorSag || parkedBatteryDrain || overchargeCreep)) {
        const sev: 'warn' | 'crit' =
          (runningAlternatorSag && curVolt <= 12.9) || (parkedBatteryDrain && curVolt <= 12.05)
            ? 'crit'
            : 'warn';
        const title = overchargeCreep
          ? t('Рост напряжения к перезаряду: {} В', curVolt.toFixed(1))
          : parkedBatteryDrain
            ? t('Быстрый разряд АКБ на стоянке: {} В', curVolt.toFixed(1))
            : t('Просадка бортсети / генератора: {} В', curVolt.toFixed(1));
        const detail = overchargeCreep
          ? t(
              'Напряжение растёт до верхнего порога ({} В) — возможен сбой регулятора генератора.',
              thresholds.voltage.warn.toFixed(1),
            )
          : t(
              'Снижение на {} В (от {} до {} В) ещё до тревожного порога и ошибки P0562.',
              dropFromPeak.toFixed(1),
              baselinePeak.toFixed(1),
              curVolt.toFixed(1),
            );
        const actionHint = overchargeCreep
          ? t('Проверьте регулятор напряжения генератора и клеммы')
          : parkedBatteryDrain
            ? t('Запустите двигатель или выключите потребители, чтобы не посадить АКБ')
            : t('Проверьте ремень генератора, щётки и клеммы АКБ заранее');

        findings.push({
          id: 'drift-voltage',
          channel: 'voltage',
          severity: sev,
          label: t('Бортсеть 12V'),
          currentText: t('{} В', curVolt.toFixed(1)),
          deltaText: t('−{} В', dropFromPeak.toFixed(1)),
          slopeText: t('{}{} В/мин', slope > 0 ? '+' : '', slope.toFixed(2)),
          title,
          detail,
          actionHint,
          suppressedByHardThreshold: hardActive,
        });

        channels.push({
          channel: 'voltage',
          label: t('Бортсеть 12V'),
          available: true,
          currentFormatted: t('{} В', curVolt.toFixed(1)),
          deltaFormatted: deltaFmt,
          direction: overchargeCreep ? 'rising' : 'falling',
          status: hardActive ? 'threshold' : sev,
          statusText: hardActive
            ? t('Порог')
            : overchargeCreep
              ? t('Рост')
              : t('Просадка'),
          detail: `${detail} ${actionHint}.`,
          sampleCount: voltSamples.length,
        });
      } else {
        channels.push({
          channel: 'voltage',
          label: t('Бортсеть 12V'),
          available: true,
          currentFormatted: t('{} В', curVolt.toFixed(1)),
          deltaFormatted: deltaFmt,
          direction: deltaVal <= -0.2 ? 'falling' : deltaVal >= 0.2 ? 'rising' : 'stable',
          status: hardActive ? 'threshold' : 'ok',
          statusText: hardActive ? t('Порог') : t('Стабильно'),
          detail: hardActive
            ? t('Превышен заданный порог напряжения')
            : t('Заряд стабилен без просадок'),
          sampleCount: voltSamples.length,
        });
      }
    }
  }

  // 2. Engine Coolant Thermal Drift (guarded against normal cold-start warmup!)
  {
    const tmpSamples = normalizeSamples(driftHistory?.tmp, history?.tmp);
    const curTmp =
      values.tmp !== null && values.tmp !== undefined && Number.isFinite(values.tmp)
        ? values.tmp
        : tmpSamples.length > 0
          ? tmpSamples[tmpSamples.length - 1].v
          : null;
    const hardCoolLvl = evaluateObdMetricLevel('coolant', curTmp, thresholds, alertsEnabled);
    const hardActive = hardCoolLvl !== 'ok';

    if (curTmp === null) {
      channels.push({
        channel: 'coolant',
        label: t('Температура ОЖ'),
        available: false,
        currentFormatted: '—',
        deltaFormatted: '—',
        direction: 'stable',
        status: 'ok',
        statusText: t('Ожидание'),
        detail: t('Нет данных датчика ОЖ'),
        sampleCount: 0,
      });
    } else {
      // Only examine samples once coolant has entered/exceeded warm post-thermostat band (>= 86°C)
      const warmWindow = tmpSamples.filter((p) => p.v >= 86).slice(-20);
      const warmBaseline = warmWindow.length > 0 ? Math.min(...warmWindow.map((p) => p.v)) : curTmp;
      const warmRise = curTmp - warmBaseline;
      const slope = warmWindow.length >= 4 ? linearSlopePerMin(warmWindow) : 0;
      const steadyRise = isMonotonicTrend(warmWindow.map((p) => p.v), 'up');

      const isPostWarmupCreep =
        curTmp >= 93 &&
        warmWindow.length >= 5 &&
        ((warmRise >= 4 && (steadyRise || slope >= 0.8)) ||
          (curTmp >= Math.min(96, thresholds.coolant.warn - 3) && warmRise >= 3 && slope >= 0.5));

      const dispCur = Math.round(convTemp(curTmp, tempUnit));
      const dispDeltaNum = Math.round(convTemp(curTmp, tempUnit) - convTemp(warmBaseline, tempUnit));
      const deltaFmt =
        warmWindow.length < 2
          ? t('Прогрев')
          : curTmp < 90
            ? t('Штатно')
            : `${dispDeltaNum >= 0 ? '+' : '−'}${Math.abs(dispDeltaNum)} ${tUnit}`;

      if (alertsEnabled && isPostWarmupCreep) {
        const warnThr = thresholds.coolant.warn;
        const sev: 'warn' | 'crit' = curTmp >= warnThr - 2 ? 'crit' : 'warn';
        const title = t('Рост температуры ОЖ: {}{}', dispCur, tUnit);
        const detail = t(
          'После прогрева температура выросла на +{}°C (до {}°C), приближаясь к порогу {}°C ещё до перегрева P0217.',
          Math.round(warmRise),
          Math.round(curTmp),
          warnThr,
        );
        const actionHint = t('Включите печку на максимум при росте и проверьте вентилятор, антифриз и радиатор');

        findings.push({
          id: 'drift-coolant',
          channel: 'coolant',
          severity: sev,
          label: t('Температура ОЖ'),
          currentText: `${dispCur} ${tUnit}`,
          deltaText: `+${Math.round(warmRise)}°C`,
          slopeText: t('+{} °C/мин', slope.toFixed(1)),
          title,
          detail,
          actionHint,
          suppressedByHardThreshold: hardActive,
        });

        channels.push({
          channel: 'coolant',
          label: t('Температура ОЖ'),
          available: true,
          currentFormatted: `${dispCur} ${tUnit}`,
          deltaFormatted: `+${Math.round(warmRise)}°C`,
          direction: 'rising',
          status: hardActive ? 'threshold' : sev,
          statusText: hardActive ? t('Порог') : t('Рост'),
          detail: `${detail} ${actionHint}.`,
          sampleCount: tmpSamples.length,
        });
      } else {
        channels.push({
          channel: 'coolant',
          label: t('Температура ОЖ'),
          available: true,
          currentFormatted: `${dispCur} ${tUnit}`,
          deltaFormatted: deltaFmt,
          direction: curTmp < 88 && tmpSamples.length >= 2 && curTmp > tmpSamples[0].v + 2 ? 'rising' : 'stable',
          status: hardActive ? 'threshold' : 'ok',
          statusText: hardActive
            ? t('Порог')
            : curTmp < 70
              ? t('Прогрев')
              : t('Стабильно'),
          detail: hardActive
            ? t('Температура превысила заданный порог')
            : curTmp < 70
              ? t('Штатный прогрев двигателя')
              : t('Тепловой режим в пределах нормы'),
          sampleCount: tmpSamples.length,
        });
      }
    }
  }

  // 3. Engine Oil Thermal Drift
  {
    const oilSamples = normalizeSamples(driftHistory?.oil, history?.oil);
    const curOil =
      values.oil !== null && values.oil !== undefined && Number.isFinite(values.oil)
        ? values.oil
        : oilSamples.length > 0
          ? oilSamples[oilSamples.length - 1].v
          : null;
    const hardOilLvl = evaluateObdMetricLevel('oil', curOil, thresholds, alertsEnabled);
    const hardActive = hardOilLvl !== 'ok';

    if (curOil !== null) {
      const hotWindow = oilSamples.filter((p) => p.v >= 96).slice(-20);
      const baseHot = hotWindow.length > 0 ? Math.min(...hotWindow.map((p) => p.v)) : curOil;
      const rise = curOil - baseHot;
      const slope = hotWindow.length >= 4 ? linearSlopePerMin(hotWindow) : 0;
      const dispCur = Math.round(convTemp(curOil, tempUnit));
      const driftActive =
        alertsEnabled &&
        curOil >= 108 &&
        hotWindow.length >= 5 &&
        rise >= 6 &&
        (isMonotonicTrend(hotWindow.map((p) => p.v), 'up') || slope >= 0.8);

      if (driftActive) {
        const title = t('Растёт температура масла: {}{}', dispCur, tUnit);
        const detail = t(
          'Масло нагрелось на +{}°C выше стабильного уровня — следите за нагрузкой.',
          Math.round(rise),
        );
        const actionHint = t('Снизьте нагрузку и проверьте уровень масла и охлаждение');
        findings.push({
          id: 'drift-oil',
          channel: 'oil',
          severity: curOil >= thresholds.oil.warn - 3 ? 'crit' : 'warn',
          label: t('Моторное масло'),
          currentText: `${dispCur} ${tUnit}`,
          deltaText: `+${Math.round(rise)}°C`,
          slopeText: t('+{} °C/мин', slope.toFixed(1)),
          title,
          detail,
          actionHint,
          suppressedByHardThreshold: hardActive,
        });
      }

      channels.push({
        channel: 'oil',
        label: t('Моторное масло'),
        available: true,
        currentFormatted: `${dispCur} ${tUnit}`,
        deltaFormatted: hotWindow.length >= 2 ? `+${Math.max(0, Math.round(rise))}°C` : t('Норма'),
        direction: driftActive ? 'rising' : 'stable',
        status: hardActive ? 'threshold' : driftActive ? 'warn' : 'ok',
        statusText: hardActive ? t('Порог') : driftActive ? t('Рост') : t('Стабильно'),
        detail: driftActive
          ? t('Повышенный нагрев масла под нагрузкой')
          : t('Температура масла стабильна'),
        sampleCount: oilSamples.length,
      });
    }
  }

  // 4. Fuel Trim Drift (LTFT / combined trim approaching P0171/P0172)
  {
    const ltftSamples = normalizeSamples(driftHistory?.ltft, history?.ltft);
    const curLtft =
      values.ltft !== null && values.ltft !== undefined && Number.isFinite(values.ltft)
        ? values.ltft
        : ltftSamples.length > 0
          ? ltftSamples[ltftSamples.length - 1].v
          : null;
    const curStft =
      values.stft !== null && values.stft !== undefined && Number.isFinite(values.stft)
        ? values.stft
        : null;

    if (curLtft !== null) {
      const hardLtftLvl = evaluateObdMetricLevel('ltft', curLtft, thresholds, alertsEnabled);
      const hardActive = hardLtftLvl !== 'ok';
      const combined = curLtft + (curStft ?? 0);
      const isLeanDrift =
        curLtft >= 7.0 && curLtft < thresholds.ltft.warn && (ltftSamples.length >= 4 || Math.abs(combined) >= 12);
      const isRichDrift =
        curLtft <= -7.0 && Math.abs(curLtft) < thresholds.ltft.warn && (ltftSamples.length >= 4 || Math.abs(combined) >= 12);
      const driftActive = alertsEnabled && (isLeanDrift || isRichDrift);

      if (driftActive) {
        const lean = isLeanDrift;
        const title = lean
          ? t('Смещение смеси к обеднению: +{}%', curLtft.toFixed(1))
          : t('Смещение смеси к обогащению: {}%', curLtft.toFixed(1));
        const detail = lean
          ? t('ЭБУ уже добавляет топливо (LTFT), хотя ошибка P0171 ещё не загорелась.')
          : t('ЭБУ урезает подачу топлива (LTFT), приближаясь к ошибке P0172.');
        const actionHint = lean
          ? t('Проверьте герметичность впуска и ДМРВ заранее')
          : t('Проверьте воздушный фильтр, форсунки и EVAP');
        findings.push({
          id: 'drift-fueltrim',
          channel: 'fuelTrim',
          severity: 'warn',
          label: t('Топливная смесь (LTFT)'),
          currentText: `${curLtft > 0 ? '+' : ''}${curLtft.toFixed(1)}%`,
          deltaText: curStft !== null ? `STFT ${curStft > 0 ? '+' : ''}${curStft.toFixed(1)}%` : 'LTFT',
          slopeText: '',
          title,
          detail,
          actionHint,
          suppressedByHardThreshold: hardActive,
        });
      }

      channels.push({
        channel: 'fuelTrim',
        label: t('Топливная смесь (LTFT)'),
        available: true,
        currentFormatted: `${curLtft > 0 ? '+' : ''}${curLtft.toFixed(1)}%`,
        deltaFormatted:
          curStft !== null ? `STFT ${curStft > 0 ? '+' : ''}${curStft.toFixed(1)}%` : '—',
        direction: curLtft >= 5 ? 'rising' : curLtft <= -5 ? 'falling' : 'stable',
        status: hardActive ? 'threshold' : driftActive ? 'warn' : 'ok',
        statusText: hardActive ? t('Порог') : driftActive ? t('Дрейф') : t('Стабильно'),
        detail: driftActive
          ? t('Топливная коррекция сместилась к порогу ошибки смеси')
          : t('Коррекция смеси в рабочем диапазоне'),
        sampleCount: ltftSamples.length,
      });
    }
  }

  // 5. Oil Pressure Drift under RPM load (above 1.15 bar hard threshold)
  {
    const oilpSamples = normalizeSamples(driftHistory?.oilp, history?.oilp);
    const curOilp =
      values.oilp !== null && values.oilp !== undefined && Number.isFinite(values.oilp)
        ? values.oilp
        : oilpSamples.length > 0
          ? oilpSamples[oilpSamples.length - 1].v
          : null;

    if (curOilp !== null) {
      const hardLowOilp = alertsEnabled && rpm !== null && rpm > 1200 && curOilp < 1.15;
      const peakOilp = oilpSamples.length >= 4 ? Math.max(...oilpSamples.map((p) => p.v)) : curOilp;
      const dropOilp = peakOilp - curOilp;
      const driftActive =
        alertsEnabled &&
        !hardLowOilp &&
        rpm !== null &&
        rpm >= 1400 &&
        oilpSamples.length >= 5 &&
        curOilp < 1.8 &&
        dropOilp >= 0.45 &&
        isMonotonicTrend(oilpSamples.slice(-12).map((p) => p.v), 'down');

      if (driftActive) {
        const title = t('Снижение давления масла: {} бар', curOilp.toFixed(2));
        const detail = t(
          'Давление на оборотах просело на −{} бар до критического порога 1.15 бар.',
          dropOilp.toFixed(2),
        );
        const actionHint = t('Проверьте уровень масла по щупу и его вязкость/фильтр');
        findings.push({
          id: 'drift-oilp',
          channel: 'oilp',
          severity: 'warn',
          label: t('Давление масла'),
          currentText: t('{} бар', curOilp.toFixed(2)),
          deltaText: t('−{} бар', dropOilp.toFixed(2)),
          slopeText: '',
          title,
          detail,
          actionHint,
          suppressedByHardThreshold: hardLowOilp,
        });
      }

      channels.push({
        channel: 'oilp',
        label: t('Давление масла'),
        available: true,
        currentFormatted: t('{} бар', curOilp.toFixed(2)),
        deltaFormatted: dropOilp >= 0.2 ? `−${dropOilp.toFixed(2)}` : t('Норма'),
        direction: driftActive ? 'falling' : 'stable',
        status: hardLowOilp ? 'threshold' : driftActive ? 'warn' : 'ok',
        statusText: hardLowOilp ? t('Порог') : driftActive ? t('Просадка') : t('Стабильно'),
        detail: driftActive
          ? t('Тенденция к падению давления масла')
          : t('Давление масла в норме'),
        sampleCount: oilpSamples.length,
      });
    }
  }

  return {
    findings,
    activeFindings: findings.filter((f) => !f.suppressedByHardThreshold),
    channels,
  };
}
