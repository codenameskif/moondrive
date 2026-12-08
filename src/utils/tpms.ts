import type { CarTelemetry, TpmsUnit } from '../types/launcher';

export type TireCornerKey = 'fl' | 'fr' | 'rl' | 'rr';
export type TireSeverity = 'normal' | 'warn' | 'crit';

export function hasTpmsReadings(telemetry: CarTelemetry): boolean {
  const { fl, fr, rl, rr } = telemetry.tiresBar;
  return [fl.bar, fr.bar, rl.bar, rr.bar].some(
    (v) => v !== null && Number.isFinite(v) && v > 0,
  );
}

export function formatTpmsValue(bar: number | null, unit: TpmsUnit): string {
  if (bar === null || !Number.isFinite(bar)) return '—';
  if (unit === 'psi') {
    return `${Math.round(bar * 14.5038)}`;
  }
  return bar.toFixed(1);
}

export function tpmsUnitShort(unit: TpmsUnit): string {
  return unit === 'psi' ? 'psi' : 'bar';
}

export function getTireSeverity(bar: number | null): TireSeverity {
  if (bar === null || !Number.isFinite(bar)) return 'normal';
  if (bar < 1.6 || bar > 3.6) return 'crit';
  if (bar < 1.9 || bar > 3.2) return 'warn';
  return 'normal';
}

export function getWorstTireSeverity(telemetry: CarTelemetry): TireSeverity {
  const levels = (['fl', 'fr', 'rl', 'rr'] as TireCornerKey[]).map((k) =>
    getTireSeverity(telemetry.tiresBar[k].bar),
  );
  if (levels.includes('crit')) return 'crit';
  if (levels.includes('warn')) return 'warn';
  return 'normal';
}

function isPlausibleBar(val: number): boolean {
  return Number.isFinite(val) && val >= 0.3 && val <= 6.5;
}

function isPlausibleTempC(val: number): boolean {
  return Number.isFinite(val) && val >= -40 && val <= 125;
}

/**
 * Extracts TPMS tire readings from flat OBD/bridge PID key maps, e.g.:
 * tpms_fl, tpms_fr, tpms_rl, tpms_rr (in bar, or kPa if > 15),
 * and optional tpms_fl_t, tpms_fr_t, tpms_rl_t, tpms_rr_t (in °C).
 */
export function extractTpmsFromObdPids(
  pids: Record<string, number | null>,
): Partial<CarTelemetry['tiresBar']> | null {
  const corners: TireCornerKey[] = ['fl', 'fr', 'rl', 'rr'];
  const patch: Partial<CarTelemetry['tiresBar']> = {};
  let found = false;

  for (const corner of corners) {
    const rawPress = pids[`tpms_${corner}`] ?? pids[`tire_${corner}`] ?? null;
    const rawTemp = pids[`tpms_${corner}_t`] ?? pids[`tire_${corner}_t`] ?? null;

    let bar: number | null | undefined;
    if (typeof rawPress === 'number' && Number.isFinite(rawPress)) {
      const normalized = rawPress > 15 ? rawPress / 100 : rawPress;
      if (isPlausibleBar(normalized)) {
        bar = Number(normalized.toFixed(2));
      }
    }

    let tempC: number | null | undefined;
    if (typeof rawTemp === 'number' && isPlausibleTempC(rawTemp)) {
      tempC = Math.round(rawTemp);
    }

    if (bar !== undefined || tempC !== undefined) {
      patch[corner] = {
        bar: bar ?? null,
        tempC: tempC ?? null,
      };
      found = true;
    }
  }

  return found ? patch : null;
}

/**
 * Parses common Bluetooth / BLE TPMS notification & advertisement payloads:
 * 1. UTF-8 JSON or key-value text (e.g. `FL:2.2,FR:2.3,RL:2.1,RR:2.1` or `{"fl":2.2,"fr":2.3}`)
 * 2. 4-byte compact multi-wheel packet (bytes 0..3 = 0.1 bar, e.g. 22 -> 2.2 bar)
 * 3. Standard aftermarket BLE TPMS sensor frame (8..18 bytes with wheel index 0..3 or 1..4 / 0x80..0x83 + kPa pressure + °C temp)
 */
