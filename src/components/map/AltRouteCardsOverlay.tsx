import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Map as MapLibreMap } from 'maplibre-gl';
import type { MapRouteResult } from '../../utils/mapRouting';
import {
  buildDefaultHudExclusionRects,
  findUniqueAltSegments,
  formatAltRouteCardCopy,
  isCardRectClear,
  placeAltRouteCards,
  type AltCardSize,
  type AltRouteCardCopy,
  type ScreenPx,
} from '../../utils/altCardLayout';
import { useLang } from '../../utils/i18n';

export interface AltRouteCardsOverlayProps {
  map: MapLibreMap | null;
  routes: MapRouteResult[];
  selectedRouteIndex: number;
  onSelectRouteIndex?: (idx: number) => void;
  theme: 'dark' | 'light';
  enabled: boolean;
}

interface PositionedCard {
  copy: AltRouteCardCopy;
  x: number;
  y: number;
}

const TAIL_HEIGHT = 7;

function DoubleChevronIcon({ direction }: { direction: 'down' | 'up' | 'equal' }) {
  if (direction === 'equal') {
    return (
      <svg
        width="13"
        height="13"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <path d="M3.5 5.5h9" />
        <path d="M3.5 10.5h9" />
      </svg>
    );
  }
  const d =
    direction === 'down'
      ? 'M3.5 4.2 8 8.4l4.5-4.2M3.5 8.6 8 12.8l4.5-4.2'
      : 'M3.5 11.8 8 7.6l4.5 4.2M3.5 7.4 8 3.2l4.5 4.2';
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}

/**
 * Interactive on-map alternative route pills (inspired by Horizon-Maps `AltCard.kt`):
 * - Anchored strictly along each alternative's unique divergence stretch
 * - Never overlaps junctions, other pills, or HUD panels
 * - Preserves prior index while its rank remains optimal so cards stay steady on pan/tilt
 */
