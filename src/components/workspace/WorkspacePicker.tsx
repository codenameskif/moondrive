import { useLayoutEffect, useState } from 'react';
import { CheckCircle2, Lock, Pencil } from 'lucide-react';
import { t } from '../../utils/i18n';
import { initialWorkspace, gridFor, pageFor, shapeOf, papers, type Theme } from '../../utils/workspace';
import { resolveWall } from '../../utils/wallpaper';
import { useLauncherOverlay } from '../LauncherOverlayContext';
import { FeatureHelp } from '../FeatureHelp';
import { Paper } from './Widgets';
import type { DisplayTabProps } from '../views/settings/primary/DisplayTab';
import original from './previews/01-Vision-Original.webp';
import panorama from './previews/02-Panorama.webp';
import wide from './previews/03-UltraWide.webp';
import portrait from './previews/04-Portrait.webp';
import cockpit from './previews/05-Cockpit.webp';

const covers: Record<Theme, string> = { original, panorama, wide, portrait, cockpit };
export function useFrameSize() {
  const { frameEl } = useLauncherOverlay();
  const read = () => ({
    w: frameEl?.clientWidth || window.innerWidth,
    h: frameEl?.clientHeight || window.innerHeight,
  });
  const [size, setSize] = useState(read);
  useLayoutEffect(() => {
    const sync = () => setSize(read());
    sync();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(sync);
    if (frameEl) observer?.observe(frameEl);
    window.addEventListener('resize', sync);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', sync);
    };
  }, [frameEl]);
  return { ...size, shape: shapeOf(size.w, size.h) };
}
export function WorkspacePicker({
  settings,
  onUpdateSettings: update,
  isDark,
}: Omit<DisplayTabProps, 'nightReason'>) {
  const { openWorkspaceEditor, workspaceMoving } = useLauncherOverlay();
  const { w, h, shape } = useFrameSize();
  const s = settings.workspace ?? initialWorkspace();
  const active = pageFor(s, shape);
  const theme = settings.themeSettings;
  return (
    <section className="space-y-3" data-workspace-picker="">
      <div className="flex flex-wrap gap-2 items-center">
        <h3 className="font-semibold text-sm">{t('Макет главного экрана')}</h3>
        <FeatureHelp topic="workspace" />
        <button
          type="button"
          data-editor=""
          className="ml-auto flex items-center gap-2 text-white rounded-xl px-4 min-h-[44px] text-sm font-medium disabled:opacity-50"
          style={{ background: 'var(--accent-color)' }}
          disabled={workspaceMoving}
          onClick={() =>
            s.locked
              ? update((p) => ({ ...p, workspace: { ...(p.workspace ?? s), locked: false } }))
              : openWorkspaceEditor?.()
          }
        >
          {s.locked ? <Lock size={16} /> : <Pencil size={16} />}
          {s.locked ? t('Разблокировать') : t('Редактор')}
        </button>
      </div>
      {workspaceMoving && <p className="text-xs">{t('Редактор доступен на стоянке.')}</p>}
      <div
        className="grid gap-2"
        style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,162px),1fr))' }}
      >
        {s.pages.map((page) => {
          const selected = active.id === page.id;
          const grid = gridFor(page, shape, w, h);
          const wall = resolveWall(theme, isDark, page.wall);
          return (
            <button
              type="button"
              key={page.id}
              aria-pressed={selected}
              data-page={page.id}
              className="rounded-2xl text-left p-1.5 min-w-0 bg-zinc-100 dark:bg-white/5 border-2"
              style={{ borderColor: selected ? 'var(--accent-color)' : 'transparent' }}
              onClick={() =>
                update((p) => {
                  const ws = p.workspace ?? initialWorkspace();
                  return {
                    ...p,
                    workspace: { ...ws, enabled: true, selected: { ...ws.selected, [shape]: page.id } },
                  };
                })
              }
            >
              <div
                className="relative overflow-hidden rounded-xl bg-zinc-900"
                style={{ aspectRatio: '16/9', minHeight: 70 }}
                aria-hidden="true"
              >
                {grid ? (
                  <>
                    <Paper
                      kind={
                        wall === 'orbit' && !page.wall && !theme.wallpaper?.all ? papers[page.theme] : wall
                      }
                      preview
                    />
                    <div
                      className="absolute inset-2 grid gap-1"
                      style={{
                        gridTemplateColumns: 'repeat(' + grid.cols + ',1fr)',
                        gridTemplateRows: 'repeat(' + grid.rows + ',1fr)',
                      }}
                    >
                      {grid.cells.map((c) => (
                        <div
                          key={c.widget}
                          className="rounded bg-white/70 dark:bg-zinc-800/90 border border-white/30"
                          style={{ gridArea: [c.y + 1, c.x + 1, 'span ' + c.h, 'span ' + c.w].join(' / ') }}
                        />
                      ))}
                    </div>
                  </>
                ) : (
                  <img
                    alt=""
                    src={covers[page.theme]}
                    className="absolute inset-0 w-full h-full object-contain"
                  />
                )}
              </div>
              <span className="flex items-center gap-1 px-1 pt-1.5 pb-0.5 font-medium text-xs">
                <span className="truncate flex-1">{page.name}</span>
                {selected && <CheckCircle2 size={16} style={{ color: 'var(--accent-color)' }} />}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
