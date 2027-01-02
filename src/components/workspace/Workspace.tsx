import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { CalendarDays } from 'lucide-react';
import { t } from '../../utils/i18n';
import type { BackgroundStyle, DockPosition, DockItemId, NetworkLiveStatus } from '../../types/launcher';
import type { DetectedProblem } from '../../utils/driverBriefing';
import { HomeAlertsButton } from '../widgets/HomeAlertsButton';
import {
  Clock,
  Apps,
  Hero,
  Place,
  Weather,
  Paper,
  Music,
  Metrics,
  SpeedLimit,
  Vehicle,
  stats,
  type Props,
} from './Widgets';
import { gridFor, shapeOf, pageFor, papers, type WorkspaceSettings } from '../../utils/workspace';
import { useLauncherOverlay } from '../LauncherOverlayContext';
import { Status } from './Status';
import { Board, MapPanel, useBox, type Render } from './Board';
const Editor = React.lazy(() => import('./Editor').then((m) => ({ default: m.Editor })));
import './workspace.css';

export type WorkspaceProps = {
  settings: WorkspaceSettings;
  editing: boolean;
  closeEditor: () => void;
  sharedWall: boolean;
  stopTrip?: () => void;
  save: (next: WorkspaceSettings, useLocalWall?: boolean) => void;
  draft: React.MutableRefObject<import('./Editor').Draft | null>;
  dock: React.ReactNode;
  dockPosition: DockPosition;
  network: NetworkLiveStatus;
  wifi?: boolean;
  shuffle: boolean;
  toggleShuffle: () => void;
  speed: number | null;
  city?: string | null;
  status: boolean;
  bar: import('../../types/launcher').StatusBarSettings;
  moving: boolean;
  demoBlocked: boolean;
  action: (id: DockItemId) => void;
  userWall?: BackgroundStyle;
  briefing: React.ReactNode;
  started: boolean;
};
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
  const blocked = ctx.demoBlocked || ctx.moving || s.locked;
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
        (editing && !blocked ? (
          <React.Suspense fallback={<Paper kind={wall} />}>
            <Editor
              boardWidth={base - (tall ? 38 : 118)}
              boardHeight={height - 76 - (tall ? (bottom ? 125 : 20) : 18)}
              p={p}
              shape={shape}
              w={w}
              h={h}
              close={ctx.closeEditor}
              render={renderWidget}
            />
          </React.Suspense>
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
                  <button
                    className="ws-stop"
                    aria-label={t('Остановить демо-поездку')}
                    onClick={ctx.stopTrip}
                  >
                    ■ {t('Стоп')}
                  </button>
                )}
                <Status p={p} warnings={alerts.length} />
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
