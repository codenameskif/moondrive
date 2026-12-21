import React, { useId } from 'react';
import { Activity, BatteryCharging, ChevronRight, Gauge } from 'lucide-react';
import { DEFAULT_SETTINGS } from '../../data/defaults';
import type {
  CanBusStatus,
  CarTelemetry,
  HomeWidgetStyle,
  TempUnit,
  TpmsUnit,
  WidgetSize,
} from '../../types/launcher';
import { formatNumber, t, useLang } from '../../utils/i18n';
import { convTemp, tempUnitLabel } from '../../utils/obdDiagnostics';
import { getTireSeverity, tpmsUnitShort, type TireSeverity } from '../../utils/tpms';
import { WidgetSizeButton } from './WidgetSizeButton';

interface VehicleTpmsWidgetProps {
  size: WidgetSize;
  widgetStyle?: HomeWidgetStyle;
  telemetry: CarTelemetry;
  canStatus: CanBusStatus;
  tpmsUnit: TpmsUnit;
  tempUnit?: TempUnit;
  vehicleName: string;
  onOpenVehicleView: () => void;
  onCycleSize: () => void;
}

const VALUE_COLOR: Record<TireSeverity, string> = {
  normal: 'text-zinc-900 dark:text-white',
  warn: 'text-amber-600 dark:text-amber-400',
  crit: 'text-rose-600 dark:text-rose-400',
};

const DIVIDER_COLOR: Record<TireSeverity, string> = {
  normal: 'bg-zinc-900/18 dark:bg-white/24',
  warn: 'bg-amber-500/60',
  crit: 'bg-rose-500/70',
};

const WHEEL_GLOW_COLOR: Record<TireSeverity, string> = {
  normal: 'transparent',
  warn: '#f59e0b',
  crit: '#f43f5e',
};

function formatCornerPressure(bar: number | null, unit: TpmsUnit): string {
  if (bar === null || !Number.isFinite(bar)) return '—';
  if (unit === 'psi') {
    return String(Math.round(bar * 14.5038));
  }
  return bar.toFixed(2);
}

function formatCornerTemp(tempC: number | null, tempUnit: TempUnit): string {
  if (tempC === null || !Number.isFinite(tempC)) return '—';
  return String(Math.round(convTemp(tempC, tempUnit)));
}

interface TireCornerCardProps {
  label: string;
  bar: number | null;
  tempC: number | null;
  tpmsUnit: TpmsUnit;
  tempUnit: TempUnit;
  align: 'left' | 'right';
  scale: 'compact' | 'expanded' | 'column' | 'full';
}

const TireCornerCard: React.FC<TireCornerCardProps> = ({
  label,
  bar,
  tempC,
  tpmsUnit,
  tempUnit,
  align,
  scale,
}) => {
  const sev = getTireSeverity(bar);
  const pUnit = tpmsUnitShort(tpmsUnit);
  const tUnit = tempUnitLabel(tempUnit);
  const pressure = formatCornerPressure(bar, tpmsUnit);
  const temp = formatCornerTemp(tempC, tempUnit);

  const pressureSize =
    scale === 'full'
      ? 'text-2xl sm:text-3xl'
      : scale === 'column'
        ? 'text-lg sm:text-xl'
        : scale === 'expanded'
          ? 'text-lg xl:text-xl'
          : 'text-[15px] xl:text-lg';

  const tempSize =
    scale === 'full'
      ? 'text-xl sm:text-2xl'
      : scale === 'column'
        ? 'text-base sm:text-lg'
        : scale === 'expanded'
          ? 'text-base xl:text-[17px]'
          : 'text-[13px] xl:text-[15px]';

  const unitSize = scale === 'full' ? 'text-xs sm:text-sm' : 'text-[10px] xl:text-[11px]';

  return (
    <div
      aria-label={`${label}: ${pressure} ${pUnit}, ${temp} ${tUnit}`}
      className={`min-w-0 flex flex-col ${
        align === 'right' ? 'items-end text-right' : 'items-start text-left'
      }`}
    >
      <div className={`flex items-baseline gap-1 leading-none whitespace-nowrap ${VALUE_COLOR[sev]}`}>
        <span className={`font-display tabular-nums font-semibold tracking-tight ${pressureSize}`}>
          {pressure}
        </span>
        <span className={`${unitSize} font-medium text-zinc-500 dark:text-white/65`}>
          {pUnit}
        </span>
      </div>

      <span
        aria-hidden="true"
        className={`block h-px ${
          scale === 'full' ? 'w-24 sm:w-28 my-2' : 'w-14 xl:w-16 my-1'
        } ${DIVIDER_COLOR[sev]}`}
      />

      <div className="flex items-baseline gap-0.5 leading-none whitespace-nowrap text-zinc-800 dark:text-white/90">
        <span className={`font-display tabular-nums font-medium tracking-tight ${tempSize}`}>
          {temp}
        </span>
        <span className={`${unitSize} font-medium text-zinc-500 dark:text-white/60`}>
          {tUnit}
        </span>
      </div>
    </div>
  );
};

