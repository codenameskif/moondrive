// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { DEFAULT_SETTINGS as d } from '../data/defaults';
import { resetSection, resetPreferences } from './settingsReset';
import { parseBackupPayload, buildBackupPayload } from './backup';
import { sanitizeLauncherSettings } from './validation';
import { ruleIssue } from './ruleIssue';
import { filterSettingsSearch, SETTINGS_SEARCH_INDEX } from './settingsSearchIndex';
import { buildTrail, locate, parseGPX, toGPX, Recorder, detect, csv } from './road';
import { convertSpeedValue } from './units';

it('isolates resets and preserves oil and service records', () => {
  const p = {
    ...d,
    audioSettings: { ...d.audioSettings, brightness: 15, volume: 80 },
    maintenanceSettings: {
      ...d.maintenanceSettings,
      oilLastOdoKm: 182000,
      currentOdoKm: 185000,
      serviceLastOdoKm: 180000,
    },
    systemSettings: { ...d.systemSettings, autoCheckUpdates: false },
  };
  expect(resetSection(p, 'media').audioSettings.brightness).toBe(15);
  expect(resetSection(p, 'view').audioSettings).toMatchObject({ volume: 80, brightness: 70 });
  expect(resetSection(p, 'maint').maintenanceSettings).toMatchObject({
    oilLastOdoKm: 182000,
    currentOdoKm: 185000,
    serviceLastOdoKm: 180000,
  });
  expect(resetSection(p, 'system').systemSettings.autoCheckUpdates).toBe(false);
  expect(resetPreferences(p).maintenanceSettings).toEqual(p.maintenanceSettings);
  expect(convertSpeedValue(100, 'mph')).toBe(62);
});
it('migrates 2.6 country, rejects malformed wheel bindings and round trips backups', () => {
  const p = sanitizeLauncherSettings(
    { ...d, maintenanceSettings: { ...d.maintenanceSettings, tireCountry: 'ru', currency: 'KZT' } },
    d,
  );
  expect(p.region).toBe('ru');
  const data = JSON.stringify(
    buildBackupPayload({
      ...p,
      region: 'kz',
      wheel: { '87:tap': 'map', '87:double': 'next', '88:tap': 'invalid' },
      recorder: true,
    }),
  );
  const backup = parseBackupPayload(data);
  expect(backup.ok && backup.settings).toMatchObject({
    region: 'kz',
    maintenanceSettings: { tireCountry: 'ru', currency: 'KZT' },
    recorder: true,
  });
  expect(backup.ok && backup.settings.wheel).toEqual({ '87:tap': 'map', '87:double': 'next' });
});
it('search has unique targets and resolves common driver queries', () => {
  expect(new Set(SETTINGS_SEARCH_INDEX.map((e) => e.id)).size).toBe(SETTINGS_SEARCH_INDEX.length);
  for (const [q, id] of Object.entries({
    профиль: 'profile',
    давление: 'tpms',
    версия: 'about-moondrive',
    GPX: 'track',
    USB: 'usb',
    'кнопки руля': 'wheel',
    геозона: 'rules',
    обновление: 'updates',
    'черный ящик': 'box',
    'громкость по скорости': 'speedvol',
  }))
    expect(filterSettingsSearch(q)[0]?.id, q).toBe(id);
});
it('rejects invalid trigger data', () => {
  const rule = d.automationSettings!.rules[0];
  expect(ruleIssue({ ...rule, trigger: 'zone_in', parameter: '47.1,51.2,30' })).toBeTruthy();
  expect(ruleIssue({ ...rule, trigger: 'zone_in', parameter: '47.1,51.2,300' })).toBe('');
  expect(ruleIssue({ ...rule, trigger: 'fuel_low', parameter: '101' })).toBeTruthy();
  expect(ruleIssue({ ...rule, trigger: 'bt_named', parameter: '  ' })).toBeTruthy();
});
it('keeps GPX segments separate and projects onto reverse path', () => {
  const seg = '<trkseg><trkpt lat="47" lon="51"/><trkpt lat="47.01" lon="51"/></trkseg>';
  const lines = parseGPX('<gpx><trk>' + seg + seg + '</trk></gpx>');
  expect(lines).toHaveLength(2);
  const p = buildTrail(parseGPX(toGPX(lines[0]))[0]);
  expect(p.path[0].lat).toBe(47.01);
  expect(lines[0][0].lat).toBe(47);
  const hit = locate(p, 47.005, 51.001);
  expect(hit.distance).toBeGreaterThan(70);
  expect(hit.left).toBeCloseTo(556, -1);
  expect(() => parseGPX('<gpx><trk>' + seg.replace('47', '99') + '</trk></gpx>')).toThrow();
  expect(() => parseGPX('<!DOCTYPE gpx><gpx/>')).toThrow();
});
it('persists the interval [-60s,+30s] around a hard brake and detects DTC, heat and undervoltage', () => {
  const r = new Recorder();
  const row = { at: 0, speed: 60, voltage: 14, coolant: 90, codes: [] };
  for (let i = 0; i <= 100; i++) r.push({ ...row, at: i * 1000, speed: i < 70 ? 60 : 35 });
  expect(r.event?.rows).toHaveLength(91);
  expect(r.event?.rows[0].at).toBe(10000);
  expect(r.event?.reasons).toEqual(['BRAKE']);
  expect(csv(r.event!).split('\n')).toHaveLength(92);
  expect(detect(row, { ...row, voltage: 10, coolant: 111, codes: ['P0300'] })).toEqual(['DTC', 'TEMP', 'VOLT']);
  expect(r.push({ ...row, at: 101000 })).toBeUndefined();
});

it('resets the workspace selection and lock without deleting personal desks',()=>{
  const workspace={...d.workspace!,locked:true,primary:'desk-x',selected:{landscape:'desk-x'},
    pages:[...d.workspace!.pages,{id:'desk-x',theme:'original' as const,name:'X',grids:{landscape:{cols:6,rows:4,cells:[]}}}]};
  const reset=resetSection({...d,workspace},'view');
  expect(reset.workspace).toEqual({...workspace,locked:false,primary:undefined,selected:{}});
  expect(workspace.locked).toBe(true);
});
