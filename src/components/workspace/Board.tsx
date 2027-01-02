import React, { useLayoutEffect, useRef, useState } from 'react';
import { t } from '../../utils/i18n';
import { defaultStyle, type Grid, type Cell } from '../../utils/workspace';
import type { WidgetId, WidgetSize } from '../../types/launcher';
import { computeNearestMaintenanceItem } from '../../utils/maintenance';
import { convTemp, tempUnitLabel } from '../../utils/obdDiagnostics';
import { MapWidget } from '../widgets/MapWidget';
import {
  Clock,
  Apps,
  Place,
  Weather,
  WeatherCard,
  Music,
  Metrics,
  SpeedLimit,
  Vehicle,
  stats,
  type Props,
} from './Widgets';
export type Render = (id: WidgetId, size: WidgetSize) => React.ReactNode;
export function useBox() {
  const ref = useRef<HTMLDivElement>(null);
  const [box, set] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current!;
    const sync = () => {
      const w = el.clientWidth,
        h = el.clientHeight;
      if (w && h) set((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    sync();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(sync) : null;
    observer?.observe(el);
    window.addEventListener('resize', sync);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', sync);
    };
  }, []);
  return { ref, ...box };
}
export function MapPanel({ p, mode = '' }: Props & { mode?: string }) {
  const { speed, unit } = stats(p);
  return (
    <div className="ws-region">
      <MapWidget
        size="column"
        workspace
        gps={p.gps}
        telemetrySpeedKmh={p.workspace!.speed}
        isDark={p.isDark}
        onOpenMaps={p.onOpenMaps}
        speedUnit={p.vehicleSettings.speedUnit}
        osmRoadInfo={p.osmRoadInfo}
      />
      {(mode === 'wide' || mode === 'portrait') && (
        <div className="ws-sign">
          {mode === 'wide' && (
            <span>
              {speed ?? '—'}
              <small>{unit}</small>
            </span>
          )}
          <SpeedLimit p={p} />
        </div>
      )}
    </div>
  );
}