interface HorizontalCarTpmsProps {
  telemetry: CarTelemetry;
  tpmsUnit: TpmsUnit;
  tempUnit: TempUnit;
  scale: 'compact' | 'expanded' | 'column' | 'full';
}

const HorizontalCarTpms: React.FC<HorizontalCarTpmsProps> = ({
  telemetry,
  tpmsUnit,
  tempUnit,
  scale,
}) => {
  const uid = useId().replace(/:/g, '');
  const { tiresBar, headlightsOn, trunkOpen } = telemetry;

  const sevFl = getTireSeverity(tiresBar.fl.bar);
  const sevFr = getTireSeverity(tiresBar.fr.bar);
  const sevRl = getTireSeverity(tiresBar.rl.bar);
  const sevRr = getTireSeverity(tiresBar.rr.bar);

  const beamIntensity = headlightsOn === true ? 0.58 : headlightsOn === false ? 0.22 : 0.34;
  const tailIntensity = trunkOpen === true ? 0.95 : 0.62;

  const bodyGradId = `htpms-body-${uid}`;
  const roofGradId = `htpms-roof-${uid}`;
  const windshieldId = `htpms-ws-${uid}`;
  const rearGlassId = `htpms-rg-${uid}`;
  const edgeTopId = `htpms-et-${uid}`;
  const edgeBotId = `htpms-eb-${uid}`;
  const beamId = `htpms-beam-${uid}`;
  const tailGlowId = `htpms-tail-${uid}`;
  const shadowId = `htpms-shadow-${uid}`;

  // When car faces LEFT: top-left=FL, top-right=RL, bottom-left=FR, bottom-right=RR
  return (
    <div className="relative w-full h-full min-h-0 flex items-center justify-center overflow-hidden select-none">
      {/* Horizontal top-down glossy sedan SVG spanning behind side readouts for seamless light spill */}
      <svg
        viewBox="0 0 360 156"
        aria-label={t('Схема автомобиля и датчиков давления в шинах')}
        className={`pointer-events-none max-w-full max-h-full ${
          scale === 'full'
            ? 'w-[clamp(260px,48vw,500px)] h-auto'
            : scale === 'column'
              ? 'w-[100%] h-auto'
              : scale === 'expanded'
                ? 'w-[96%] h-[138px]'
                : 'w-[98%] h-[110px]'
        }`}
        preserveAspectRatio="xMidYMid meet"
      >
        <defs>
          <radialGradient id={shadowId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#000000" stopOpacity="0.65" />
            <stop offset="70%" stopColor="#000000" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0" />
          </radialGradient>

          <linearGradient id={beamId} x1="1" y1="0.5" x2="0" y2="0.5">
            <stop offset="0%" stopColor="#f8fafc" stopOpacity={beamIntensity} />
            <stop offset="32%" stopColor="#cbd5e1" stopOpacity={beamIntensity * 0.42} />
            <stop offset="100%" stopColor="#94a3b8" stopOpacity="0" />
          </linearGradient>

          <radialGradient id={tailGlowId} cx="12%" cy="50%" r="88%">
            <stop offset="0%" stopColor="#ff222c" stopOpacity={tailIntensity * 0.72} />
            <stop offset="40%" stopColor="#dc2626" stopOpacity={tailIntensity * 0.28} />
            <stop offset="100%" stopColor="#dc2626" stopOpacity="0" />
          </radialGradient>

          <linearGradient id={bodyGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2e3139" />
            <stop offset="18%" stopColor="#121419" />
            <stop offset="50%" stopColor="#07080a" />
            <stop offset="82%" stopColor="#121419" />
            <stop offset="100%" stopColor="#2a2d35" />
          </linearGradient>

          <linearGradient id={roofGradId} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#1d2027" />
            <stop offset="48%" stopColor="#090a0d" />
            <stop offset="100%" stopColor="#14161c" />
          </linearGradient>

          <linearGradient id={windshieldId} x1="0" y1="0.5" x2="1" y2="0.5">
            <stop offset="0%" stopColor="#f1f5f9" stopOpacity="0.48" />
            <stop offset="28%" stopColor="#94a3b8" stopOpacity="0.16" />
            <stop offset="68%" stopColor="#0b0d12" stopOpacity="0.94" />
            <stop offset="100%" stopColor="#050608" stopOpacity="0.98" />
          </linearGradient>

          <linearGradient id={rearGlassId} x1="0" y1="0.5" x2="1" y2="0.5">
            <stop offset="0%" stopColor="#08090c" stopOpacity="0.95" />
            <stop offset="72%" stopColor="#272b34" stopOpacity="0.7" />
            <stop offset="100%" stopColor="#94a3b8" stopOpacity="0.22" />
          </linearGradient>

          <linearGradient id={edgeTopId} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.1" />
            <stop offset="18%" stopColor="#ffffff" stopOpacity="0.42" />
            <stop offset="52%" stopColor="#ffffff" stopOpacity="0.2" />
            <stop offset="86%" stopColor="#f87171" stopOpacity="0.12" />
            <stop offset="100%" stopColor="#ef4444" stopOpacity="0.42" />
          </linearGradient>

          <linearGradient id={edgeBotId} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.08" />
            <stop offset="18%" stopColor="#ffffff" stopOpacity="0.34" />
            <stop offset="52%" stopColor="#ffffff" stopOpacity="0.16" />
            <stop offset="86%" stopColor="#f87171" stopOpacity="0.1" />
            <stop offset="100%" stopColor="#ef4444" stopOpacity="0.38" />
          </linearGradient>
        </defs>

        {/* Ground contact shadow */}
        <ellipse cx="182" cy="79" rx="116" ry="44" fill={`url(#${shadowId})`} />

        {/* Soft headlight beams projecting LEFT */}
        <polygon points="88,48 4,24 4,62 82,62" fill={`url(#${beamId})`} />
        <polygon points="88,108 4,132 4,94 82,94" fill={`url(#${beamId})`} />

        {/* Soft red rear ambient glow projecting RIGHT */}
        <ellipse cx="282" cy="78" rx="68" ry="44" fill={`url(#${tailGlowId})`} />

        {/* Tire severity indicator arcs (only visible on warn/crit) */}
        {sevFl !== 'normal' && (
          <rect
            x="108"
            y="34"
            width="28"
            height="4"
            rx="2"
            fill={WHEEL_GLOW_COLOR[sevFl]}
            opacity="0.95"
          />
        )}
        {sevFr !== 'normal' && (
          <rect
            x="108"
            y="118"
            width="28"
            height="4"
            rx="2"
            fill={WHEEL_GLOW_COLOR[sevFr]}
            opacity="0.95"
          />
        )}
        {sevRl !== 'normal' && (
          <rect
            x="236"
            y="34"
            width="28"
            height="4"
            rx="2"
            fill={WHEEL_GLOW_COLOR[sevRl]}
            opacity="0.95"
          />
        )}
        {sevRr !== 'normal' && (
          <rect
            x="236"
            y="118"
            width="28"
            height="4"
            rx="2"
            fill={WHEEL_GLOW_COLOR[sevRr]}
            opacity="0.95"
          />
        )}

        {/* Aerodynamic side mirrors */}
        <path
          d="M141 42 C141 33, 146 27, 151 28 C153 29, 151 37, 148 42 Z"
          fill="#1f222a"
          stroke="#ffffff"
          strokeOpacity="0.22"
          strokeWidth="0.7"
        />
        <path
          d="M141 114 C141 123, 146 129, 151 128 C153 127, 151 119, 148 114 Z"
          fill="#1f222a"
          stroke="#ffffff"
          strokeOpacity="0.22"
          strokeWidth="0.7"
        />

        {/* Sculpted fastback body shell */}
        <path
          d="M78 78 C78 58, 86 46, 102 42 C116 38, 134 39, 152 40 C176 41, 206 41, 232 39 C252 38, 268 41, 279 49 C287 55, 290 66, 290 78 C290 90, 287 101, 279 107 C268 115, 252 118, 232 117 C206 115, 176 115, 152 116 C134 117, 116 118, 102 114 C86 110, 78 98, 78 78 Z"
          fill={`url(#${bodyGradId})`}
        />

        {/* Studio rim highlights along top and bottom contours */}
        <path
          d="M84 62 C90 48, 104 42, 126 40.5 C158 39.5, 204 41.5, 236 39.5 C256 38.5, 272 42.5, 282 52"
          fill="none"
          stroke={`url(#${edgeTopId})`}
          strokeWidth="1.25"
          strokeLinecap="round"
        />
        <path
          d="M84 94 C90 108, 104 114, 126 115.5 C158 116.5, 204 114.5, 236 116.5 C256 117.5, 272 113.5, 282 104"
          fill="none"
          stroke={`url(#${edgeBotId})`}
          strokeWidth="1.15"
          strokeLinecap="round"
        />

        {/* Hood sculpted lines */}
        <path
          d="M86 64 C100 58, 118 55, 138 51"
          fill="none"
          stroke="#ffffff"
          strokeOpacity="0.18"
          strokeWidth="0.9"
          strokeLinecap="round"
        />
        <path
          d="M86 92 C100 98, 118 101, 138 105"
          fill="none"
          stroke="#ffffff"
          strokeOpacity="0.16"
          strokeWidth="0.9"
          strokeLinecap="round"
        />
        <path
          d="M90 78 L128 78"
          fill="none"
          stroke="#ffffff"
          strokeOpacity="0.06"
          strokeWidth="0.8"
          strokeLinecap="round"
        />

        {/* Side shoulder window slivers */}
        <path
          d="M150 46 L246 47 C236 52, 166 53, 150 46 Z"
          fill="#0a0c10"
          stroke="#ffffff"
          strokeOpacity="0.12"
          strokeWidth="0.6"
        />
        <path
          d="M150 110 L246 109 C236 104, 166 103, 150 110 Z"
          fill="#0a0c10"
          stroke="#ffffff"
          strokeOpacity="0.12"
          strokeWidth="0.6"
        />

        {/* Swept front windshield with soft bright studio reflection */}
        <path
          d="M140 49 C129 64, 129 92, 140 107 L170 100 C162 88, 162 68, 170 56 Z"
          fill={`url(#${windshieldId})`}
          stroke="#ffffff"
          strokeOpacity="0.14"
          strokeWidth="0.7"
        />

        {/* Panoramic curved roof */}
        <path
          d="M172 56 C192 53, 214 53, 234 57 L234 99 C214 103, 192 103, 172 100 C165 88, 165 68, 172 56 Z"
          fill={`url(#${roofGradId})`}
          stroke="#ffffff"
          strokeOpacity="0.09"
          strokeWidth="0.7"
        />

        {/* Tapered fastback rear glass */}
        <path
          d="M236 57 C250 61, 263 67, 268 78 C263 89, 250 95, 236 99 C240 87, 240 69, 236 57 Z"
          fill={`url(#${rearGlassId})`}
          stroke="#ffffff"
          strokeOpacity="0.11"
          strokeWidth="0.65"
        />

        {/* Front LED headlight accents */}
        <path
          d="M84 56 C86 49, 92 44, 100 43"
          fill="none"
          stroke="#ffffff"
          strokeOpacity={headlightsOn === false ? 0.35 : 0.78}
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <path
          d="M84 100 C86 107, 92 112, 100 113"
          fill="none"
          stroke="#ffffff"
          strokeOpacity={headlightsOn === false ? 0.35 : 0.78}
          strokeWidth="1.5"
          strokeLinecap="round"
        />

        {/* Curved glowing red taillights */}
        <path
          d="M273 46.5 C282 50.5, 288 59, 289.5 68"
          fill="none"
          stroke="#ff2a33"
          strokeOpacity={tailIntensity}
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        <path
          d="M273 109.5 C282 105.5, 288 97, 289.5 88"
          fill="none"
          stroke="#ff2a33"
          strokeOpacity={tailIntensity}
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        <path
          d="M274 47.2 C282 51, 287.6 59, 289 67.5"
          fill="none"
          stroke="#fca5a5"
          strokeOpacity={tailIntensity * 0.75}
          strokeWidth="0.9"
          strokeLinecap="round"
        />
        <path
          d="M274 108.8 C282 105, 287.6 97, 289 88.5"
          fill="none"
          stroke="#fca5a5"
          strokeOpacity={tailIntensity * 0.75}
          strokeWidth="0.9"
          strokeLinecap="round"
        />
      </svg>

      {/* 4-corner TPMS readouts overlaying cleanly around the car */}
      <div
        className={`absolute inset-0 z-10 grid grid-cols-2 grid-rows-2 pointer-events-none ${
          scale === 'full'
            ? 'p-4 sm:p-6'
            : scale === 'column'
              ? 'p-1.5'
              : scale === 'expanded'
                ? 'px-3.5 py-2'
                : 'px-2.5 py-1'
        }`}
      >
        {/* Top-left: Front Left (FL) */}
        <div className="flex items-start justify-start">
          <TireCornerCard
            label={t('ПЛ')}
            bar={tiresBar.fl.bar}
            tempC={tiresBar.fl.tempC}
            tpmsUnit={tpmsUnit}
            tempUnit={tempUnit}
            align="left"
            scale={scale}
          />
        </div>

        {/* Top-right: Rear Left (RL) */}
        <div className="flex items-start justify-end">
          <TireCornerCard
            label={t('ЗЛ')}
            bar={tiresBar.rl.bar}
            tempC={tiresBar.rl.tempC}
            tpmsUnit={tpmsUnit}
            tempUnit={tempUnit}
            align="right"
            scale={scale}
          />
        </div>

        {/* Bottom-left: Front Right (FR) */}
        <div className="flex items-end justify-start">
          <TireCornerCard
            label={t('ПП')}
            bar={tiresBar.fr.bar}
            tempC={tiresBar.fr.tempC}
            tpmsUnit={tpmsUnit}
            tempUnit={tempUnit}
            align="left"
            scale={scale}
          />
        </div>

        {/* Bottom-right: Rear Right (RR) */}
        <div className="flex items-end justify-end">
          <TireCornerCard
            label={t('ЗП')}
            bar={tiresBar.rr.bar}
            tempC={tiresBar.rr.tempC}
            tpmsUnit={tpmsUnit}
            tempUnit={tempUnit}
            align="right"
            scale={scale}
          />
        </div>
      </div>
    </div>
  );
};

export const VehicleTpmsWidget = React.memo<VehicleTpmsWidgetProps>(({
  size,
  widgetStyle = 'compact',
  telemetry,
  canStatus,
  tpmsUnit,
  tempUnit = 'c',
  vehicleName,
  onOpenVehicleView,
  onCycleSize,
}) => {
  useLang();
  const isExpandedStyle = widgetStyle === 'expanded';
  const protocolLabel = canStatus.protocol || t('Подключено');
  const chargeLabel = t(
    'Заряд {}',
    telemetry.batterySoc !== null ? `${telemetry.batterySoc}%` : '—',
  );
  const statusSubtitle = canStatus.connected
    ? `CAN: ${protocolLabel} · ${chargeLabel}`
    : t('CAN / OBD-II не подключен');

  return (
    <section
      className={`md-card flex flex-col justify-between h-full overflow-hidden ${
        size === 'full'
          ? 'p-4 sm:p-6 gap-2 min-h-0'
          : size === 'compact'
            ? isExpandedStyle
              ? 'px-3 pt-2.5 pb-2.5 gap-1 min-h-[172px] md:min-h-0'
              : 'px-2.5 pt-1.5 pb-1.5 gap-0 min-h-[144px] md:min-h-0'
            : isExpandedStyle
              ? 'p-4 gap-2 min-h-0'
              : 'p-3 gap-1.5 min-h-0'
      }`}
    >
      {/* Top Header */}
      <div className="flex items-center justify-between gap-2 shrink-0 min-h-[24px]">
        <div className="min-w-0">
          <h3
            className={`font-display font-bold text-zinc-900 dark:text-zinc-100 truncate ${
              size === 'full'
                ? 'text-xl'
                : size === 'compact' && !isExpandedStyle
                  ? 'text-xs'
                  : 'text-sm sm:text-base'
            }`}
          >
            {!vehicleName.trim() || vehicleName.trim() === DEFAULT_SETTINGS.vehicleName
              ? t(DEFAULT_SETTINGS.vehicleName)
              : vehicleName.trim()}
          </h3>
          {(size !== 'compact' || isExpandedStyle) && (
            <p className="text-[11px] text-zinc-600 dark:text-zinc-400 font-mono-tabular truncate">
              {statusSubtitle}
            </p>
          )}
        </div>

        <div className={`flex items-center gap-1.5 shrink-0 ${size === 'compact' && !isExpandedStyle ? '-my-1 -mr-1' : ''}`}>
          <WidgetSizeButton size={size} onCycle={onCycleSize} />
          {(size !== 'compact' || isExpandedStyle) && (
            <button
              type="button"
              onClick={onOpenVehicleView}
              className="min-h-[32px] px-2.5 rounded-xl text-[11px] font-medium text-zinc-700 dark:text-zinc-300 bg-zinc-100 dark:bg-[#333742] hover:bg-zinc-200 dark:hover:bg-zinc-700 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
            >
              OBD/CAN
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* COMPACT (1/6): Horizontal sculpted car + 4-corner pressure & temperature */}
      {size === 'compact' && (
        <div className="flex-1 min-h-0 flex items-center justify-center overflow-hidden">
          <HorizontalCarTpms
            telemetry={telemetry}
            tpmsUnit={tpmsUnit}
            tempUnit={tempUnit}
            scale={isExpandedStyle ? 'expanded' : 'compact'}
          />
        </div>
      )}

      {/* COLUMN (1/3): Horizontal car TPMS + SOC / 12V + Doors/Lights summary */}
      {size === 'column' && (
        <div className="flex-1 min-h-0 flex flex-col items-center justify-between gap-2 overflow-hidden">
          <div className="flex-1 min-h-0 flex items-center justify-center w-full">
            <HorizontalCarTpms
              telemetry={telemetry}
              tpmsUnit={tpmsUnit}
              tempUnit={tempUnit}
              scale="column"
            />
          </div>

          <div className="grid grid-cols-2 gap-1.5 w-full shrink-0">
            <div className="bg-zinc-50 dark:bg-[#333742] rounded-xl p-2 text-left">
              <div className="text-[11px] text-zinc-600 dark:text-zinc-400">{t('Заряд / Обороты')}</div>
              <div className="font-mono-tabular text-xs font-bold text-zinc-900 dark:text-zinc-100">
                {telemetry.batterySoc !== null
                  ? `${telemetry.batterySoc}%`
                  : telemetry.rpm !== null
                    ? `${telemetry.rpm} rpm`
                    : '—'}
              </div>
            </div>
            <div className="bg-zinc-50 dark:bg-[#333742] rounded-xl p-2 text-left">
              <div className="text-[11px] text-zinc-600 dark:text-zinc-400">{t('Сеть 12V')}</div>
              <div className="font-mono-tabular text-xs font-bold text-zinc-900 dark:text-zinc-100">
                {telemetry.voltage12v !== null ? t('{} В', telemetry.voltage12v.toFixed(1)) : t('— В')}
              </div>
            </div>
            <div className="col-span-2 bg-zinc-50 dark:bg-[#333742] rounded-xl px-2.5 py-1.5 flex items-center justify-between text-[11px] text-zinc-600 dark:text-zinc-400">
              <span>
                {t('Двери')}:{' '}
                <strong className="text-zinc-900 dark:text-zinc-100">
                  {telemetry.doorsLocked === null ? '—' : telemetry.doorsLocked ? t('Закрыты') : t('Открыты')}
                </strong>
              </span>
              <span>
                {t('Свет')}:{' '}
                <strong className="text-zinc-900 dark:text-zinc-100">
                  {telemetry.headlightsOn === null ? '—' : telemetry.headlightsOn ? t('Вкл') : t('Выкл')}
                </strong>
              </span>
            </div>
          </div>
        </div>
      )}

      {/* FULL (6/6): Complete Vehicle & CAN Diagnostic Dashboard */}
      {size === 'full' && (
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[minmax(200px,0.72fr)_minmax(0,1.6fr)_minmax(200px,0.72fr)] items-center gap-4 py-2">
          <div className="grid grid-cols-2 md:grid-cols-1 gap-2.5">
            <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700">
              <div className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
                <BatteryCharging className="w-4 h-4 text-[var(--accent-color)]" />
                {t('Батарея / Заряд')}
              </div>
              <div className="font-mono-tabular text-2xl font-bold text-zinc-900 dark:text-zinc-100 mt-1">
                {telemetry.batterySoc !== null ? `${telemetry.batterySoc}%` : '—'}
              </div>
              <div className="text-xs text-zinc-600 dark:text-zinc-400">
                {t('Бортсеть 12V')}: {telemetry.voltage12v !== null ? t('{} В', telemetry.voltage12v.toFixed(1)) : t('— В')}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700">
              <div className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
                <Activity className="w-4 h-4 text-[var(--accent-color)]" />
                {t('Шина CAN / OBD-II')}
              </div>
              <div className="font-mono-tabular text-base font-bold text-zinc-900 dark:text-zinc-100 mt-1 truncate">
                {canStatus.connected ? canStatus.adapterName : t('Не подключено')}
              </div>
              <div className="text-xs text-zinc-600 dark:text-zinc-400">
                DTC:{' '}
                {canStatus.dtcCount === null
                  ? '—'
                  : canStatus.dtcCount === 0
                    ? t('0 ошибок')
                    : canStatus.dtcCodes.join(', ')}{' '}
                · {t('Одометр')}:{' '}
                {telemetry.odometerKm !== null
                  ? t('{} км', formatNumber(telemetry.odometerKm))
                  : '—'}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-center h-full min-h-[220px]">
            <HorizontalCarTpms
              telemetry={telemetry}
              tpmsUnit={tpmsUnit}
              tempUnit={tempUnit}
              scale="full"
            />
          </div>

          <div className="grid grid-cols-2 md:grid-cols-1 gap-2.5">
            <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700">
              <div className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
                <Gauge className="w-4 h-4 text-[var(--accent-color)]" />
                {t('Трансмиссия и температуры')}
              </div>
              <div className="font-mono-tabular text-xl font-bold text-zinc-900 dark:text-zinc-100 mt-1">
                {t('Селектор')}: {telemetry.gear ?? '—'} ·{' '}
                {telemetry.rpm !== null ? `${telemetry.rpm} rpm` : '— rpm'}
              </div>
              <div className="text-xs text-zinc-600 dark:text-zinc-400">
                {t('ОЖ')}: {telemetry.coolantTempC !== null ? `${Math.round(convTemp(telemetry.coolantTempC, tempUnit))}${tempUnitLabel(tempUnit)}` : '—'} · {t('Улица')}:{' '}
                {telemetry.outsideTempC !== null ? `${Math.round(convTemp(telemetry.outsideTempC, tempUnit))}${tempUnitLabel(tempUnit)}` : '—'} · {t('Салон')}:{' '}
                {telemetry.cabinTempC !== null ? `${Math.round(convTemp(telemetry.cabinTempC, tempUnit))}${tempUnitLabel(tempUnit)}` : '—'}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700">
              <div className="text-xs text-zinc-600 dark:text-zinc-400">{t('Периметр и оптика CAN')}</div>
              <div className="text-sm font-bold text-zinc-900 dark:text-zinc-100 mt-1">
                {t('Двери')}:{' '}
                {telemetry.doorsLocked === null
                  ? '—'
                  : telemetry.doorsLocked
                    ? t('Закрыты')
                    : t('Открыты')}{' '}
                · {t('Багажник')}:{' '}
                {telemetry.trunkOpen === null ? '—' : telemetry.trunkOpen ? t('Открыт') : t('Закрыт')}
              </div>
              <div className="text-xs text-zinc-600 dark:text-zinc-400">
                {t('Фары')}:{' '}
                {telemetry.headlightsOn === null
                  ? '—'
                  : telemetry.headlightsOn
                    ? t('Включены')
                    : t('Выключены')}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
});
