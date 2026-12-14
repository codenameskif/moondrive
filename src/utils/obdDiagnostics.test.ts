import { describe, expect, it } from 'vitest';
import { DEFAULT_CUSTOM_PID_PRESETS } from '../data/settingsCatalog';
import {
  Elm327DemoEmulator,
  OBD_PIDS,
  OBD_PID_BY_KEY,
  dtcSubsystem,
  dtcText,
  dtcUrgency,
  evalPidFormula,
  extractCustomPidBytes,
  isAllowedObdRawCommand,
  normalizeObdRawCommand,
  obBytes,
  obCode,
  obMsgs,
  parseDtcService,
  parseMilAndReadiness,
  parseObdHexBytes,
  parseVinFromRaw,
} from './obdDiagnostics';
import {
  BoundedLruSet,
  ENGINE_WARMUP_TARGET_C,
  buildEngineReadySlide,
  buildEngineWarmupSlide,
  computeWarmupBaseTempC,
  computeWarmupPercent,
} from './driverBriefing';
import { formatCardinalDirection, formatCodeCountRu, pluralRu } from './units';
import { setLanguage, t } from './i18n';

describe('OBD-II hex and PID parsers', () => {
  it('parses byte arrays and Mode 01 PID payloads from ELM327 responses', () => {
    expect(obBytes('410C1AF8')).toEqual([0x41, 0x0c, 0x1a, 0xf8]);

    const rpmBytes = parseObdHexBytes('41 0C 1A F8 \r\n>', '410C');
    expect(rpmBytes).toEqual([0x1a, 0xf8]);
    expect(OBD_PID_BY_KEY.rpm.f!(rpmBytes!)).toBe(1726);

    const speedBytes = parseObdHexBytes('41 0D 5A>', '410D');
    expect(OBD_PID_BY_KEY.spd.f!(speedBytes!)).toBe(90);

    const coolantBytes = parseObdHexBytes('41 05 82>', '4105');
    expect(OBD_PID_BY_KEY.tmp.f!(coolantBytes!)).toBe(90);

    const stftBytes = parseObdHexBytes('41 06 78>', '4106');
    expect(Number(OBD_PID_BY_KEY.stft.f!(stftBytes!).toFixed(2))).toBe(-6.25);

    const odoBytes = parseObdHexBytes('41 A6 00 07 5C E8>', '41A6');
    expect(OBD_PID_BY_KEY.odo.f!(odoBytes!)).toBe(48253.6);
  });

  it('returns null when ELM327 reports error, timeout, or missing PID prefix', () => {
    expect(parseObdHexBytes('NO DATA\r\n>', '410C')).toBeNull();
    expect(parseObdHexBytes('CAN ERROR\r\n>', '410C')).toBeNull();
    expect(parseObdHexBytes('TIMEOUT', '410C')).toBeNull();
    expect(parseObdHexBytes('41 0D 32>', '410C')).toBeNull();
  });

  it('evaluates custom PID formulas safely and rejects partial or malformed expressions', () => {
    expect(evalPidFormula('(A*256+B)*0.01', [0x01, 0x90])).toBe(4);
    expect(evalPidFormula('A-40', [130])).toBe(90);
    expect(Number((evalPidFormula('A*100/255', [128]) ?? 0).toFixed(1))).toBe(50.2);
    expect(evalPidFormula('-A+10', [15])).toBe(-5);
    expect(evalPidFormula('.5*A', [20])).toBe(10);

    // Reject division by zero, trailing tokens, unclosed parens, and malformed numbers
    expect(evalPidFormula('A/0', [10])).toBeNull();
    expect(evalPidFormula('   ', [10])).toBeNull();
    expect(evalPidFormula('alert(1)', [1])).toBeNull();
    expect(evalPidFormula('A-40x', [90])).toBeNull();
    expect(evalPidFormula('(A+1', [10])).toBeNull();
    expect(evalPidFormula('(A+1))', [10])).toBeNull();
    expect(evalPidFormula('()', [10])).toBeNull();
    expect(evalPidFormula('1..2', [10])).toBeNull();
    expect(evalPidFormula('process.exit(1)', [10])).toBeNull();
  });

  it('extracts custom UDS Mode 21/22 PID bytes and multi-frame ISO-TP VIN', () => {
    const udsBytes = extractCustomPidBytes('62 14 70 01 45 >', '221470');
    expect(udsBytes).toEqual([0x01, 0x45]);
    expect(evalPidFormula('(A*256+B)*0.01', udsBytes!)).toBe(3.25);

    const mode21Bytes = extractCustomPidBytes('61 10 A0 A2 9B 87>', '2110');
    expect(mode21Bytes).toEqual([0xa0, 0xa2, 0x9b, 0x87]);

    const vinRaw = '014\r0: 49 02 01 57 56 57\r1: 5A 5A 5A 31 4B 5A 41\r2: 4D 36 39 33 39 31 33';
    expect(parseVinFromRaw(vinRaw)).toBe('WVWZZZ1KZAM693913');
    expect(parseVinFromRaw('NO DATA')).toBe('');
  });

  it('validates and evaluates all DEFAULT_CUSTOM_PID_PRESETS end-to-end', () => {
    const emu = new Elm327DemoEmulator();
    expect(DEFAULT_CUSTOM_PID_PRESETS.length).toBeGreaterThanOrEqual(5);

    for (const preset of DEFAULT_CUSTOM_PID_PRESETS) {
      if (preset.header) {
        expect(isAllowedObdRawCommand(`ATSH${preset.header}`)).toBe(true);
      }
      expect(isAllowedObdRawCommand(preset.cmd)).toBe(true);

      const raw = emu.execCommand(preset.cmd);
      const bytes = extractCustomPidBytes(raw, preset.cmd);
      expect(bytes).not.toBeNull();
      expect(bytes!.length).toBeGreaterThan(0);

      const val = evalPidFormula(preset.formula, bytes!);
      expect(val).not.toBeNull();
      expect(Number.isFinite(val)).toBe(true);
      expect(val!).toBeGreaterThanOrEqual(0);
      expect(val!).toBeLessThanOrEqual(preset.max);
    }
  });
});

