import { describe, expect, it } from 'vitest';
import { DEFAULT_OBD_THRESHOLDS, EMPTY_TELEMETRY } from '../data/defaults';
import { collectDetectedProblems } from './driverBriefing';
import { createInitialObdState, Elm327DemoEmulator } from './obdDiagnostics';
import {
  analyzeDtcSet,
  analyzeTelemetryDrift,
  appendDriftSample,
  getDtcDetailedGuide,
} from './obdSmartDiagnostics';

describe('Smart OBD-II DTC explainer & bundle correlation', () => {
  it('provides detailed plain-language guides for P0300, P0171, critical stop codes, and fallbacks', () => {
    const p0300 = getDtcDetailedGuide('P0300');
    expect(p0300.isExactMatch).toBe(true);
    expect(p0300.driveVerdict).toBe('caution');
    expect(p0300.urgencyLevel).toBe(2);
    expect(p0300.plainExplanation).toMatch(/цилиндр/i);
    expect(p0300.drivingAdvice).toMatch(/мигать/i);
    expect(p0300.whatToCheck.length).toBeGreaterThanOrEqual(3);

    const p0171 = getDtcDetailedGuide('P0171');
    expect(p0171.isExactMatch).toBe(true);
    expect(p0171.driveVerdict).toBe('caution');
    expect(p0171.plainExplanation).toMatch(/воздуха|топлива/i);
    expect(p0171.whatToCheck.some((s) => /ДМРВ|MAF/i.test(s))).toBe(true);

    const p0217 = getDtcDetailedGuide('P0217');
    expect(p0217.driveVerdict).toBe('stop');
    expect(p0217.urgencyLevel).toBe(3);

    const p0304 = getDtcDetailedGuide('P0304');
    expect(p0304.isExactMatch).toBe(true);
    expect(p0304.title).toMatch(/4/);
    expect(p0304.plainExplanation).toMatch(/4/);

    const unknown = getDtcDetailedGuide('p0499');
    expect(unknown.code).toBe('P0499');
    expect(unknown.isExactMatch).toBe(false);
    expect(unknown.whatToCheck.length).toBeGreaterThanOrEqual(2);

    expect(getDtcDetailedGuide('C0035').subsystem).toBe('Шасси / ABS / ESP');
    expect(getDtcDetailedGuide('U0100').driveVerdict).toBe('caution');
    expect(getDtcDetailedGuide('B0001').urgencyLevel).toBe(1);
    expect(getDtcDetailedGuide('B0001').driveVerdict).toBe('caution');
  });

  it('correlates P0300 + P0171 into lean-misfire root cause and adds live LTFT corroboration', () => {
    const bundle = analyzeDtcSet(['P0300', 'P0171'], { ltft: 14.2, stft: 5.5 });
    expect(bundle.codes).toEqual(['P0300', 'P0171']);
    expect(bundle.driveVerdict).toBe('caution');
    expect(bundle.correlatedFindings.some((f) => f.id === 'lean-misfire')).toBe(true);
    expect(bundle.liveCorroboration).toMatch(/LTFT \+14\.2%/);

    const withStop = analyzeDtcSet(['P0171', 'P0217']);
    expect(withStop.driveVerdict).toBe('stop');
    expect(withStop.worstUrgency).toBe(3);
  });
});

