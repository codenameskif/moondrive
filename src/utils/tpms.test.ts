import { describe, expect, it } from 'vitest';
import { EMPTY_TELEMETRY } from '../data/defaults';
import type { CarTelemetry } from '../types/launcher';
import {
  extractTpmsFromObdPids,
  formatTpmsValue,
  getTireSeverity,
  getWorstTireSeverity,
  hasTpmsReadings,
  parseBleTpmsPayload,
} from './tpms';

function makeTelemetry(overrides?: Partial<CarTelemetry['tiresBar']>): CarTelemetry {
  return {
    ...EMPTY_TELEMETRY,
    tiresBar: {
      ...EMPTY_TELEMETRY.tiresBar,
      ...overrides,
    },
  };
}

describe('tpms utilities', () => {
  it('detects whether valid TPMS readings are present', () => {
    expect(hasTpmsReadings(EMPTY_TELEMETRY)).toBe(false);
    expect(
      hasTpmsReadings(
        makeTelemetry({
          fl: { bar: 0, tempC: null },
        }),
      ),
    ).toBe(false);
    expect(
      hasTpmsReadings(
        makeTelemetry({
          rr: { bar: 2.1, tempC: 24 },
        }),
      ),
    ).toBe(true);
  });

  it('formats pressure in bar and psi', () => {
    expect(formatTpmsValue(null, 'bar')).toBe('—');
    expect(formatTpmsValue(2.24, 'bar')).toBe('2.2');
    expect(formatTpmsValue(2.2, 'psi')).toBe('32');
  });

  it('evaluates per-tire and worst severity thresholds', () => {
    expect(getTireSeverity(2.2)).toBe('normal');
    expect(getTireSeverity(1.85)).toBe('warn');
    expect(getTireSeverity(3.3)).toBe('warn');
    expect(getTireSeverity(1.5)).toBe('crit');
    expect(getTireSeverity(3.7)).toBe('crit');

    const warnTelemetry = makeTelemetry({
      fl: { bar: 2.2, tempC: 25 },
      fr: { bar: 2.25, tempC: 25 },
      rl: { bar: 2.15, tempC: 24 },
      rr: { bar: 1.85, tempC: 23 },
    });
    expect(getWorstTireSeverity(warnTelemetry)).toBe('warn');
  });

  it('extracts TPMS readings from OBD PID maps (bar and kPa)', () => {
    const parsed = extractTpmsFromObdPids({
      tpms_fl: 2.2,
      tpms_fr: 230, // kPa -> 2.3 bar
      tire_rl: 2.1,
      tpms_rr: 1.8,
      tpms_fl_t: 27,
    });
    expect(parsed).toEqual({
      fl: { bar: 2.2, tempC: 27 },
      fr: { bar: 2.3, tempC: null },
      rl: { bar: 2.1, tempC: null },
      rr: { bar: 1.8, tempC: null },
    });

    expect(extractTpmsFromObdPids({ spd: 60, rpm: 2000 })).toBeNull();
  });

  it('parses BLE TPMS JSON, key-value text, 4-byte, and 16-byte frames', () => {
    expect(
      parseBleTpmsPayload(new Uint8Array(), '{"fl":2.2,"fr":{"bar":2.3,"tempC":29}}'),
    ).toEqual({
      fl: { bar: 2.2, tempC: null },
      fr: { bar: 2.3, tempC: 29 },
    });

    expect(parseBleTpmsPayload(new Uint8Array(), 'FL:2.2, FR=225, RL:2.1, RR:1.9')).toEqual({
      fl: { bar: 2.2, tempC: null },
      fr: { bar: 2.25, tempC: null },
      rl: { bar: 2.1, tempC: null },
      rr: { bar: 1.9, tempC: null },
    });

    expect(parseBleTpmsPayload(new Uint8Array([22, 23, 21, 19]))).toEqual({
      fl: { bar: 2.2, tempC: null },
      fr: { bar: 2.3, tempC: null },
      rl: { bar: 2.1, tempC: null },
      rr: { bar: 1.9, tempC: null },
    });

    // 16-byte aftermarket BLE sensor packet: index 0x81 (FR), pressure 230000 Pa*1 (kPa*1000=230000 -> 2.3 bar), temp 28°C
    const pkt16 = new Uint8Array(16);
    pkt16[0] = 0x81;
    const pVal = 230000;
    pkt16[8] = pVal & 0xff;
    pkt16[9] = (pVal >> 8) & 0xff;
    pkt16[10] = (pVal >> 16) & 0xff;
    pkt16[11] = (pVal >> 24) & 0xff;
    pkt16[12] = 28;
    expect(parseBleTpmsPayload(pkt16)).toEqual({
      fr: { bar: 2.3, tempC: 28 },
    });
  });
});
