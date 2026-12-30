// @vitest-environment jsdom
import { it, expect } from 'vitest';
import { collect, compare, fresh, refuel, readCheck, prefix, saveCheck } from './fuelComparison';
import { buildCarMarkerMarkup } from './mapPreferences';
function sample(t: number, v: Record<string, number> = {}) {
  const values = { rpm: 800, spd: 0, tmp: 85, stft: 0, adv: 10, fuelRate: 0.7, ...v };
  return {
    demo: false,
    vin: '',
    dtc: null,
    lastSamples: Object.fromEntries(Object.entries(values).map(([k, v]) => [k, { v, t }])),
  };
}
it('excludes cold, simulated, stale, pre-fill and duplicate measurements', () => {
  const c = refuel(fresh(), 100);
  for (const s of [sample(50), sample(200, { tmp: 62 }), { ...sample(200), demo: true }])
    expect(collect(c, s, 300, 0)).toBe(false);
  expect(collect(c, sample(300), 20000, 0)).toBe(false);
  expect(collect(c, sample(300), 300, 0)).toBe(true);
  expect(collect(c, sample(300), 400, 0)).toBe(false);
  const s = sample(500);
  s.lastSamples.stft.t = 300;
  collect(c, s, 500, 0);
  expect(c.after.rows[1].stft).toBeUndefined();
});
it('requires two comparable windows and rejects a single transient spike', () => {
  const a = fresh();
  for (let i = 1; i <= 20; i++) collect(a, sample(i), i, 0);
  const c = refuel(a, 21);
  for (let i = 22; i <= 44; i++) collect(c, sample(i, { stft: 9, adv: i <= 33 ? 0 : 10 }), i, 0);
  expect(compare(c)).toEqual([]);
  collect(c, sample(45, { stft: 9 }), 45, 0);
  expect(
    compare(c)
      .filter((v) => v.repeat)
      .map((v) => v.metric),
  ).toEqual(['stft']);
  expect(refuel(c, 46).before.rows.length).toBe(24);
});
it('matches speed, load and RPM and converts direct fuel flow', () => {
  const a = fresh(),
    m = { rpm: 2000, spd: 50, load: 30, fuelRate: 4 };
  for (let i = 1; i <= 12; i++) collect(a, sample(i, m), i, 0);
  const c = refuel(a, 13);
  for (let i = 14; i <= 40; i++) collect(c, sample(i, { ...m, load: 60 }), i, 0);
  expect(compare(c)).toEqual([]);
  for (let i = 41; i <= 65; i++) collect(c, sample(i, m), i, 0);
  expect(compare(c).find((x) => x.metric === 'fuelRate')?.from).toBe(8);
});
it('isolates vehicles, ignores unverified and permanent codes and recovers damaged storage', () => {
  const c = fresh();
  collect(
    c,
    {
      ...sample(100),
      vin: 'A'.repeat(17),
      dtc: {
        at: 100,
        st: ['P0301', 'P0420'],
        pe: ['P0302'],
        pm: ['P0303'],
        verified: { st: true, pe: false, pm: true },
      },
    },
    100,
    0,
  );
  expect(c.after.codes).toEqual(['P0301']);
  expect(saveCheck('A', c)).toBe(true);
  expect(readCheck('A', 100).after.rows.length).toBe(1);
  expect(readCheck('B', 100)).toEqual(fresh());
  collect(c, { ...sample(200), vin: 'B'.repeat(17) }, 200, 0);
  expect(c.after.codes).toEqual([]);
  expect(c.after.rows).toHaveLength(1);
  localStorage.setItem(prefix + 'A', '{');
  expect(readCheck('A')).toEqual(fresh());
});
it('keeps glow optional and renders the raised base only on the default arrow', () => {
  expect(buildCarMarkerMarkup('prism', 68, true, false, true)).toContain('translate(0 5)');
  expect(buildCarMarkerMarkup('arrow', 68, false, false, false)).not.toContain('translate(0 5)');
  expect(buildCarMarkerMarkup('prism', 68, false, false, true)).not.toContain('r="32"');
});
