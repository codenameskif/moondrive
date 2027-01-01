import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { t } from '../../utils/i18n';
import type {
  BackgroundStyle,
  DockPosition,
  DockItemId,
  NetworkLiveStatus,
  WidgetId,
  WidgetSize,
} from '../../types/launcher';
import type { DetectedProblem } from '../../utils/driverBriefing';
import { HomeAlertsButton } from '../widgets/HomeAlertsButton';
import { MapWidget } from '../widgets/MapWidget';
import {
  Clock,
  Apps,
  Hero,
  Place,
  Weather,
  WeatherCard,
  Status,
  Paper,
  Music,
  Metrics,
  SpeedLimit,
  Vehicle,
  stats,
  type Props,
} from './Widgets';
import {
  defaultStyle,
  gridFor,
  shapeOf,
  pageFor,
  papers,
  type WorkspaceSettings,
  type Cell,
  type Grid,
} from '../../utils/workspace';
import { useLauncherOverlay } from '../LauncherOverlayContext';
import { Editor } from './Editor';
import './workspace.css';

export type WorkspaceProps = {
  settings: WorkspaceSettings;
  editing: boolean;
  closeEditor: () => void;
  sharedWall: boolean;
  stopTrip?: () => void;
  save: (next: WorkspaceSettings) => void;
  dock: React.ReactNode;
  dockPosition: DockPosition;
  network: NetworkLiveStatus;
  wifi?: boolean;
  shuffle: boolean;
  toggleShuffle: () => void;
  speed: number | null;
  city?: string | null;
  status: boolean;
  demoBlocked: boolean;
  action: (id: DockItemId) => void;
  userWall?: BackgroundStyle;
  briefing: React.ReactNode;
  started: boolean;
};
type Render = (id: WidgetId, size: WidgetSize) => React.ReactNode;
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
function MapPanel({ p, mode = '' }: Props & { mode?: string }) {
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
function Dial({ p, rpm = false }: Props & { rpm?: boolean }) {
  const { speed, unit, fmt } = stats(p),
    val = rpm ? (p.telemetry.rpm ?? p.obdState?.values.rpm) : speed;
  const max = rpm ? 8000 : Math.max(160, Math.ceil((speed ?? 0) / 80) * 80);
  const pct = Math.max(0, Math.min(1, (val ?? 0) / max));
  const point = (i: number, r: number) => {
    const a = ((i * 6.4 - 128) * Math.PI) / 180;
    return { x: 192 + Math.sin(a) * r, y: 192 - Math.cos(a) * r };
  };
  const path =
    'M' +
    point(0, 166).x +
    ' ' +
    point(0, 166).y +
    ' A166 166 0 1 1 ' +
    point(40, 166).x +
    ' ' +
    point(40, 166).y;
  const tint = rpm ? 'var(--hot)' : '#63d6ff';
  const gear = p.obdState?.values.gear;
  return (
    <button className={'ws-dial ' + (rpm ? 'ws-rpm' : '')} onClick={p.onOpenVehicleView}>
      <svg viewBox="0 0 384 384" width="100%" height="100%">
        <path d={path} stroke="var(--dial-track)" strokeWidth="7" fill="none" />
        {val != null && (
          <>
            <path
              d={path}
              pathLength="100"
              stroke={tint}
              strokeLinecap="round"
              strokeWidth="7"
              fill="none"
              strokeDasharray={pct * 100 + ' 101'}
            />
            <circle cx={point(40 * pct, 166).x} cy={point(40 * pct, 166).y} r="5" fill="currentColor" />
          </>
        )}
        {Array.from({ length: 41 }, (_, i) => {
          const a = point(i, 154),
            b = point(i, i % 5 ? 148 : 141),
            pos = point(i, 123);
          return (
            <g key={i} fill={rpm && i >= 33 ? tint : 'var(--ink)'}>
              <line
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke={rpm && i >= 33 ? tint : 'currentColor'}
                opacity={i % 5 ? 0.72 : 1}
                strokeWidth={i % 5 ? 1.4 : 2.6}
              />
              {i % 5 === 0 && (
                <text x={pos.x} y={pos.y + 6} textAnchor="middle">
                  {(i * max) / (40 * (rpm ? 1000 : 1))}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <span>
        <b>{fmt(val)}</b>
        {rpm ? t('об/мин') : unit}
      </span>
      {rpm ? (
        <small>
          <b>{gear != null ? '≈' + gear : (p.telemetry.gear ?? '—')}</b>
          {t('Передача')}
        </small>
      ) : (
        <SpeedLimit p={p} />
      )}
    </button>
  );
}
function Factory({ p, theme, wall }: Props & { theme: string; wall: BackgroundStyle }) {
  if (theme === 'original')
    return (
      <>
        <Hero p={p} />
        <div className="ws-row">
          <Music p={p} />
          <Apps p={p} />
          <Metrics p={p} />
        </div>
      </>
    );
  if (theme === 'portrait')
    return (
      <>
        <div className="ws-intro">
          <Place p={p} />
          <Clock p={p} />
          <Weather p={p} />
        </div>
        <div className="ws-row">
          <MapPanel p={p} mode={theme} />
          <Music p={p} layout="strip" />
          <Metrics p={p} layout="portrait" />
        </div>
      </>
    );
  if (theme === 'cockpit')
    return (
      <div className="ws-row">
        <div className="ws-dials">
          <Dial p={p} />
          <div className="ws-center">
            <button onClick={p.onOpenVehicleView}>
              <i style={{ background: p.canStatus.connected ? '#64daba' : '#999' }} />
              {p.canStatus.connected ? t('OBD подключён') : t('OBD не подключён')}
            </button>
            <Vehicle p={p} full />
          </div>
          <Dial p={p} rpm />
        </div>
        <Metrics layout="cockpit" p={p} />
        <Music p={p} layout="bar" />
      </div>
    );
  const wide = theme === 'wide';
  return (
    <div className="ws-row">
      {wide && (
        <div className="ws-col">
          <div className="ws-banner">
            <Paper kind={wall} />
            <Clock p={p} />
            <button aria-label={t('Календарь')} onClick={p.onOpenCalendar}>
              <CalendarDays />
            </button>
          </div>
          <Music p={p} />
        </div>
      )}
      <MapPanel p={p} mode={theme} />
      <div className="ws-col">
        {wide ? <Vehicle p={p} /> : <Music p={p} />}
        <Metrics p={p} layout={wide ? 'card' : 'speed'} />
      </div>
    </div>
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
  const scale = tailored || diagnostics ? Math.min(w / mw, h / mh) || 1 : 1;
  const native = id.startsWith('android_');
  const node = () => {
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
    if (id === 'apps') return <Apps p={p} />;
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
export function Workspace({
  home: p,
  ctx,
  renderWidget,
  alerts,
}: {
  home: Props['p'];
  ctx: WorkspaceProps;
  renderWidget: Render;
  alerts: readonly DetectedProblem[];
}) {
  const { ref, w, h } = useBox(),
    shape = shapeOf(w, h),
    s = ctx.settings,
    page = pageFor(s, shape),
    grid = React.useMemo(() => gridFor(page, shape, w, h), [page, shape, w, h]),
    theme = grid ? 'custom' : page.theme;
  const editing = ctx.editing;
  const { openWorkspaceEditor } = useLauncherOverlay();
  const hold = useRef<{ x: number; y: number; timer: number } | null>(null);
  const cancelHold = React.useCallback(() => {
    if (hold.current) window.clearTimeout(hold.current.timer);
    hold.current = null;
  }, []);
  const startHold = (e: React.PointerEvent) => {
    cancelHold();
    if (
      editing ||
      blocked ||
      !e.isPrimary ||
      e.button !== 0 ||
      (e.target as Element).closest(
        'button,a,input,[role=button],.ws-map,.ws-dock,.ws-tile,[data-gesture-ignore=true]',
      )
    )
      return;
    hold.current = {
      x: e.clientX,
      y: e.clientY,
      timer: window.setTimeout(() => {
        hold.current = null;
        openWorkspaceEditor?.();
      }, 650),
    };
  };
  const blocked = ctx.demoBlocked || (ctx.speed ?? 0) > 5 || s.locked;
  useLayoutEffect(() => {
    cancelHold();
    window.addEventListener('blur', cancelHold);
    return () => {
      window.removeEventListener('blur', cancelHold);
      cancelHold();
    };
  }, [blocked, editing, shape, cancelHold]);
  useEffect(() => {
    if (!editing) return;
    if (blocked) {
      ctx.closeEditor();
      return;
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') ctx.closeEditor();
    };
    window.addEventListener('md:workspace-home', ctx.closeEditor);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('md:workspace-home', ctx.closeEditor);
      window.removeEventListener('keydown', key);
    };
  }, [editing, blocked, ctx.closeEditor]);
  const tall = theme === 'portrait' || (theme === 'custom' && shape === 'portrait'),
    wide = theme === 'wide' || (theme === 'custom' && shape === 'wide');
  const base = tall ? 720 : wide ? 1920 : 1280,
    bottom = ctx.dockPosition === 'bottom',
    reserve = bottom && !tall ? 98 : 0;
  const scale = Math.min(w / base, h / ((tall ? 1140 : 656) + reserve)) || 1;
  const height = Math.min(h / scale - reserve, tall ? 2000 : 960);
  const header = theme !== 'original' && theme !== 'portrait';
  const wall = (!ctx.sharedWall && page.wall) || ctx.userWall || papers[page.theme];
  return (
    <div
      ref={ref}
      data-workspace={theme}
      onPointerDown={startHold}
      onPointerMove={(e) => {
        const d = hold.current;
        if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 10) cancelHold();
      }}
      onPointerUp={cancelHold}
      onPointerLeave={cancelHold}
      onPointerCancel={cancelHold}
      className={'ws ' + (!p.isDark ? 'ws-day' : '')}
    >
      {w > 0 &&
        (editing ? (
          <Editor
            boardWidth={base - (tall ? 38 : 118)}
            boardHeight={height - 76 - (tall ? (bottom ? 125 : 20) : 18)}
            key={shape}
            p={p}
            shape={shape}
            w={w}
            h={h}
            close={ctx.closeEditor}
            render={renderWidget}
          />
        ) : (
          <>
            <Paper kind={wall} />
            <div
              className={'ws-stage ws-' + theme + ' ws-side-' + ctx.dockPosition + (tall ? ' ws-tall' : '')}
              style={{
                width: base,
                height,
                top: (h - (height + reserve) * scale) / 2,
                left: (w - base * scale) / 2,
                transform: 'scale(' + scale + ')',
              }}
            >
              <div className="ws-dock">{ctx.dock}</div>
              <div className="ws-body">
                {(!ctx.started || alerts.length > 0) && (
                  <div className="ws-alert">
                    {(!ctx.started && ctx.briefing) || (
                      <HomeAlertsButton problems={alerts} onOpenWarnings={p.onOpenWarnings} compact />
                    )}
                  </div>
                )}
                {header && ctx.started && !alerts.length && (
                  <div className="ws-head">
                    <Place p={p} />
                    <Weather p={p} />
                  </div>
                )}
                {ctx.stopTrip && (
                  <button className="ws-stop" aria-label={t('Остановить демо-поездку')} onClick={ctx.stopTrip}>
                    ■ {t('Стоп')}
                  </button>
                )}
                <Status p={p} clock={header && theme !== 'wide'} />
                {grid ? (
                  <div className="ws-row">
                    <Board p={p} grid={grid} render={renderWidget} />
                  </div>
                ) : (
                  <Factory p={p} wall={wall} theme={theme} />
                )}
              </div>
            </div>
          </>
        ))}
    </div>
  );
}
