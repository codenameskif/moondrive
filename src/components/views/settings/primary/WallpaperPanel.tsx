import { SettingsChoice } from '../../../SettingsChoice';
import { useFrameSize } from '../../../workspace/WorkspacePicker';
import { initialWorkspace, pageFor } from '../../../../utils/workspace';
import React, { useState, useContext, useEffect, useRef } from 'react';
import { t } from '../../../../utils/i18n';
import type { BackgroundStyle as Bg, LauncherSettings } from '../../../../types/launcher';
import {
  photo,
  initial,
  resolveWall,
  frameId,
  bounded,
  raster,
  type Photo,
  type Frame,
  type Wallpaper,
} from '../../../../utils/wallpaper';
import { loadPhoto, deletePhoto, importPhoto } from '../../../../utils/wallPhotos';
import { AdaptiveWall, WallContext } from '../../../AdaptiveWall';
import { LauncherBackground } from '../../../LauncherBackground';
import type { DisplayTabProps } from './DisplayTab';

const button = 'bg-zinc-100 dark:bg-[#262626] px-3 rounded-xl min-h-[44px] text-xs font-medium';
type Props = Pick<DisplayTabProps, 'settings' | 'onUpdateSettings' | 'isDark'> & {
  items: ReadonlyArray<{ id: Bg; title: string }>;
};
export function WallpaperPanel({ settings: s, onUpdateSettings: update, isDark, items }: Props) {
  const [open, toggle] = useState(false);
  const [target, setTarget] = useState<'common' | 'day' | 'night' | 'desk'>('common');
  const [ready, setReady] = useState<Photo[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, error] = useState(false);
  const { low } = useContext(WallContext);
  const theme = s.themeSettings,
    w = theme.wallpaper ?? {};
  const {shape} = useFrameSize();
  const desk = pageFor(s.workspace ?? initialWorkspace(),shape);
  const [removing,confirmRemoval]=useState<Photo>();
  const slots: Photo[] = ['photo1', 'photo2'];
  useEffect(() => {
    if (!open) return;
    let current = true;
    function refresh() {
      Promise.all(slots.map(async (k) => ((await loadPhoto(k, 'tiny').catch(() => undefined)) ? k : null))).then(
        (a) => {
          if (current) setReady(a.filter((k): k is Photo => !!k));
        },
      );
    }
    refresh();
    window.addEventListener('md-wall-change', refresh);
    return () => {
      current = false;
      window.removeEventListener('md-wall-change', refresh);
    };
  }, [open]);
  const choices = [...items, ...slots.map((id, i) => ({ id, title: t('Моё фото') + ' ' + (i + 1) }))];
  const night = target === 'night' || (target !== 'day' && isDark);
  const common = theme.backgroundStyle ?? 'orbit';
  const selected = target === 'common' ? common : target === 'desk' ? desk.wall : w[target];
  const k = selected || resolveWall(theme, night);
  const id = frameId(k, night);
  function patch(changes: Partial<Wallpaper>) {
    update((p) => ({
      ...p,
      themeSettings: { ...p.themeSettings, wallpaper: { ...p.themeSettings.wallpaper, ...changes } },
    }));
  }
  function choose(bg?: Bg) {
    if (target === 'desk')
      update((p) => ({
        ...p,
        workspace: {
          ...(p.workspace ?? initialWorkspace()),
          pages: (p.workspace ?? initialWorkspace()).pages.map(d=>d.id===desk.id?{...d,wall:bg}:d),
        },
      }));
    else if (target === 'common')
      update((p) => ({ ...p, themeSettings: { ...p.themeSettings, backgroundStyle: bg ?? 'orbit' } }));
    else patch({ [target]: bg });
  }
  async function change(slot: Photo, file?: File) {
    confirmRemoval(undefined);
    error(false);
    setBusy(true);
    try {
      if (file) {
        await importPhoto(slot, file, low);
        choose(slot);
      } else {
        await deletePhoto(slot);
        update((p) => withoutSlot(p, slot));
      }
    } catch {
      error(true);
    } finally {
      setBusy(false);
    }
  }
  const active = resolveWall(theme, isDark, desk.wall);
  return (
    <div className="text-xs space-y-2" data-setting="view-bg">
      <button
        type="button"
        aria-expanded={open}
        className={button + ' w-full text-left'}
        onClick={() => toggle(!open)}
      >
        {t('Адаптивные обои')} · {choices.find((x) => x.id === active)?.title} {open ? '−' : '+'}
      </button>
      {open && (
        <div className="space-y-3 p-3 rounded-xl bg-zinc-50 dark:bg-[#191919]">
          <label className="flex items-center gap-2 min-h-[44px]">
            <input type="checkbox" checked={!!w.all} onChange={(e) => patch({ all: e.target.checked })} />
            {t('Общие обои на всех рабочих столах')}
          </label>
          <label className="flex items-center gap-2 min-h-[44px]">
            <input
              type="checkbox"
              checked={!!w.contrast}
              onChange={(e) => patch({ contrast: e.target.checked })}
            />
            {t('Автоконтраст под текстом')}
          </label>
          <SettingsChoice
            className={button + ' w-full'}
            aria-label={t('Назначение фона')}
            value={target}
            onValue={choice=> setTarget(choice as typeof target)}
          >
            <option value="common">{t('Общий фон')}</option>
            <option value="day">{t('Светлая тема')}</option>
            <option value="night">{t('Тёмная тема')}</option>
            <option value="desk">
              {t('Рабочий стол')} · {desk?.name}
            </option>
          </SettingsChoice>
          <SettingsChoice
            className={button + ' w-full'}
            aria-label={t('Выбрать обои')}
            value={selected || ''}
            onValue={choice=> choose((choice as Bg) || undefined)}
          >
            {target !== 'common' && <option value="">{t('Наследовать')}</option>}
            {choices.map((o) => (
              <option key={o.id} value={o.id} disabled={photo(o.id) && !ready.includes(o.id)}>
                {o.title}
              </option>
            ))}
          </SettingsChoice>
          <p className="opacity-80">
            {w.all
              ? t('Индивидуальные фоны сохранены и временно отключены.')
              : t('Приоритет выбора — рабочий стол, тема, общий фон.')}
          </p>
          {slots.map((slot, i) => (
            <div key={slot} className="flex gap-2 flex-wrap items-center">
              <label className={button + ' relative flex items-center overflow-hidden cursor-pointer'}>
                {t('Моё фото')} {i + 1} · {ready.includes(slot) ? t('Заменить') : t('Добавить')}
                <input
                  type="file"
                  accept="image/jpeg,image/webp,image/png"
                  disabled={busy}
                  className="absolute inset-0 opacity-0 w-full"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) void change(slot, file);
                  }}
                />
              </label>
              {ready.includes(slot) && (removing===slot ? <>
                <span>{t('Удалить копию фото из MoonDrive?')}</span>
                <button type="button" className={button} onClick={()=>confirmRemoval(undefined)}>{t('Отмена')}</button>
                <button type="button" disabled={busy} className={button+' text-red-500'} onClick={()=>change(slot)}>{t('Удалить')}</button>
              </> :
                <button type="button" disabled={busy} className={button} onClick={() => confirmRemoval(slot)}>
                  {t('Удалить')}
                </button>
              )}
            </div>
          ))}
          <p className="opacity-80">{t('Фото хранятся на этом устройстве и не входят в резервную копию.')}</p>
          {failed && (
            <p role="alert">{t('Не удалось сохранить фото. Проверьте формат, размер и свободную память.')}</p>
          )}
          {photo(k) && !ready.includes(k) ? (
            <p>{t('Добавьте фото заново. Пока показана Сакура.')}</p>
          ) : (
            <Editor
              key={id}
              kind={k}
              dark={night}
              frame={w.frames?.[id] ?? initial(k)}
              save={(f) => patch({ frames: { ...w.frames, [id]: f } })}
            />
          )}
        </div>
      )}
    </div>
  );
}
function withoutSlot(p: LauncherSettings, k: Photo) {
  const theme = p.themeSettings,
    w = theme.wallpaper || {},
    frames = { ...w.frames };
  delete frames[frameId(k, true)];
  delete frames[frameId(k, false)];
  return {
    ...p,
    themeSettings: {
      ...theme,
      backgroundStyle: theme.backgroundStyle === k ? ('orbit' as const) : theme.backgroundStyle,
      wallpaper: {
        ...w,
        frames,
        day: w.day === k ? undefined : w.day,
        night: w.night === k ? undefined : w.night,
      },
    },
    workspace:p.workspace && {...p.workspace,pages:p.workspace.pages.map(d=>d.wall===k?{...d,wall:undefined}:d)},
    cockpitSettings: {
      ...p.cockpitSettings,
      desktops: p.cockpitSettings.desktops.map((d) => (d.background === k ? { ...d, background: null } : d)),
    },
  };
}
function Editor({
  kind,
  dark,
  frame,
  save,
}: {
  kind: Bg;
  dark: boolean;
  frame: Frame;
  save: (f: Frame) => void;
}) {
  const [f, set] = useState(frame);
  const drag = useRef<{ id: number; x: number; y: number; f: Frame } | null>(null);
  const ctx = useContext(WallContext);
  return (
    <div className="space-y-2">
      <div
        data-wall-editor={kind}
        className="relative overflow-hidden rounded-xl bg-zinc-200 dark:bg-zinc-800"
        style={{ touchAction: 'none', height: 'clamp(116px,27vh,230px)' }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, f };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || d.id !== e.pointerId) return;
          const el = e.currentTarget,
            img = el.querySelector('img'),
            w = el.clientWidth,
            h = el.clientHeight;
          const ratio = img?.naturalHeight ? img.naturalWidth / img.naturalHeight : w / h;
          const dx = Math.max(w, h * ratio) * d.f.zoom - w,
            dy = Math.max(h, w / ratio) * d.f.zoom - h;
          set({
            ...d.f,
            x: dx > 1 ? bounded(d.f.x - ((e.clientX - d.x) * 100) / dx, 0, 100) : d.f.x,
            y: dy > 1 ? bounded(d.f.y - ((e.clientY - d.y) * 100) / dy, 0, 100) : d.f.y,
          });
        }}
        onLostPointerCapture={() => (drag.current = null)}
      >
        {raster(kind) ? (
          <AdaptiveWall kind={kind} night={dark} edit={f} />
        ) : (
          <WallContext.Provider value={{ ...ctx, dark, options: { frames: { [frameId(kind, dark)]: f } } }}>
            <LauncherBackground style={kind} preview idPrefix="wall-editor" />
          </WallContext.Provider>
        )}
      </div>
      <p>
        {dark ? t('Тёмная тема') : t('Светлая тема')} · {t('Увеличьте масштаб и перетащите фон пальцем.')}
      </p>
      {(['zoom', 'dim'] as const).map((key) => (
        <label className="flex items-center gap-2 min-h-[44px]" key={key}>
          {key === 'zoom' ? t('Масштаб') : t('Затемнение')}
          <input
            className="min-w-0 flex-1"
            type="range"
            min={key === 'zoom' ? 1 : 0}
            max={key === 'zoom' ? 3 : 80}
            step={key === 'zoom' ? 0.05 : 1}
            value={f[key]}
            onChange={(e) => set({ ...f, [key]: Number(e.target.value) })}
          />
          {Math.round(f[key] * (key === 'zoom' ? 100 : 1))}%
        </label>
      ))}
      <div className="flex gap-2 flex-wrap">
        <button
          type="button"
          className={button}
          onClick={() => {
            const base = initial(kind);
            set(base);
            save(base);
          }}
        >
          {t('Сбросить положение')}
        </button>
        <button
          type="button"
          className={button}
          disabled={JSON.stringify(f) === JSON.stringify(frame)}
          onClick={() => save(f)}
        >
          {t('Сохранить кадр')}
        </button>
      </div>
    </div>
  );
}
