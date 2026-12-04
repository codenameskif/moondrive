import React from 'react';
import {
  Activity,
  Bluetooth,
  Camera,
  Car,
  Compass,
  Disc3,
  Flame,
  Gauge,
  Headphones,
  Home,
  Layers,
  LayoutGrid,
  MapPin,
  MapPinned,
  Music2,
  Navigation,
  Phone,
  Radio,
  Settings,
  Shield,
  SlidersHorizontal,
  Smartphone,
  Volume2,
  Wifi,
  Zap,
} from 'lucide-react';
import type { DockIconKey, DockItemId } from '../types/launcher';

export const ALL_DOCK_APP_IDS: Exclude<DockItemId, 'home'>[] = [
  'navi',
  'media',
  'obd',
  'phone',
  'apps',
  'settings',
];

export const MAX_DOCK_APPS = 8;

export const DEFAULT_DOCK_ICONS: Record<DockItemId, DockIconKey> = {
  home: 'home',
  media: 'music',
  vehicle: 'car',
  phone: 'phone',
  apps: 'grid',
  settings: 'settings',
  connectivity: 'wifi',
  navi: 'map-pinned',
  radio: 'radio',
  dvr: 'camera',
  compass: 'compass',
  obd: 'activity',
  widgets: 'sliders',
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
  { key: 'camera', label: 'Камера' },
  { key: 'grid', label: 'Сетка' },
  { key: 'layers', label: 'Слои' },
  { key: 'sliders', label: 'Ползунки' },
  { key: 'settings', label: 'Шестерня' },
  { key: 'shield', label: 'Защита' },
  { key: 'home', label: 'Дом' },
];

export function resolveDockIconKey(
  id: DockItemId,
  overrides?: Partial<Record<DockItemId, DockIconKey>>,
): DockIconKey {
  return overrides?.[id] ?? DEFAULT_DOCK_ICONS[id] ?? 'grid';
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
  }
}

export function renderDockIcon(
  id: DockItemId,
  overrides?: Partial<Record<DockItemId, DockIconKey>>,
  className = 'w-5 h-5',
): React.ReactElement {
  return renderDockIconByKey(resolveDockIconKey(id, overrides), className);
}
