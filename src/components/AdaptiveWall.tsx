import React, { useContext, useState, useEffect, useRef } from 'react';
import type { BackgroundStyle as Bg } from '../types/launcher';
import {
  budget,
  contrast,
  frameId,
  initial,
  photo,
  raster,
  type Wallpaper,
  type Frame,
} from '../utils/wallpaper';
import { loadPhoto, type Size } from '../utils/wallPhotos';
const sources = import.meta.glob('../assets/{images,walls}/*.{webp,jpg}', {
  eager: true,
  import: 'default',
}) as Record<string, string>;
export const WallContext = React.createContext<{ dark: boolean; low: boolean; options?: Wallpaper }>({
  dark: false,
  low: false,
});
function asset(k: Bg, dark: boolean, size: Size) {
  if (!raster(k)) return undefined;
  const name = k === 'dragon' ? (dark ? 'dragon_final_dark' : 'dragon_light_final') : k;
  const part =
    size === 'full'
      ? '/images/' + name + (k === 'dragon' ? '_' : '_bg.')
      : size === 'tiny' && ['sakura', 'redmoon'].includes(k)
        ? '/images/' + name + '_preview.'
        : '/walls/' + name + '-' + size + '.';
  return Object.entries(sources).find(([p]) => p.includes(part))?.[1];
}
function usePhoto(k: Bg, size: Size) {
  const [url, set] = useState<{ key: string; url: string }>();
  useEffect(() => {
    if (!photo(k)) return;
    let version = 0,
      last = '';
    function refresh() {
      if (!photo(k)) return;
      const v = ++version;
      loadPhoto(k, size)
        .catch(() => undefined)
        .then((blob) => {
          if (version !== v) return;
          if (last) URL.revokeObjectURL(last);
          last = blob ? URL.createObjectURL(blob) : '';
          set({ key: k + size, url: last });
        });
    }
    refresh();
    window.addEventListener('md-wall-change', refresh);
    return () => {
      version++;
      window.removeEventListener('md-wall-change', refresh);
      if (last) URL.revokeObjectURL(last);
    };
  }, [k, size]);
  return url?.key === k + size ? url.url : '';
}
type Props = {
  kind: Bg;
  hero?: boolean;
  driving?: boolean;
  preview?: boolean;
  edit?: Frame;
  night?: boolean;
  children?: (url: string, dark: boolean, frame: Frame) => React.ReactNode;
};
export function AdaptiveWall({ kind, hero, preview, night, edit, children, driving }: Props) {
  const ctx = useContext(WallContext);
  const dark = night ?? ctx.dark;
  const ref = useRef<HTMLDivElement>(null);
  const f = edit ?? ctx.options?.frames?.[frameId(kind, dark)] ?? initial(kind);
  const [res, resSet] = useState<Size>('small');
  const size = preview ? 'tiny' : ctx.low ? 'small' : res;
  const custom = usePhoto(kind, size);
  const src = photo(kind) ? custom || asset('sakura', dark, size) : asset(kind, driving || dark, size);
  const auto = !!ctx.options?.contrast && !driving && !preview && !edit && raster(kind);
  const [shade, setShade] = useState('');
  useEffect(() => {
    const el = ref.current;
    if (!el || preview || !raster(kind)) return;
    function measure() {
      if (!el) return;
      resSet(budget(el.clientWidth, el.clientHeight, window.devicePixelRatio || 1, ctx.low, f.zoom));
    }
    measure();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    observer?.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [ctx.low, f.zoom, preview, kind]);
  useEffect(() => {
    const el = ref.current,
      img = el?.querySelector<HTMLImageElement>('img[src]');
    if (!auto || !img || !el) return;
    const update = () => {
      if (!img.complete || !img.naturalWidth) return;
      try {
        const c = document.createElement('canvas');
        c.width = 24;
        c.height = 12;
        const g = c.getContext('2d');
        if (!g) return;
        const a = el.getBoundingClientRect(),
          b = img.getBoundingClientRect();
        if (!a.width || !a.height) return;
        const s = Math.max(b.width / img.naturalWidth, b.height / img.naturalHeight);
        const w = img.naturalWidth * s,
          h = img.naturalHeight * s;
        const flip = kind === 'kitsune';
        if (flip) {
          g.translate(24, 0);
          g.scale(-1, 1);
        }
        g.drawImage(
          img,
          (((flip ? a.right - b.right : b.left - a.left) + ((b.width - w) * f.x) / 100) * 24) / a.width,
          ((b.top - a.top + ((b.height - h) * f.y) / 100) * 12) / a.height,
          (w * 24) / a.width,
          (h * 12) / a.height,
        );
        const data = g.getImageData(0, 0, 24, 12).data;
        const areas = hero
          ? ['.vision-hero-clock', '.vision-hero-actions']
          : ['.vision-hero-clock', '.vision-hero-actions', '[data-widget-slot]'];
        const root = hero ? el.parentElement : el.closest('.md-shell');
        const targets = Array.from(root?.querySelectorAll(areas.join(',')) ?? [])
          .map((x) => x.getBoundingClientRect())
          .filter((x) => x.width && x.height);
        const zones = targets.length
          ? targets.slice(0, 10)
          : [
              new DOMRect(a.left, a.top, a.width * 0.44, a.height * 0.7),
              new DOMRect(a.left + a.width * 0.6, a.top, a.width * 0.4, a.height * 0.75),
            ];
        const layers: string[] = [];
        for (const r of zones) {
          let y = 0,
            n = 0;
          for (let j = 0; j < 12; j++)
            for (let i = 0; i < 24; i++) {
              const px = a.left + ((i + 0.5) * a.width) / 24,
                py = a.top + ((j + 0.5) * a.height) / 12;
              if (px < r.left || px > r.right || py < r.top || py > r.bottom) continue;
              const o = (j * 24 + i) * 4;
              y += data[o] * 0.213 + data[o + 1] * 0.715 + data[o + 2] * 0.072;
              n++;
            }
          const alpha = n ? contrast(y / n, dark) : 0;
          if (alpha > 0.01)
            layers.push(
              'radial-gradient(ellipse ' +
                r.width * 0.84 +
                'px ' +
                r.height * 0.92 +
                'px at ' +
                (r.left - a.left + r.width / 2) +
                'px ' +
                (r.top - a.top + r.height / 2) +
                'px,rgba(' +
                (dark ? '0,0,0,' : '255,255,255,') +
                alpha +
                ') 30%,transparent 100%)',
            );
        }
        setShade(layers.join(','));
      } catch {
        setShade('');
      }
    };
    const obs = typeof ResizeObserver === 'function' ? new ResizeObserver(update) : null;
    obs?.observe(el);
    img.addEventListener('load', update);
    update();
    return () => {
      obs?.disconnect();
      img.removeEventListener('load', update);
    };
  }, [auto, src, kind, dark, hero, f.x, f.y, f.zoom]);
  const pos = f.x + '% ' + f.y + '%';
  const mirrored = kind === 'kitsune';
  const content = children ? (
    children(src ?? '', dark, f)
  ) : (
    <img
      alt=""
      src={src}
      style={{
        width: '100%',
        height: '100%',
        objectFit: 'cover',
        objectPosition: mirrored ? 100 - f.x + '% ' + f.y + '%' : pos,
        transform: mirrored ? 'scaleX(-1)' : undefined,
      }}
    />
  );
  return (
    <div
      ref={ref}
      aria-hidden="true"
      data-wall-art={kind}
      style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}
    >
      <div
        style={{
          width: '100%',
          height: '100%',
          transform: f.zoom === 1 ? undefined : 'scale(' + f.zoom + ')',
          transformOrigin: pos,
        }}
      >
        {content}
      </div>
      {hero && raster(kind) && (
        <div className="wall-gradient" data-art={kind} style={{ position: 'absolute', inset: 0 }} />
      )}
      {f.dim > 0 && (
        <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,' + f.dim / 100 + ')' }} />
      )}
      {auto && shade && <div style={{ position: 'absolute', inset: 0, backgroundImage: shade }} />}
    </div>
  );
}