describe('OBD-II DTC and MIL/readiness parsers', () => {
  it('decodes P/C/B/U fault codes from 2-byte hex words', () => {
    expect(obCode('0300')).toBe('P0300');
    expect(obCode('0171')).toBe('P0171');
    expect(obCode('4035')).toBe('C0035');
    expect(obCode('8001')).toBe('B0001');
    expect(obCode('C100')).toBe('U0100');
    expect(obCode('2015')).toBe('P2015');
  });

  it('parses CAN and legacy K-Line DTC responses across Modes 03, 07, 0A', () => {
    expect(parseDtcService('43 02 03 00 01 71 >', '43', true)).toEqual(['P0300', 'P0171']);
    expect(parseDtcService('43 00 >', '43', true)).toEqual([]);

    const multiFrameDtc = '00A\r0: 43 03 03 00 01 71\r1: C1 00 00 00 00 00';
    expect(parseDtcService(multiFrameDtc, '43', true)).toEqual(['P0300', 'P0171', 'U0100']);

    expect(parseDtcService('47 03 01 00 00 00 00\r47 03 01 40 35 00 00', '47', false)).toEqual([
      'P0301',
      'C0035',
    ]);

    expect(parseDtcService('4A 01 80 01', '4A', null)).toEqual(['B0001']);
  });

  it('reconstructs ISO-TP multi-line frames via obMsgs', () => {
    const frames = obMsgs('7E8\r0: 49 02 01 57 56\r1: 57 5A 5A 5A\r41 0D 40');
    expect(frames).toEqual(['4902015756575A5A5A', '410D40']);
  });

  it('parses MIL status and spark/diesel readiness monitors from 4101', () => {
    const spark = parseMilAndReadiness('41 01 82 07 E5 00 >');
    expect(spark).not.toBeNull();
    expect(spark!.mil).toEqual({ on: true, n: 2 });
    expect(spark!.readiness.diesel).toBe(false);
    expect(spark!.readiness.items.some((i) => i.name === 'Катализатор' && i.ready === true)).toBe(true);
    expect(spark!.readiness.items.some((i) => i.name === 'Пропуски зажигания' && i.ready === true)).toBe(true);

    const diesel = parseMilAndReadiness('41 01 00 19 41 41 >');
    expect(diesel).not.toBeNull();
    expect(diesel!.mil).toEqual({ on: false, n: 0 });
    expect(diesel!.readiness.diesel).toBe(true);
    expect(diesel!.readiness.items.some((i) => i.name === 'Пропуски зажигания' && i.ready === false)).toBe(true);
    expect(diesel!.readiness.items.some((i) => i.name === 'Сажевый фильтр (DPF)' && i.ready === false)).toBe(true);

    expect(parseMilAndReadiness('NO DATA')).toBeNull();
    expect(parseMilAndReadiness('41 01 00')).toBeNull();
  });

  it('maps DTC descriptions, subsystems, and urgency levels', () => {
    expect(dtcSubsystem('P0300')).toBe('Двигатель / КПП');
    expect(dtcSubsystem('C0035')).toBe('Шасси / ABS / ESP');
    expect(dtcSubsystem('B0001')).toBe('Кузов / Безопасность');
    expect(dtcSubsystem('U0100')).toBe('Сеть CAN');
    expect(dtcText('P0300')).toMatch(/Пропуски зажигания/);
    expect(dtcUrgency('P0217')[0]).toBe(3);
    expect(dtcUrgency('P0455')[0]).toBe(0);
  });

  it('roundtrips with Elm327DemoEmulator', () => {
    const emu = new Elm327DemoEmulator();
    expect(parseDtcService(emu.execCommand('03'), '43', true)).toEqual(['P0300', 'P0171']);
    expect(parseVinFromRaw(emu.execCommand('0902'))).toBe('WVWZZZ1KZAM693913');
    const milBefore = parseMilAndReadiness(emu.execCommand('0101'));
    expect(milBefore?.mil.on).toBe(true);
    expect(milBefore?.mil.n).toBe(2);

    expect(emu.execCommand('04')).toBe('44');
    expect(parseDtcService(emu.execCommand('03'), '43', true)).toEqual([]);
  });
});

