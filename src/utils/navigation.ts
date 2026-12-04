import { QUICK_MAP_OPTIONS } from '../data/settingsCatalog';
import type { QuickMapAppTarget } from '../types/launcher';

export function getNavigatorLabel(target: QuickMapAppTarget): string {
  return QUICK_MAP_OPTIONS.find((opt) => opt.id === target)?.label ?? 'Карты';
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

export function launchExternalNavigator(
  target: QuickMapAppTarget,
  lat: number | null,
  lon: number | null,
): void {
  const bridge = window.MonoDriveBridge as
    | { openNavigation?: (t: string, latitude?: number | null, longitude?: number | null) => void }
    | undefined;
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
