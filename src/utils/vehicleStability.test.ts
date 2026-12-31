// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, INITIAL_CAN_STATUS } from '../data/defaults';
import { createInitialObdState, parseVinFromRaw } from './obdDiagnostics';
import { errorCounter, isDiagnosticAdapter, reportSamples, resolveMonitorStatus } from './vehicleStability';
import { buildDiagnosticReportText, collectLiveHeadUnitDiagnosticBundle, buildAnrReportBundle } from './errorLog';
import { visiblePadding } from '../components/map/fitVisibleBounds';
import { collect, fresh } from './fuelComparison';

describe('Vehicle Stability', () => {
  it('recognizes diagnostic dongles without routing audio devices to OBD', () => {
    for (const name of ['IOS-Vlink', 'Vgate iCar', 'OBDII', 'ELM327 v2.3', 'vLinker MC+'])
      expect(isDiagnosticAdapter({ name, type: 'audio' })).toBe(true);
    for (const name of ['JBL Car', 'ELM Street', 'Canvas', 'Phone'])
      expect(isDiagnosticAdapter({ name, type: 'audio' })).toBe(false);
  });
  it('counts CAN errors, adapter errors and timeouts independently', () => {
    expect(errorCounter('CAN ERROR')).toBe('canErrors');
    expect(errorCounter('010C CAN ERROR')).toBe('canErrors');
    expect(errorCounter('OBD_TIMEOUT')).toBe('timeouts');
    expect(errorCounter('Таймаут ответа')).toBe('timeouts');
    expect(errorCounter('NOT_CONNECTED')).toBe('otherErrors');
  });
  it('retries the monitor once and preserves an unknown result on failure', async () => {
    const retry = vi.fn(async () => '410100070000');
    expect((await resolveMonitorStatus('CAN ERROR', () => true, retry))?.mil.on).toBe(false);
    expect(await resolveMonitorStatus('NO DATA', () => true, retry)).toBeNull();
    expect(await resolveMonitorStatus('TIMEOUT', () => false, retry)).toBeNull();
    expect((await resolveMonitorStatus('41018207E500', () => true, retry))?.mil.n).toBe(2);
    expect(retry).toHaveBeenCalledTimes(1);
    expect(await resolveMonitorStatus('CAN ERROR', () => true, async () => 'CAN ERROR')).toBeNull();
  });
  it('drops an in-flight retry if the adapter changes', async () => {
    let valid = true;
    expect(await resolveMonitorStatus('CAN ERROR', () => valid, async () => {
      valid = false;
      return '410100070000';
    })).toBeNull();
  });
  it('rejects incomplete and malformed vehicle identifiers', () => {
    expect(parseVinFromRaw('4902015756575A5A5A314B5A41')).toBe('');
    expect(parseVinFromRaw('0:490201575657\r2:5A5A5A314B5A41\r1:4D363933393133')).toBe('');
    expect(parseVinFromRaw('490201' + '49'.repeat(17))).toBe('');
  });
  it('distinguishes cold idle, warmed idle and samples from another interval', () => {
    const state = createInitialObdState();
    state.demo = false;
    state.lastSamples = { tmp: { t: 8000, v: 51 }, rpm: { t: 9000, v: 943 },
      spd: { t: 9000, v: 0 }, adv: { t: 9000, v: 9 }, stft: { t: 2000, v: 4 } };
    const c = fresh();
    expect(collect(c, state, 10000, 0)).toBe(false);
    state.lastSamples.tmp.v = 86;
    expect(collect(c, state, 10000, 0)).toBe(true);
    expect(c.after.rows[0]).toMatchObject({ rpm: 943, adv: 9 });
    expect(c.after.rows[0].stft).toBeUndefined();
    state.lastSamples.rpm.t = 13000;
    expect(collect(c, state, 13001, 0)).toBe(false);
    expect(reportSamples(state,true,13001).rpm.status).toBe('fresh');
    expect(reportSamples(state,false,13001).rpm.status).toBe('stale');
    expect(reportSamples(state,true,13001).maf.status).toBe('missing');
  });
  it('keeps map content visible after existing camera padding on both axes', () => {
    const wanted = { left: 420, right: 64, top: 68, bottom: 92 };
    for (const [w,h] of [[300,512],[400,847],[480,320],[180,105]]) {
      const p = visiblePadding(w,h,{ bottom: 60 }, wanted)!;
      expect(p.left + p.right).toBeLessThan(w);
      expect(p.top + p.bottom + 60).toBeLessThan(h);
    }
    expect(visiblePadding(1280,720,{},wanted)).toEqual(wanted);
    expect(visiblePadding(0,300,{},64)).toBeNull();
    expect(visiblePadding(160,90,{ top: 30, bottom: 60 },88)).toBeNull();
  });
  it('removes profile, VIN, contact and adapter identifiers from both formats without changing the original', () => {
    const vin = 'WVWZZZ1KZAM693913';
    const address = 'AA:BB:CC:DD:EE:FF';
    const phone = '+77015550100';
    const state = createInitialObdState();
    state.vin = vin;
    const hex = '4902015756575A5A5A314B5A414D363933393133';
    state.log = [{ t: 100, kind: 'rx', src: 'app', msg: hex }, { t: 101, kind: 'err', src: 'app', msg: 'CAN ERROR' }];
    state.lastSamples = { rpm: { t: Date.now(), v: 942 } };
    const input = {
      settings: { ...DEFAULT_SETTINGS, driverName: 'PRIVATE_DRIVER', vehicleName: 'PRIVATE_CAR',
        launcherLayout: { ...DEFAULT_SETTINGS.launcherLayout, pinnedContacts: { secret: { name: 'PRIVATE_CONTACT', phone } } } } as unknown as typeof DEFAULT_SETTINGS,
      obdState: state, canStatus: { ...INITIAL_CAN_STATUS, connected: true, lastAddress: address },
      systemEvents: [{ id: 'sample', timestamp: 123, category: 'watchdog', status: 'error' as const, code: 'SAMPLE',
        operation: 'check', level: 'warn' as const, message: address + ' ' + phone + ' ' + vin,
        details: { nested: [{ apiKey: 'MY_SECRET', address, contacts: ['PRIVATE_CONTACT'] }] } }],
    };
    const { bundleJson, reportText } = collectLiveHeadUnitDiagnosticBundle(input);
    for (const report of [buildDiagnosticReportText(input), reportText, JSON.stringify(bundleJson)]) {
      expect(report).toContain('CAN ERROR');
      expect(report).toContain('pidSamples');
      expect(report).toContain('942');
      for (const value of [vin, phone, address, hex, 'MY_SECRET', 'PRIVATE_DRIVER', 'PRIVATE_CAR', 'PRIVATE_CONTACT'])
        expect(report.includes(value)).toBe(false);
    }
    const anr = JSON.stringify(buildAnrReportBundle(input));
    for (const value of [address, phone, vin, 'PRIVATE_CONTACT', 'MY_SECRET']) expect(anr.includes(value)).toBe(false);
    expect(state.vin).toBe(vin);
    expect(input.canStatus.lastAddress).toBe(address);
  });
});
