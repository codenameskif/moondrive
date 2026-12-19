import React from 'react';
import {
  Activity,
  Bluetooth,
  Camera,
  Car,
  CloudSun,
  Compass,
  Disc3,
  Flame,
  Gauge,
  Headphones,
  HeartPulse,
  Home,
  Layers,
  LayoutGrid,
  ListChecks,
  MapPin,
  MapPinned,
  Moon,
  Music2,
  Navigation,
  Phone,
  Radio,
  Settings,
  Shield,
  SlidersHorizontal,
  Smartphone,
  Sun,
  Volume2,
  Wifi,
  Zap,
} from 'lucide-react';
import type {
  BuiltinDockItemId,
  DockIconKey,
  DockItemId,
  PinnedAndroidAppMeta,
} from '../types/launcher';
import type { InstalledAndroidApp } from '../types/nativeBridge';
import { DOCK_CATALOG } from './defaults';

export const ALL_DOCK_APP_IDS: Exclude<BuiltinDockItemId, 'home'>[] = [
  'navi',
  'media',
  'radio',
  'weather',
  'checklist',
  'kit',
  'vehicle',
  'obd',
  'phone',
  'connectivity',
  'apps',
  'settings',
  'theme',
];

export const MIN_DOCK_APPS = 3;
export const MAX_DOCK_APPS = 10;
export const DEFAULT_DOCK_MAX_APPS = 8;

export const DEFAULT_DOCK_ICONS: Record<BuiltinDockItemId, DockIconKey> = {
  home: 'home',
  media: 'music',
  vehicle: 'car',
  phone: 'phone',
  apps: 'grid',
  settings: 'settings',
  connectivity: 'wifi',
  navi: 'map-pinned',
  radio: 'radio',
  obd: 'activity',
  widgets: 'sliders',
  checklist: 'road',
  kit: 'heart-pulse',
  weather: 'cloud-sun',
  theme: 'moon',
};

export const DOCK_ICON_CHOICES: Array<{ key: DockIconKey; label: string }> = [
  { key: 'music', label: 'Музыка' },
  { key: 'disc', label: 'Диск' },
  { key: 'headphones', label: 'Наушники' },
  { key: 'radio', label: 'Радио' },
  { key: 'volume', label: 'Звук' },
  { key: 'car', label: 'Авто' },
  { key: 'gauge', label: 'Приборы' },
  { key: 'activity', label: 'Телеметрия' },
  { key: 'zap', label: 'Энергия' },
  { key: 'flame', label: 'Спорт' },
  { key: 'phone', label: 'Телефон' },
  { key: 'smartphone', label: 'Смартфон' },
  { key: 'bluetooth', label: 'Bluetooth' },
  { key: 'wifi', label: 'Wi-Fi' },
  { key: 'map-pinned', label: 'Карта' },
  { key: 'navigation', label: 'Маршрут' },
  { key: 'map-pin', label: 'Точка' },
  { key: 'compass', label: 'Компас' },
  { key: 'cloud-sun', label: 'Погода' },
  { key: 'camera', label: 'Камера' },
  { key: 'grid', label: 'Сетка' },
  { key: 'layers', label: 'Слои' },
  { key: 'sliders', label: 'Ползунки' },
  { key: 'settings', label: 'Шестерня' },
  { key: 'shield', label: 'Защита' },
  { key: 'road', label: 'Дорога' },
  { key: 'list-checks', label: 'Чек-лист' },
  { key: 'heart-pulse', label: 'Аптечка' },
  { key: 'moon', label: 'Луна' },
  { key: 'sun', label: 'Солнце' },
  { key: 'home', label: 'Дом' },
];

export function isAndroidDockId(id: string): id is `android:${string}` {
  return id.startsWith('android:');
}

export function toAndroidDockId(packageName: string): DockItemId {
  return `android:${packageName}`;
}

export function getAndroidPackageFromDockId(id: DockItemId): string | null {
  return isAndroidDockId(id) ? id.slice('android:'.length) : null;
}

