import type { AutomationRule } from '../types/launcher';
import { t } from './i18n';
import { loadMapShortcuts } from './mapRouting';
import { getNativeBridge, parseBridgePayload } from './nativeBridge';
import { normalizeInstalledApps } from './appDirectory';
export function ruleIssue(rule: AutomationRule, checkApps = false): string {
  const arg = rule.parameter?.trim() ?? '';
  if (['bt_named', 'bt_left', 'wifi_named'].includes(rule.trigger) && !arg)
    return t('Укажите устройство или сеть');
  if (rule.trigger === 'external_in' && !/^[a-zA-Z0-9_-]{1,48}$/.test(arg)) return t('Проверьте имя события');
  if (
    rule.trigger === 'fuel_low' &&
    arg &&
    (!/^\d+(\.\d+)?\s*%?$/.test(arg) ||
      !(Number(arg.replace('%', '')) >= 1 && Number(arg.replace('%', '')) <= 100))
  )
    return t('Укажите порог от 1 до 100 %');
  if (rule.trigger === 'zone_in' || rule.trigger === 'zone_out') {
    const parts = arg.split(','),
      [lat, lng, r] = parts.map(Number);
    if (
      parts.length !== 3 ||
      parts.some((p) => !p.trim()) ||
      !(Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && r >= 50 && r <= 50000)
    )
      return t('Пример: 47.1067,51.9233,300 · радиус 50–50 000 м');
  }
  for (const a of rule.actions) {
    const v = a.parameter?.trim() ?? '';
    if (a.type==='audio_source'&&!['local','usb','bluetooth','fm'].includes(v)) return t('Источник: bluetooth, usb, local или fm')
    if (a.type==='park_time'&&v&&(!Number.isInteger(Number(v))||Number(v)<5||Number(v)>1440)) return t('Укажите от 5 до 1440 минут')
    if (
      a.type === 'route_home' &&
      !loadMapShortcuts().some((s) => s.kind === 'home' && s.lat != null && s.lng != null)
    )
      return t('Укажите адрес дома на карте');
    if (a.type === 'external_out' && !/^(tasker|macrodroid|automate):[a-zA-Z0-9_-]{1,48}$/.test(v))
      return t('Проверьте имя события');
    if (a.type === 'launch_pkg') {
      if (!/^[a-zA-Z]\w*(?:\.\w+)+$/.test(v) || v === 'com.moondrive.launcher')
        return t('Укажите пакет приложения');
      if (checkApps) {
        try {
          const apps = normalizeInstalledApps(parseBridgePayload(getNativeBridge()?.getInstalledApps?.()));
          if (apps.length && !apps.some((a) => a.packageName === v)) return t('Приложение не найдено');
        } catch {
          /* No list on this head unit. */
        }
      }
    }
  }
  return '';
}