describe('sendObdRaw allowlist validation', () => {
  it('permits safe AT commands (including ATSH) and read/clear OBD/UDS services', () => {
    const allowed = [
      'ATZ',
      'at rv',
      'ATDP',
      'ATSH7E1',
      'ATSH7DF',
      'ATSH18DA10F1',
      'ATFCSH7E1',
      'ATFCSH7DF',
      'ATFCSH18DA10F1',
      'AT FC SH 7E0',
      '0100',
      '01 0C',
      '0123',
      '020200',
      '03',
      '04',
      '07',
      '0902',
      '0A',
      '190208',
      '2110',
      '221470',
      '221E1C',
      '220105',
    ];
    for (const cmd of allowed) {
      expect(isAllowedObdRawCommand(cmd)).toBe(true);
    }
    expect(normalizeObdRawCommand(' 01 0c ')).toBe('010C');
  });

  it('blocks control-char injection, ATPP/ATBR, and UDS write/reset modes', () => {
    const blocked = [
      '',
      '   ',
      'AT',
      '0100\r2701',
      'ATZ\rATD',
      '010C\nATPP00',
      'ATPP00',
      'ATBRD23',
      'ATBR1',
      'ATSH',
      'ATSH7E',
      'ATSHXYZ',
      'ATFCSH',
      'ATFCSH7E',
      'ATFCSHXYZ',
      '1003',
      '1101',
      '2701',
      '2EF190',
      '3101',
      '3D00',
      '8502',
      '01',
      '010C;ATZ',
    ];
    for (const cmd of blocked) {
      expect(isAllowedObdRawCommand(cmd)).toBe(false);
    }
  });
});

describe('Engine warm-up briefing calculations', () => {
  it('computes realistic baseline, clamped percentages, and briefing slides', () => {
    const baseCold = computeWarmupBaseTempC(10, 10);
    expect(baseCold).toBe(10);
    expect(computeWarmupPercent(10, baseCold)).toBe(0);
    expect(computeWarmupPercent(40, baseCold)).toBe(50);
    expect(computeWarmupPercent(ENGINE_WARMUP_TARGET_C, baseCold)).toBe(100);
    expect(computeWarmupPercent(95, baseCold)).toBe(100);

    const baseWarmStart = computeWarmupBaseTempC(62, -3);
    expect(baseWarmStart).toBe(-3);
    const warmupSlide = buildEngineWarmupSlide(62, baseWarmStart, 'c');
    expect(warmupSlide.id).toBe('warmup');
    expect(warmupSlide.title).toBe('Прогрев двигателя · 62°C');
    expect(warmupSlide.progressPct).toBe(89);

    const readySlide = buildEngineReadySlide(70, 'c');
    expect(readySlide.title).toBe('Можно ехать');
    expect(readySlide.level).toBe('ok');
  });
});

