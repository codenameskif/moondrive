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
  Video,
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
  'carplay',
  'android_auto',
  'dvr',
  'cam360',
];

export const MIN_DOCK_APPS = 3;
export const MAX_DOCK_APPS = 10;
export const DEFAULT_DOCK_MAX_APPS = 5;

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
  carplay: 'smartphone',
  android_auto: 'layers',
  dvr: 'video',
  cam360: 'cam360',
};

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
  filled = false,
): React.ReactElement {
  if (filled) {
    switch (key) {
      case 'home':
        return (
          <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
            <path d="M12.68 3.24a1 1 0 0 0-1.36 0l-8 7.4A1 1 0 0 0 4 12.38h1.5V19.5a1.5 1.5 0 0 0 1.5 1.5h3v-5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v5h3a1.5 1.5 0 0 0 1.5-1.5v-7.12H20a1 1 0 0 0 .68-1.74l-8-7.4Z" />
          </svg>
        );
      case 'music':
        return (
          <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
            <path d="M12 3v10.55a4 4 0 1 0 2 3.45V7h4V3h-6Z" />
          </svg>
        );
      case 'disc':
        return (
          <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
            <path
              fillRule="evenodd"
              clipRule="evenodd"
              d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 6.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Zm0 2a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3Z"
            />
          </svg>
        );
      case 'headphones':
        return <Headphones className={className} strokeWidth={2.5} />;
      case 'radio':
        return (
          <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
            <circle cx="12" cy="12" r="2.6" />
            <path d="M7.76 7.76a6 6 0 0 0 0 8.48l1.42-1.42a4 4 0 0 1 0-5.64L7.76 7.76Zm8.48 0-1.42 1.42a4 4 0 0 1 0 5.64l1.42 1.42a6 6 0 0 0 0-8.48Zm-11.31-2.83a10 10 0 0 0 0 14.14l1.41-1.41a8 8 0 0 1 0-11.32L4.93 4.93Zm14.14 0-1.41 1.41a8 8 0 0 1 0 11.32l1.41 1.41a10 10 0 0 0 0-14.14Z" />
          </svg>
        );
      case 'car':
        return (
          <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
            <path
              fillRule="evenodd"
              clipRule="evenodd"
              d="M18.92 6.01C18.72 5.42 18.16 5 17.5 5h-11c-.66 0-1.21.42-1.42 1.01L3 12v8a1 1 0 0 0 1 1h1a1 1 0 0 0 1-1v-1h12v1a1 1 0 0 0 1 1h1a1 1 0 0 0 1-1v-8l-2.08-5.99ZM6.5 16a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Zm11 0a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3ZM5 11l1.5-4.5h11L19 11H5Z"
            />
          </svg>
        );
      case 'gauge':
        return (
          <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
            <path d="M12 3a10 10 0 0 0-8.66 15 1 1 0 0 0 .87.5h15.58a1 1 0 0 0 .87-.5A10 10 0 0 0 12 3Zm4.7 6.7-3.44 4.18a2 2 0 1 1-1.56-1.36l3.9-3.92a.78.78 0 0 1 1.1 1.1Z" />
          </svg>
        );
      case 'phone':
        return <Phone className={className} fill="currentColor" stroke="currentColor" strokeWidth={1.2} />;
      case 'grid':
        return (
          <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
            <rect x="3" y="3" width="8" height="8" rx="2.2" />
            <rect x="13" y="3" width="8" height="8" rx="2.2" />
            <rect x="3" y="13" width="8" height="8" rx="2.2" />
            <rect x="13" y="13" width="8" height="8" rx="2.2" />
          </svg>
        );
      case 'settings':
        return (
          <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
            <path
              fillRule="evenodd"
              clipRule="evenodd"
              d="M19.14 12.94c.04-.31.06-.63.06-.94s-.02-.63-.06-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.49.49 0 0 0-.59-.22l-2.39.96a7.02 7.02 0 0 0-1.62-.94l-.36-2.54a.484.484 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96a.49.49 0 0 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.04.31-.06.63-.06.94s.02.63.06.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58ZM12 15.6a3.6 3.6 0 1 1 0-7.2 3.6 3.6 0 0 1 0 7.2Z"
            />
          </svg>
        );
      case 'wifi':
        return <Wifi className={className} strokeWidth={2.6} />;
      case 'bluetooth':
        return <Bluetooth className={className} strokeWidth={2.6} />;
      case 'navigation':
        return <Navigation className={className} fill="currentColor" stroke="currentColor" strokeWidth={1.2} />;
      case 'map-pinned':
        return (
          <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
            <path
              fillRule="evenodd"
              clipRule="evenodd"
              d="M12 2.2A6.3 6.3 0 0 0 5.7 8.5c0 4.05 4.9 8.45 5.68 9.14a.95.95 0 0 0 1.24 0c.78-.69 5.68-5.09 5.68-9.14A6.3 6.3 0 0 0 12 2.2Zm0 8.55a2.25 2.25 0 1 1 0-4.5 2.25 2.25 0 0 1 0 4.5Z"
            />
            <path d="M8.1 17.7C5.45 18.18 4 19.12 4 20.2c0 1.5 3.58 2.65 8 2.65s8-1.15 8-2.65c0-1.08-1.45-2.02-4.1-2.5l-.95 1.45c1.8.3 2.95.74 2.95 1.05 0 .56-2.64 1.1-5.9 1.1s-5.9-.54-5.9-1.1c0-.31 1.15-.75 2.95-1.05l-.95-1.45Z" />
          </svg>
        );
      case 'map-pin':
        return (
          <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
            <path
              fillRule="evenodd"
              clipRule="evenodd"
              d="M12 2a7 7 0 0 0-7 7c0 4.82 5.7 10.65 6.37 11.31a.9.9 0 0 0 1.26 0C13.3 19.65 19 13.82 19 9a7 7 0 0 0-7-7Zm0 9.6a2.6 2.6 0 1 1 0-5.2 2.6 2.6 0 0 1 0 5.2Z"
            />
          </svg>
        );
      case 'compass':
        return (
          <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
            <path
              fillRule="evenodd"
              clipRule="evenodd"
              d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm4.24 5.76-2.12 6.36-6.36 2.12 2.12-6.36 6.36-2.12ZM12 13.2a1.2 1.2 0 1 0 0-2.4 1.2 1.2 0 0 0 0 2.4Z"
            />
          </svg>
        );
      case 'camera':
        return (
          <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
            <path
              fillRule="evenodd"
              clipRule="evenodd"
              d="M9 3.5h6l1.75 2.5H20a2 2 0 0 1 2 2v10.5a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h3.25L9 3.5Zm3 13.25a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm0-2a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z"
            />
          </svg>
        );
      case 'activity':
        return <Activity className={className} strokeWidth={2.75} />;
      case 'sliders':
        return <SlidersHorizontal className={className} strokeWidth={2.5} />;
      case 'shield':
        return <Shield className={className} fill="currentColor" stroke="currentColor" strokeWidth={1.2} />;
      case 'zap':
        return <Zap className={className} fill="currentColor" stroke="currentColor" strokeWidth={1.2} />;
      case 'flame':
        return <Flame className={className} fill="currentColor" stroke="currentColor" strokeWidth={1.2} />;
      case 'volume':
        return <Volume2 className={className} fill="currentColor" stroke="currentColor" strokeWidth={1.8} />;
      case 'smartphone':
        return (
          <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
            <path
              fillRule="evenodd"
              clipRule="evenodd"
              d="M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Zm5 17.5a1.25 1.25 0 1 0 0-2.5 1.25 1.25 0 0 0 0 2.5ZM7 5v10.5h10V5H7Z"
            />
          </svg>
        );
      case 'layers':
        return <Layers className={className} fill="currentColor" stroke="currentColor" strokeWidth={1.6} />;
      case 'list-checks':
        return <ListChecks className={className} strokeWidth={2.6} />;
      case 'heart-pulse':
        return (
          <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
            <path
              fillRule="evenodd"
              clipRule="evenodd"
              d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35Zm-1.5-8.1 1.4-2.8a.75.75 0 0 1 1.34.01l1.02 2.04h1.99a.75.75 0 0 1 0 1.5h-2.45a.75.75 0 0 1-.67-.41l-.56-1.12-1.4 2.8a.75.75 0 0 1-1.34-.01L8.31 13.25H6.5a.75.75 0 0 1 0-1.5h2.27c.28 0 .54.16.67.41l.56 1.12.5-.03Z"
            />
          </svg>
        );
      case 'cloud-sun':
        return (
          <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
            <path d="M16.5 3a.75.75 0 0 1 .75.75v1a.75.75 0 0 1-1.5 0v-1A.75.75 0 0 1 16.5 3Zm4.95 2.05a.75.75 0 0 1 0 1.06l-.7.71a.75.75 0 1 1-1.07-1.06l.71-.71a.75.75 0 0 1 1.06 0ZM11.55 5.05a.75.75 0 0 1 1.06 0l.7.71a.75.75 0 0 1-1.06 1.06l-.7-.71a.75.75 0 0 1 0-1.06ZM23 10.5a.75.75 0 0 1-.75.75h-1a.75.75 0 0 1 0-1.5h1a.75.75 0 0 1 .75.75Zm-6.5-3.25a3.75 3.75 0 0 1 3.74 4.02A3.75 3.75 0 0 0 17.5 10h-.45A5.01 5.01 0 0 0 12.92 7.5a3.75 3.75 0 0 1 3.58-.25Z" />
            <path d="M16.75 11.5h-.37A4.75 4.75 0 0 0 7.1 12.56 3.75 3.75 0 0 0 6.5 20h10.25a4.25 4.25 0 0 0 0-8.5Z" />
          </svg>
        );
      case 'moon':
        return <Moon className={className} fill="currentColor" stroke="currentColor" strokeWidth={0.5} />;
      case 'sun':
        return <Sun className={className} fill="currentColor" stroke="currentColor" strokeWidth={2} />;
      case 'road':
        return (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2.5}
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
      case 'video':
        return <Video className={className} fill="currentColor" stroke="currentColor" strokeWidth={1.2} />;
      case 'cam360':
        return (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
            className={className}
            aria-hidden="true"
          >
            <ellipse cx="12" cy="14" rx="9" ry="4.5" />
            <circle cx="12" cy="8.5" r="3" fill="currentColor" />
            <path d="M15.5 18.2 14 19.8m1.5-1.6-2.2-.8" />
          </svg>
        );
    }
  }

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
    case 'video':
      return <Video className={className} />;
    case 'cam360':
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
          <ellipse cx="12" cy="14" rx="9" ry="4.5" />
          <circle cx="12" cy="8.5" r="2.75" />
          <path d="M15.5 18.2 14 19.8m1.5-1.6-2.2-.8" />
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
  filled = true,
): React.ReactElement {
  const pkg = getAndroidPackageFromDockId(id);
  if (pkg !== null) {
    if (overrides?.[id]) {
      return renderDockIconByKey(overrides[id]!, className, filled);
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
    return renderDockIconByKey(resolveDockIconKey(id, overrides, meta.category), className, filled);
  }
  return renderDockIconByKey(resolveDockIconKey(id, overrides), className, filled);
}