export const AltRouteCardsOverlay: React.FC<AltRouteCardsOverlayProps> = ({
  map,
  routes,
  selectedRouteIndex,
  onSelectRouteIndex,
  theme,
  enabled,
}) => {
  const lang = useLang();
  const prevIndicesRef = useRef<number[]>([]);
  const rafRef = useRef<number | null>(null);
  const [positioned, setPositioned] = useState<PositionedCard[]>([]);

  const altData = useMemo(() => {
    if (!enabled || routes.length < 2) return null;
    const activeRoute = routes[selectedRouteIndex] ?? routes[0];
    if (!activeRoute || activeRoute.coords.length < 2) return null;

    const segments = findUniqueAltSegments(routes, selectedRouteIndex);
    if (segments.length === 0) return null;

    const copies = segments.map((seg) =>
      formatAltRouteCardCopy(seg.routeIndex, routes[seg.routeIndex], activeRoute),
    );

    // Estimate card half-widths accurately from localized text length so pills never collide
    const sizes: AltCardSize[] = copies.map((c) => {
      const textChars = Math.max(c.heading.length, c.subtext.length);
      const width = Math.min(206, Math.max(124, 48 + textChars * 6.8 + 14));
      return { halfW: width / 2, height: 46 + TAIL_HEIGHT };
    });

    // Downsample active route for fast screen-space collision checks
    const activeCoords = activeRoute.coords;
    const maxActivePts = 120;
    const activeSample: [number, number][] =
      activeCoords.length <= maxActivePts
        ? activeCoords
        : Array.from({ length: maxActivePts }, (_, i) =>
            activeCoords[Math.round((i * (activeCoords.length - 1)) / (maxActivePts - 1))],
          );

    return { segments, copies, sizes, activeSample };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, routes, selectedRouteIndex, lang]);

  useEffect(() => {
    // Reset anti-jump indices whenever the set of routes or active index changes
    prevIndicesRef.current = [];
  }, [routes, selectedRouteIndex]);

  useEffect(() => {
    if (!map || !altData || !enabled) {
      setPositioned([]);
      return;
    }

    const recompute = () => {
      rafRef.current = null;
      const container = map.getContainer();
      const width = container.clientWidth;
      const height = container.clientHeight;
      if (width < 80 || height < 80) {
        setPositioned([]);
        return;
      }

      const blocked = buildDefaultHudExclusionRects(width, height);
      const linesPx: ScreenPx[][] = altData.segments.map((seg) =>
        seg.coords.map(([lat, lng]) => {
          const p = map.project([lng, lat]);
          return { x: p.x, y: p.y };
        }),
      );
      const activePx: ScreenPx[] = altData.activeSample.map(([lat, lng]) => {
        const p = map.project([lng, lat]);
        return { x: p.x, y: p.y };
      });

      const picks = placeAltRouteCards(
        linesPx,
        activePx,
        altData.sizes,
        {
          width,
          height,
          scale: 1,
          isClear: (x, y, hw, tall) => isCardRectClear(x, y, hw, tall, blocked),
        },
        prevIndicesRef.current,
      );
      prevIndicesRef.current = picks;

      const next: PositionedCard[] = [];
      for (let i = 0; i < picks.length; i += 1) {
        const ptIdx = picks[i];
        if (ptIdx < 0) continue;
        const pt = linesPx[i][ptIdx];
        if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue;
        next.push({
          copy: altData.copies[i],
          x: Math.round(pt.x * 10) / 10,
          y: Math.round(pt.y * 10) / 10,
        });
      }
      setPositioned(next);
    };

    const schedule = () => {
      if (rafRef.current !== null) return;
      rafRef.current = requestAnimationFrame(recompute);
    };

    recompute();
    map.on('move', schedule);
    map.on('zoom', schedule);
    map.on('rotate', schedule);
    map.on('pitch', schedule);
    map.on('resize', schedule);

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      map.off('move', schedule);
      map.off('zoom', schedule);
      map.off('rotate', schedule);
      map.off('pitch', schedule);
      map.off('resize', schedule);
    };
  }, [map, altData, enabled]);

  if (!enabled || positioned.length === 0) return null;

  const isDark = theme === 'dark';

  return (
    <div
      data-gesture-ignore="true"
      className="pointer-events-none absolute inset-0 z-[5] overflow-hidden"
    >
      {positioned.map(({ copy, x, y }) => {
        const badgeCls =
          copy.tone === 'faster'
            ? 'bg-emerald-500 text-white'
            : copy.tone === 'slower'
              ? 'bg-amber-400 text-[#1b1405]'
              : 'bg-slate-500 text-white';
        const subCls =
          copy.tone === 'faster'
            ? isDark
              ? 'text-emerald-300'
              : 'text-emerald-700'
            : copy.tone === 'slower'
              ? isDark
                ? 'text-amber-300'
                : 'text-amber-700'
              : isDark
                ? 'text-zinc-400'
                : 'text-zinc-500';
        const surfaceCls = isDark
          ? 'bg-[#14171D]/96 text-zinc-100 shadow-[0_10px_26px_rgba(0,0,0,0.48)]'
          : 'bg-white/97 text-zinc-900 shadow-[0_10px_26px_rgba(15,23,42,0.22)]';
        const tailColor = isDark ? 'rgba(20,23,29,0.96)' : 'rgba(255,255,255,0.97)';

        return (
          <button
            key={copy.routeIndex}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelectRouteIndex?.(copy.routeIndex);
            }}
            style={{
              transform: `translate(${x}px, ${y}px) translate(-50%, -100%)`,
            }}
            aria-label={`${copy.heading}, ${copy.subtext}`}
            className="pointer-events-auto absolute top-0 left-0 flex flex-col items-center cursor-pointer active:scale-95 transition-[opacity,transform] duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-color)] rounded-2xl"
          >
            <div className={`rounded-2xl px-2.5 py-1.5 flex items-center gap-2 ${surfaceCls}`}>
              <span
                className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${badgeCls}`}
              >
                <DoubleChevronIcon
                  direction={
                    copy.tone === 'faster'
                      ? 'down'
                      : copy.tone === 'slower'
                        ? 'up'
                        : 'equal'
                  }
                />
              </span>
              <div className="flex flex-col items-start text-left leading-tight whitespace-nowrap">
                <span className="text-[12.5px] font-bold font-mono-tabular tracking-tight">
                  {copy.heading}
                </span>
                <span className={`text-[10.5px] font-semibold font-mono-tabular ${subCls}`}>
                  {copy.subtext}
                </span>
              </div>
            </div>
            <span
              aria-hidden="true"
              style={{
                width: 0,
                height: 0,
                borderLeft: '7px solid transparent',
                borderRight: '7px solid transparent',
                borderTop: `${TAIL_HEIGHT}px solid ${tailColor}`,
                marginTop: '-1px',
                filter: isDark
                  ? 'drop-shadow(0 3px 3px rgba(0,0,0,0.35))'
                  : 'drop-shadow(0 3px 3px rgba(15,23,42,0.14))',
              }}
            />
          </button>
        );
      })}
    </div>
  );
};