describe('Early OBD-II telemetry drift detection (pre-Check Engine)', () => {
  it('does NOT trigger coolant drift during normal cold-start warm-up', () => {
    const now = Date.now();
    const history = [52, 58, 65, 72, 80, 87].map((v, i) => ({ t: now - (5 - i) * 15_000, v }));
    const report = analyzeTelemetryDrift({
      values: { tmp: 87, volt: 14.1, rpm: 1400 },
      driftHistory: { tmp: history },
      thresholds: DEFAULT_OBD_THRESHOLDS,
      alertsEnabled: true,
    });
    expect(report.activeFindings.some((f) => f.channel === 'coolant')).toBe(false);
  });

  it('detects post-warmup coolant rise before hitting the 100°C threshold', () => {
    const now = Date.now();
    const history = [89, 91, 93, 95, 97, 98.2].map((v, i) => ({ t: now - (5 - i) * 30_000, v }));
    const report = analyzeTelemetryDrift({
      values: { tmp: 98.2, volt: 14.1, rpm: 2100 },
      driftHistory: { tmp: history },
      thresholds: DEFAULT_OBD_THRESHOLDS,
      alertsEnabled: true,
    });
    const finding = report.activeFindings.find((f) => f.channel === 'coolant');
    expect(finding).toBeDefined();
    expect(finding!.suppressedByHardThreshold).toBe(false);
    expect(finding!.title).toMatch(/98/);
  });

  it('detects alternator voltage sag while driving and battery drain while parked before 12.6V', () => {
    const now = Date.now();
    const sagHistory = [14.2, 13.95, 13.7, 13.45, 13.25, 13.1].map((v, i) => ({
      t: now - (5 - i) * 20_000,
      v,
    }));
    const sagReport = analyzeTelemetryDrift({
      values: { volt: 13.1, rpm: 1900 },
      driftHistory: { volt: sagHistory },
      thresholds: DEFAULT_OBD_THRESHOLDS,
      alertsEnabled: true,
    });
    const sagFinding = sagReport.activeFindings.find((f) => f.channel === 'voltage');
    expect(sagFinding).toBeDefined();
    expect(sagFinding!.title).toMatch(/генератор|бортсет/i);

    const parkedHistory = [13.0, 12.92, 12.84, 12.75, 12.66].map((v, i) => ({
      t: now - (4 - i) * 25_000,
      v,
    }));
    const parkedReport = analyzeTelemetryDrift({
      values: { volt: 12.66, rpm: 0 },
      driftHistory: { volt: parkedHistory },
      thresholds: DEFAULT_OBD_THRESHOLDS,
      alertsEnabled: true,
    });
    const parkedFinding = parkedReport.activeFindings.find((f) => f.channel === 'voltage');
    expect(parkedFinding).toBeDefined();
    expect(parkedFinding!.title).toMatch(/разряд АКБ/i);
  });

  it('suppresses drift duplicate when hard threshold is already active', () => {
    const now = Date.now();
    const sagHistory = [14.0, 13.6, 13.1, 12.7, 12.3].map((v, i) => ({
      t: now - (4 - i) * 20_000,
      v,
    }));
    const report = analyzeTelemetryDrift({
      values: { volt: 12.3, rpm: 1600 },
      driftHistory: { volt: sagHistory },
      thresholds: DEFAULT_OBD_THRESHOLDS,
      alertsEnabled: true,
    });
    expect(report.findings.some((f) => f.channel === 'voltage' && f.suppressedByHardThreshold)).toBe(true);
    expect(report.activeFindings.some((f) => f.channel === 'voltage')).toBe(false);
  });

  it('integrates smart DTC highlights and early drift alerts into collectDetectedProblems', () => {
    const now = Date.now();
    const obdState = createInitialObdState();
    obdState.mil = { on: true, n: 2 };
    obdState.dtc = { st: ['P0300', 'P0171'], pe: [], pm: [], at: now };
    obdState.values = { rpm: 1800, volt: 13.1, tmp: 90, ltft: 14.5 };
    obdState.driftHistory = {
      volt: [14.2, 13.9, 13.6, 13.3, 13.1].map((v, i) => ({ t: now - (4 - i) * 20_000, v })),
    };

    const problems = collectDetectedProblems({
      telemetry: {
        ...EMPTY_TELEMETRY,
        speedKmh: 60,
        rpm: 1800,
        coolantTempC: 90,
        voltage12v: 13.1,
        outsideTempC: 10,
        fuelLevelPct: 60,
        tripKm: 12,
        tripFuelLiters: 1.1,
        avgSpeedKmh: 45,
        driveMinutes: 15,
        odometerKm: 50000,
        tiresBar: {
          fl: { bar: 2.2, tempC: 25 },
          fr: { bar: 2.2, tempC: 25 },
          rl: { bar: 2.2, tempC: 25 },
          rr: { bar: 2.2, tempC: 25 },
        },
        doorsLocked: true,
        trunkOpen: false,
        headlightsOn: true,
      },
      canStatus: {
        connected: true,
        source: 'demo-emu',
        adapterName: 'ELM327',
        protocol: 'CAN',
        baudRate: null,
        dtcCount: 2,
        dtcCodes: ['P0300', 'P0171'],
        lastFrameAt: now,
        error: null,
      },
      obdState,
      weather: null,
    });

    const ecuProblem = problems.find((p) => p.id === 'ecu-dtc');
    expect(ecuProblem).toBeDefined();
    expect(ecuProblem!.telemetryTab).toBe('dtc');
    expect(ecuProblem!.highlights?.length).toBe(2);
    expect(ecuProblem!.detail).toMatch(/бедная смесь|LTFT/i);

    const voltDrift = problems.find((p) => p.id === 'drift-voltage');
    expect(voltDrift).toBeDefined();
    expect(voltDrift!.telemetryTab).toBe('live');
  });

  it('supports appendDriftSample throttling and Elm327DemoEmulator drift scenarios', () => {
    let buf = appendDriftSample({}, 'volt', 14.1, 1000, 5000, 5);
    buf = appendDriftSample({ volt: buf }, 'volt', 14.0, 2000, 5000, 5);
    expect(buf).toEqual([{ t: 1000, v: 14.0 }]);
    buf = appendDriftSample({ volt: buf }, 'volt', 13.5, 7000, 5000, 5);
    expect(buf).toEqual([
      { t: 1000, v: 14.0 },
      { t: 7000, v: 13.5 },
    ]);

    const emu = new Elm327DemoEmulator();
    emu.setScenario('coolant-rise');
    let lastTmp = 0;
    for (let i = 0; i < 20; i += 1) {
      lastTmp = emu.sampleValues().tmp;
    }
    expect(lastTmp).toBeGreaterThanOrEqual(93);

    emu.setScenario('voltage-drop');
    let lastVolt = 14.2;
    for (let i = 0; i < 20; i += 1) {
      lastVolt = emu.sampleValues().volt;
    }
    expect(lastVolt).toBeLessThanOrEqual(13.2);
  });
});