describe('Cardinal direction formatter', () => {
  it('maps compass headings across all 8 cardinal directions and wrap-around boundaries', () => {
    expect(formatCardinalDirection(0)).toBe('N');
    expect(formatCardinalDirection(22)).toBe('N');
    expect(formatCardinalDirection(23)).toBe('NE');
    expect(formatCardinalDirection(45)).toBe('NE');
    expect(formatCardinalDirection(90)).toBe('E');
    expect(formatCardinalDirection(135)).toBe('SE');
    expect(formatCardinalDirection(180)).toBe('S');
    expect(formatCardinalDirection(225)).toBe('SW');
    expect(formatCardinalDirection(270)).toBe('W');
    expect(formatCardinalDirection(315)).toBe('NW');
    expect(formatCardinalDirection(359)).toBe('N');
    expect(formatCardinalDirection(360)).toBe('N');
    expect(formatCardinalDirection(-45)).toBe('NW');
  });
});

describe('Russian pluralization helper', () => {
  it('formats code counts with proper Russian declensions', () => {
    expect(formatCodeCountRu(0)).toBe('0 кодов');
    expect(formatCodeCountRu(1)).toBe('1 код');
    expect(formatCodeCountRu(2)).toBe('2 кода');
    expect(formatCodeCountRu(3)).toBe('3 кода');
    expect(formatCodeCountRu(4)).toBe('4 кода');
    expect(formatCodeCountRu(5)).toBe('5 кодов');
    expect(formatCodeCountRu(10)).toBe('10 кодов');
    expect(formatCodeCountRu(11)).toBe('11 кодов');
    expect(formatCodeCountRu(12)).toBe('12 кодов');
    expect(formatCodeCountRu(14)).toBe('14 кодов');
    expect(formatCodeCountRu(21)).toBe('21 код');
    expect(formatCodeCountRu(22)).toBe('22 кода');
    expect(formatCodeCountRu(25)).toBe('25 кодов');
    expect(formatCodeCountRu(101)).toBe('101 код');
    expect(formatCodeCountRu(111)).toBe('111 кодов');
    expect(pluralRu(2, 'ошибка', 'ошибки', 'ошибок')).toBe('ошибки');
  });
});

describe('BoundedLruSet', () => {
  it('caps size at maxSize and evicts least recently used entries', () => {
    const cache = new BoundedLruSet<string>(3);
    cache.add('a').add('b').add('c');
    expect(cache.size).toBe(3);

    // Access 'a' to promote it as most recently used; 'b' becomes oldest
    expect(cache.has('a')).toBe(true);
    cache.add('d');
    expect(cache.size).toBe(3);
    expect(cache.has('b')).toBe(false);
    expect(cache.has('a')).toBe(true);
    expect(cache.has('c')).toBe(true);
    expect(cache.has('d')).toBe(true);

    const large = new BoundedLruSet<string>(100);
    for (let i = 0; i < 250; i++) {
      large.add(`ev-${i}`);
    }
    expect(large.size).toBe(100);
    expect(large.has('ev-0')).toBe(false);
    expect(large.has('ev-149')).toBe(false);
    expect(large.has('ev-150')).toBe(true);
    expect(large.has('ev-249')).toBe(true);
  });
});

describe('OBD_PIDS localization', () => {
  it('translates every OBD PID name and unit into English without Cyrillic leftovers', async () => {
    try {
      await setLanguage('en');
      for (const pid of OBD_PIDS) {
        const nameEn = t(pid.n);
        expect(nameEn).not.toMatch(/[А-Яа-яЁё]/);
        expect(nameEn).not.toBe(pid.n);
        if (pid.u) {
          const unitEn = t(pid.u);
          expect(unitEn).not.toMatch(/[А-Яа-яЁё]/);
        }
      }

      await setLanguage('kk');
      expect(t('Скорость (по ЭБУ)')).toBe('Жылдамдық (ЭБУ)');
      expect(t('Расход воздуха (ДМРВ)')).toBe('Ауа шығыны (MAF)');
      expect(t('Бортсеть')).toBe('Борт желісі');
    } finally {
      await setLanguage('ru');
    }
  });
});