export function parseBleTpmsPayload(
  bytes: Uint8Array,
  text?: string,
): Partial<CarTelemetry['tiresBar']> | null {
  if (text && text.trim()) {
    const trimmed = text.trim();
    if (trimmed.startsWith('{')) {
      try {
        const obj = JSON.parse(trimmed) as Record<string, unknown>;
        const corners: TireCornerKey[] = ['fl', 'fr', 'rl', 'rr'];
        const patch: Partial<CarTelemetry['tiresBar']> = {};
        let found = false;
        for (const c of corners) {
          const entry = obj[c] ?? obj[c.toUpperCase()];
          if (typeof entry === 'number' && isPlausibleBar(entry)) {
            patch[c] = { bar: Number(entry.toFixed(2)), tempC: null };
            found = true;
          } else if (entry && typeof entry === 'object') {
            const rec = entry as Record<string, unknown>;
            const bar = typeof rec.bar === 'number' && isPlausibleBar(rec.bar) ? Number(rec.bar.toFixed(2)) : null;
            const tempC = typeof rec.tempC === 'number' && isPlausibleTempC(rec.tempC) ? Math.round(rec.tempC) : null;
            if (bar !== null || tempC !== null) {
              patch[c] = { bar, tempC };
              found = true;
            }
          }
        }
        if (found) return patch;
      } catch {
        // Fallback to regex key-value parsing
      }
    }

    const kvMatches = Array.from(trimmed.matchAll(/\b(FL|FR|RL|RR)\s*[:=]\s*(\d+(?:\.\d+)?)/gi));
    if (kvMatches.length > 0) {
      const patch: Partial<CarTelemetry['tiresBar']> = {};
      for (const m of kvMatches) {
        const key = m[1].toLowerCase() as TireCornerKey;
        const raw = Number.parseFloat(m[2]);
        const bar = raw > 15 ? raw / 100 : raw;
        if (isPlausibleBar(bar)) {
          patch[key] = { bar: Number(bar.toFixed(2)), tempC: null };
        }
      }
      if (Object.keys(patch).length > 0) return patch;
    }
  }

  if (bytes.length === 4) {
    const vals = Array.from(bytes).map((b) => Number((b / 10).toFixed(2)));
    if (vals.every(isPlausibleBar)) {
      return {
        fl: { bar: vals[0], tempC: null },
        fr: { bar: vals[1], tempC: null },
        rl: { bar: vals[2], tempC: null },
        rr: { bar: vals[3], tempC: null },
      };
    }
  }

  // Standard 16/18-byte aftermarket BLE TPMS packet (e.g., TomTom/DJTPMS/BLE-TPMS):
  // Byte 0 or 1 indicates sensor index (0x80..0x83 or 1..4), little-endian pressure in kPa*10 or kPa, temp in °C
  if (bytes.length >= 12) {
    const rawIdx = bytes[0] >= 0x80 && bytes[0] <= 0x83 ? bytes[0] - 0x80 : bytes[0] >= 1 && bytes[0] <= 4 ? bytes[0] - 1 : -1;
    const cornerMap: TireCornerKey[] = ['fl', 'fr', 'rl', 'rr'];
    if (rawIdx >= 0 && rawIdx < 4) {
      const corner = cornerMap[rawIdx];
      // Try 32-bit LE pressure in Pa / 10 (kPa*100) at offset 8..11 (common in BLE TPMS), or 16-bit kPa at offset 4..5
      let bar: number | null = null;
      let tempC: number | null = null;
      if (bytes.length >= 16) {
        const p32 = bytes[8] | (bytes[9] << 8) | (bytes[10] << 16) | (bytes[11] << 24);
        const kpa32 = p32 / 1000;
        if (kpa32 >= 30 && kpa32 <= 650) {
          bar = Number((kpa32 / 100).toFixed(2));
        }
        const t32 = bytes[12] | (bytes[13] << 8);
        const deg = t32 > 1000 ? (t32 / 100) : bytes[12];
        if (isPlausibleTempC(deg)) tempC = Math.round(deg);
      }
      if (bar === null && bytes.length >= 8) {
        const kpa16 = (bytes[4] | (bytes[5] << 8)) / 10;
        if (kpa16 >= 30 && kpa16 <= 650) {
          bar = Number((kpa16 / 100).toFixed(2));
        }
        const rawT = bytes[6] - 40;
        if (tempC === null && isPlausibleTempC(rawT)) tempC = Math.round(rawT);
      }
      if (bar !== null && isPlausibleBar(bar)) {
        return { [corner]: { bar, tempC } };
      }
    }
  }

  return null;
}