export function getDockItemMeta(
  id: DockItemId,
  androidApps?: InstalledAndroidApp[],
  pinnedAndroidApps?: Record<string, PinnedAndroidAppMeta>,
): { label: string; sub: string; iconDataUrl?: string; category?: InstalledAndroidApp['category'] } {
  const pkg = getAndroidPackageFromDockId(id);
  if (pkg !== null) {
    const live = androidApps?.find((app) => app.packageName === pkg);
    const saved = pinnedAndroidApps?.[pkg];
    return {
      label: live?.label || saved?.label || pkg,
      sub: pkg,
      iconDataUrl: live?.iconDataUrl || saved?.iconDataUrl,
      category: live?.category ?? saved?.category,
    };
  }
  const builtin = DOCK_CATALOG[id as BuiltinDockItemId];
  return builtin ?? { label: id, sub: '' };
}

export function resolveDockIconKey(
  id: DockItemId,
  overrides?: Partial<Record<DockItemId, DockIconKey>>,
  category?: InstalledAndroidApp['category'],
): DockIconKey {
  if (overrides?.[id]) return overrides[id]!;
  if (isAndroidDockId(id)) {
    switch (category) {
      case 'navi':
        return 'map-pinned';
      case 'media':
        return 'music';
      case 'comm':
        return 'phone';
      case 'system':
        return 'settings';
      default:
        return 'smartphone';
    }
  }
  return DEFAULT_DOCK_ICONS[id as BuiltinDockItemId] ?? 'grid';
}

export function renderDockIconByKey(
  key: DockIconKey,
  className = 'w-5 h-5',
): React.ReactElement {
  switch (key) {
    case 'home':
      return <Home className={className} />;
    case 'music':
      return <Music2 className={className} />;
    case 'disc':
      return <Disc3 className={className} />;
    case 'headphones':
      return <Headphones className={className} />;
    case 'radio':
      return <Radio className={className} />;
    case 'car':
      return <Car className={className} />;
    case 'gauge':
      return <Gauge className={className} />;
    case 'phone':
      return <Phone className={className} />;
    case 'grid':
      return <LayoutGrid className={className} />;
    case 'settings':
      return <Settings className={className} />;
    case 'wifi':
      return <Wifi className={className} />;
    case 'bluetooth':
      return <Bluetooth className={className} />;
    case 'navigation':
      return <Navigation className={className} />;
    case 'map-pinned':
      return <MapPinned className={className} />;
    case 'map-pin':
      return <MapPin className={className} />;
    case 'compass':
      return <Compass className={className} />;
    case 'camera':
      return <Camera className={className} />;
    case 'activity':
      return <Activity className={className} />;
    case 'sliders':
      return <SlidersHorizontal className={className} />;
    case 'shield':
      return <Shield className={className} />;
    case 'zap':
      return <Zap className={className} />;
    case 'flame':
      return <Flame className={className} />;
    case 'volume':
      return <Volume2 className={className} />;
    case 'smartphone':
      return <Smartphone className={className} />;
    case 'layers':
      return <Layers className={className} />;
    case 'list-checks':
      return <ListChecks className={className} />;
    case 'heart-pulse':
      return <HeartPulse className={className} />;
    case 'cloud-sun':
      return <CloudSun className={className} />;
    case 'moon':
      return <Moon className={className} />;
    case 'sun':
      return <Sun className={className} />;
    case 'road':
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <path d="M5 20L8.5 4" />
          <path d="M19 20L15.5 4" />
          <path d="M12 5v2.5" />
          <path d="M12 11v3" />
          <path d="M12 17.5V20" />
        </svg>
      );
  }
}

export function renderDockIcon(
  id: DockItemId,
  overrides?: Partial<Record<DockItemId, DockIconKey>>,
  className = 'w-5 h-5',
  androidApps?: InstalledAndroidApp[],
  pinnedAndroidApps?: Record<string, PinnedAndroidAppMeta>,
): React.ReactElement {
  const pkg = getAndroidPackageFromDockId(id);
  if (pkg !== null) {
    if (overrides?.[id]) {
      return renderDockIconByKey(overrides[id]!, className);
    }
    const meta = getDockItemMeta(id, androidApps, pinnedAndroidApps);
    if (meta.iconDataUrl) {
      return (
        <img
          src={meta.iconDataUrl}
          alt={meta.label}
          className={`${className} object-contain rounded`}
        />
      );
    }
    return renderDockIconByKey(resolveDockIconKey(id, overrides, meta.category), className);
  }
  return renderDockIconByKey(resolveDockIconKey(id, overrides), className);
}
