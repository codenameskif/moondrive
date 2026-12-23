import { QUICK_MAP_OPTIONS } from '../data/settingsCatalog';
import type { QuickMapAppTarget } from '../types/launcher';
import type { InstalledAndroidApp } from '../types/nativeBridge';
import { getNativeBridge, parseBridgePayload } from './nativeBridge';
import { t } from './i18n';

export function getNavigatorLabel(target: QuickMapAppTarget): string {
  return t(QUICK_MAP_OPTIONS.find((opt) => opt.id === target)?.label ?? 'Карты');
}

export function getNavigatorPackageCandidates(target: QuickMapAppTarget): string[] {
  switch (target) {
    case 'yandex':
      return ['ru.yandex.yandexmaps', 'ru.yandex.yandexnavi'];
    case '2gis':
      return ['ru.dublgis.dgismobile'];
    case 'waze':
      return ['com.waze'];
    case 'google':
      return ['com.google.android.apps.maps'];
  }
}

export function resolveNavigatorAppIconUrl(target: QuickMapAppTarget): string | null {
  try {
    const bridge = getNativeBridge();
    if (!bridge?.getInstalledApps) return null;
    const apps = parseBridgePayload<InstalledAndroidApp[]>(bridge.getInstalledApps());
    if (!Array.isArray(apps) || apps.length === 0) return null;
    const candidates = getNavigatorPackageCandidates(target);
    for (const pkg of candidates) {
      const match = apps.find(
        (app) =>
          app.packageName === pkg &&
          typeof app.iconDataUrl === 'string' &&
          app.iconDataUrl.trim().length > 0,
      );
      if (match?.iconDataUrl) return match.iconDataUrl;
    }
    return null;
  } catch {
    return null;
  }
}

export function buildExternalNavigatorUrl(
  target: QuickMapAppTarget,
  lat: number | null,
  lon: number | null,
): string {
  const hasCoords =
    lat !== null && lon !== null && Number.isFinite(lat) && Number.isFinite(lon);

  switch (target) {
    case 'google':
      return hasCoords
        ? `https://www.google.com/maps/search/?api=1&query=${lat},${lon}`
        : 'https://maps.google.com/';
    case 'waze':
      return hasCoords
        ? `https://waze.com/ul?ll=${lat},${lon}&navigate=yes`
        : 'https://waze.com/ul';
    case 'yandex':
      return hasCoords
        ? `https://yandex.ru/maps/?ll=${lon}%2C${lat}&z=15`
        : 'https://yandex.ru/maps/';
    case '2gis':
      return hasCoords
        ? `https://2gis.ru/geo/${lon},${lat}`
        : 'https://2gis.ru/';
  }
}

export function buildExternalNavigatorSearchUrl(
  target: QuickMapAppTarget,
  query: string,
  lat: number | null,
  lon: number | null,
): string {
  const hasCoords =
    lat !== null && lon !== null && Number.isFinite(lat) && Number.isFinite(lon);
  const encodedQuery = encodeURIComponent(query.trim());

  switch (target) {
    case 'google':
      return hasCoords
        ? `https://www.google.com/maps/search/${encodedQuery}/@${lat},${lon},13z`
        : `https://www.google.com/maps/search/?api=1&query=${encodedQuery}`;
    case 'waze':
      return hasCoords
        ? `https://waze.com/ul?ll=${lat},${lon}&q=${encodedQuery}&navigate=yes`
        : `https://waze.com/ul?q=${encodedQuery}`;
    case 'yandex':
      return hasCoords
        ? `https://yandex.ru/maps/?ll=${lon}%2C${lat}&z=13&text=${encodedQuery}`
        : `https://yandex.ru/maps/?text=${encodedQuery}`;
    case '2gis':
      return hasCoords
        ? `https://2gis.ru/search/${encodedQuery}?m=${lon}%2C${lat}%2F13`
        : `https://2gis.ru/search/${encodedQuery}`;
  }
}

export function launchExternalNavigator(
  target: QuickMapAppTarget,
  lat: number | null,
  lon: number | null,
): void {
  const bridge = getNativeBridge();
  if (bridge?.openNavigation) {
    bridge.openNavigation(target, lat, lon);
    return;
  }

  const url = buildExternalNavigatorUrl(target, lat, lon);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

export function launchNavigatorSearch(
  target: QuickMapAppTarget,
  query: string,
  lat: number | null,
  lon: number | null,
): void {
  const bridge = getNativeBridge();
  if (bridge?.openNavigationQuery) {
    bridge.openNavigationQuery(target, lat, lon, query);
    return;
  }
  if (bridge?.openNavigation && lat !== null && lon !== null && Number.isFinite(lat) && Number.isFinite(lon)) {
    bridge.openNavigation(target, lat, lon);
    return;
  }

  const url = buildExternalNavigatorSearchUrl(target, query, lat, lon);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}
