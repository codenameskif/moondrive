import {
  ArrowUp,
  Bookmark,
  Briefcase,
  Camera,
  CornerUpLeft,
  CornerUpRight,
  Cross,
  Disc3,
  Droplets,
  Flag,
  Pill,
  RotateCw,
  SquareParking,
  Undo2,
  Wrench,
} from 'lucide-react';
import { FuelSolid, HomeSolid, MapPinSolid } from '../icons/SolidIcons';
import type { MapShortcutItem, RouteManeuver } from '../../utils/mapRouting';
import type { RoadWeatherAlertKind } from '../../utils/mapWeather';
import { t } from '../../utils/i18n';

export const DEFAULT_CENTER_RU = { lat: 55.751244, lng: 37.618423 };
export const DEFAULT_CENTER_KK = { lat: 43.238949, lng: 76.889709 };

export function ManeuverGlyph({
  maneuver,
  className = 'w-6 h-6 text-white',
}: {
  maneuver: RouteManeuver | null;
  className?: string;
}) {
  const cls = className;
  if (!maneuver) return <ArrowUp className={cls} />;
  if (maneuver.type === 'arrive') return <Flag className={cls} />;
  if (maneuver.type === 'roundabout' || maneuver.type === 'rotary') {
    return <RotateCw className={cls} />;
  }
  switch (maneuver.modifier) {
    case 'left':
    case 'sharp left':
    case 'slight left':
      return <CornerUpLeft className={cls} />;
    case 'right':
    case 'sharp right':
    case 'slight right':
      return <CornerUpRight className={cls} />;
    case 'uturn':
      return <Undo2 className={cls} />;
    default:
      return <ArrowUp className={cls} />;
  }
}

export function ShortcutGlyph({ kind }: { kind: MapShortcutItem['kind'] }) {
  const cls = 'w-4 h-4 shrink-0';
  switch (kind) {
    case 'home':
      return <HomeSolid className={cls} />;
    case 'work':
      return <Briefcase className={cls} />;
    case 'fuel':
      return <FuelSolid className={cls} />;
    case 'repair':
      return <Wrench className={cls} fill="currentColor" />;
    case 'parking':
      return <SquareParking className={cls} />;
    case 'car_wash':
      return <Droplets className={cls} fill="currentColor" />;
    case 'tyres':
      return <Disc3 className={cls} />;
    case 'pharmacy':
      return <Pill className={cls} />;
    case 'hospital':
      return <Cross className={cls} fill="currentColor" />;
    case 'custom':
      return <Bookmark className={cls} fill="currentColor" />;
    default:
      return <MapPinSolid className={cls} />;
  }
}

export function getShortcutDisplayLabel(item: MapShortcutItem): string {
  switch (item.id) {
    case 'home':
      return t('Дом');
    case 'work':
      return t('Работа');
    case 'fuel':
      return t('АЗС');
    case 'repair':
      return t('СТО');
    case 'parking':
      return t('Парковка');
    case 'car_wash':
      return t('Мойка');
    case 'tyres':
      return t('Шиномонтаж');
    case 'pharmacy':
      return t('Аптека');
    case 'hospital':
      return t('Больница');
    default:
      return item.label;
  }
}

export function getRoadWeatherAlertCopy(kind: RoadWeatherAlertKind): { title: string; hint: string } {
  switch (kind) {
    case 'ice':
      return {
        title: t('Возможен гололёд'),
        hint: t('Снизьте скорость и держите увеличенную дистанцию'),
      };
    case 'storm':
      return {
        title: t('Гроза и осадки'),
        hint: t('Ухудшена видимость — соблюдайте дистанцию'),
      };
    case 'fog':
      return {
        title: t('Туман на дороге'),
        hint: t('Включите ближний свет и противотуманные фары'),
      };
    case 'snow':
      return {
        title: t('Снегопад'),
        hint: t('Избегайте резких манёвров и торможений'),
      };
    case 'rain':
    default:
      return {
        title: t('Дождь'),
        hint: t('Мокрый асфальт — тормозной путь увеличен'),
      };
  }
}

export type SignToastKind = 'camera';

export interface SignToastState {
  kind: SignToastKind;
  label: string;
  distanceM?: number;
}

export function SignToastGlyph({ kind: _kind }: { kind: SignToastKind }) {
  return (
    <div className="w-5 h-5 rounded-full border-2 border-[#e53935] bg-white flex items-center justify-center shrink-0">
      <Camera className="w-3 h-3 text-zinc-950" />
    </div>
  );
}