function Summary({ p, id }: Props & { id: WidgetId }) {
  let label: string,
    value: string,
    note: string,
    open = () => p.onToggleExpandWidget(id);
  if (id === 'maintenance') {
    const item = computeNearestMaintenanceItem({
      now: p.now,
      telemetry: p.telemetry,
      maintenanceSettings: p.maintenanceSettings,
      firstAidSettings: p.firstAidSettings,
      weather: p.weather,
      language: p.language,
      distanceUnit: p.vehicleSettings.distanceUnit,
      speedUnit: p.vehicleSettings.speedUnit,
    });
    label = t('Ближайшее ТО');
    value = item?.title ?? t('Всё в норме');
    note = item?.detail ?? t('Срочных работ не требуется');
  } else if (id === 'eco') {
    const score = p.ecoSummary;
    label = t('Эко-рейтинг');
    value = score?.sampleCount ? String(Math.round(score.score)) : '—';
    note = score?.sampleCount ? '/ 100' : t('Ожидание');
  } else {
    const unit = p.tempUnit ?? 'c',
      temp = p.obdState?.values.tmp ?? p.telemetry.coolantTempC;
    label = t('Прогрев двигателя');
    value = temp == null ? '—' : Math.round(convTemp(temp, unit)) + ' ' + tempUnitLabel(unit);
    note = temp == null ? t('Ожидание датчика ОЖ') : t('Температура ОЖ');
  }
  return (
    <button className="ws-card ws-compact" data-summary={id} onClick={open}>
      <span>{label}</span>
      <strong>{value}</strong>
      <span>{note}</span>
    </button>
  );
}
function Tile({ p, c, preview, render }: Props & { c: Cell; preview: boolean; render: Render }) {
  const { w, h, ref } = useBox(),
    id = c.widget;
  const tiny = w < 1.34 * h,
    ratio = w / h;
  const diagnostics = ['eco', 'maintenance', 'engine_warmup'].includes(id);
  const column = id === 'eco' ? ratio <= 1.15 : tiny;
  const tallEco = id === 'eco' && ratio < 0.76;
  const [mw, mh] =
    id === 'eco'
      ? column
        ? [288, tallEco ? 396 : 298]
        : [262, 178]
      : id === 'engine_warmup'
        ? column
          ? [304, 260]
          : [300, 152]
        : id === 'maintenance'
          ? column
            ? [284, 238]
            : [275, 150]
          : id === 'apps'
            ? [330, 228]
            : id === 'map'
              ? [660, 460]
              : id === 'media' && ratio > 2
                ? [660, 160]
                : id === 'clock_weather' || id === 'clock'
                  ? [320, 220]
                  : id === 'speed_trip'
                    ? [340, 300]
                    : [390, 240];
  const tailored = ['media', 'clock', 'clock_weather', 'speed_trip', 'vehicle_tpms', 'apps', 'map'].includes(
    id,
  );
  const compact = diagnostics && (w < 254 || h < 146 || Math.min(w / mw, h / mh) < 0.87);
  const scale =
    compact || (id === 'apps' && (w < 330 || h < 228))
      ? 1
      : tailored || diagnostics
        ? Math.min(w / mw, h / mh) || 1
        : 1;
  const native = id.startsWith('android_');
  const node = () => {
    if (compact) return <Summary p={p} id={id} />;
    if (id === 'weather') return <WeatherCard p={p} width={w} height={h} />;
    if (id === 'media') return <Music p={p} layout={ratio > 2 ? 'strip' : tiny ? 'mini' : 'card'} />;
    if (id === 'clock' || id === 'clock_weather')
      return (
        <div
          className="ws-card ws-mini-clock"
          style={
            {
              '--clock-size': Math.min(94, (w / scale) * 0.276, (h / scale) * 0.352) + 'px',
            } as React.CSSProperties
          }
        >
          <Place p={p} />
          <Clock p={p} />
          {id !== 'clock' && <Weather p={p} />}
        </div>
      );
    if (id === 'speed_trip') return <Metrics p={p} layout="speed" />;
    if (id === 'vehicle_tpms') return <Vehicle p={p} />;
    if (id === 'apps') return <Apps p={p} compact={w < 330 || h < 228} iconsOnly={w < 220 || h < 126} />;
    if (id === 'map') return <MapPanel p={p} />;
    if (preview && native)
      return (
        <div className="ws-card ws-native-preview">
          <strong>{t('Карточка {}', id.slice(-1))}</strong>
          <span>{t('Виджеты и приложения Android')}</span>
        </div>
      );
    return (
      <div className="ws-card ws-stock" data-density={tallEco ? 'full' : column ? 'square' : 'short'}>
        {render(id, column ? 'column' : 'compact')}
      </div>
    );
  };
  return (
    <div
      className="ws-fit"
      ref={ref}
      style={{
        opacity: (c.opacity ?? defaultStyle.opacity) / 100,
        borderRadius: c.radius ?? defaultStyle.radius,
      }}
    >
      {w > 0 && (
        <div
          inert={preview}
          style={
            native && !preview
              ? { width: '100%', height: '100%' }
              : {
                  transform: 'scale(' + scale + ')',
                  transformOrigin: '0 0',
                  width: w / scale,
                  height: h / scale,
                }
          }
        >
          {node()}
        </div>
      )}
    </div>
  );
}
export function Board({
  p,
  grid,
  render,
  preview = false,
  overlay,
  children,
}: Props & {
  grid: Grid;
  render: Render;
  preview?: boolean;
  overlay?: (c: Cell) => React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div
      className="ws-board"
      style={{
        gridTemplateColumns: 'repeat(' + grid.cols + ',minmax(0,1fr))',
        gridTemplateRows: 'repeat(' + grid.rows + ',minmax(0,1fr))',
      }}
    >
      {children}
      {grid.cells.map((c) => (
        <div
          key={c.widget}
          className="ws-tile"
          data-widget={c.widget}
          style={{ gridArea: [c.y + 1, c.x + 1, 'span ' + c.h, 'span ' + c.w].join(' / ') }}
        >
          <Tile p={p} c={c} render={render} preview={preview} />
          {overlay?.(c)}
        </div>
      ))}
    </div>
  );
}
