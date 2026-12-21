import React, { useEffect, useMemo, useState } from 'react';
import type { FirstAidSettings } from '../../types/launcher';
import { t, useLang } from '../../utils/i18n';
import {
  evaluateTourniquetTimer,
  formatTourniquetDuration,
  summarizeFirstAid,
} from '../../utils/firstAid';
import type { MaintenanceUrgencyLevel } from '../../utils/maintenance';
import type { MaintenanceModalTarget } from '../modals/NearestMaintenanceModal';

interface HomeFirstAidWidgetProps {
  now: Date;
  firstAidSettings?: FirstAidSettings;
  onOpenKit?: () => void;
  onOpenTarget?: (target: MaintenanceModalTarget) => void;
}

function barColorClass(level: MaintenanceUrgencyLevel): string {
  switch (level) {
    case 'crit':
      return 'bg-red-500/70';
    case 'warn':
    case 'info':
      return 'bg-amber-500/75';
    default:
      return 'bg-zinc-900/35 dark:bg-white/40';
  }
}

export const HomeFirstAidWidget = React.memo<HomeFirstAidWidgetProps>(({
  now,
  firstAidSettings,
  onOpenKit,
  onOpenTarget,
}) => {
  const lang = useLang();
  const timerRunning = Boolean(firstAidSettings?.tourniquetTimer?.running);
  const [liveTickMs, setLiveTickMs] = useState<number>(() => now.getTime());

  useEffect(() => {
    setLiveTickMs(now.getTime());
  }, [now]);

  useEffect(() => {
    if (!timerRunning) return;
    setLiveTickMs(Date.now());
    const id = window.setInterval(() => {
      setLiveTickMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  const viewState = useMemo(() => {
    if (!firstAidSettings || !firstAidSettings.showOnHome) return null;

    const tEval = evaluateTourniquetTimer(firstAidSettings.tourniquetTimer, liveTickMs);
    if (tEval.running) {
      return {
        title: t('Аптечка · Жгут'),
        detail: tEval.overLimit
          ? t('Превышен · {}', formatTourniquetDuration(tEval.elapsedSec))
          : t('Таймер · {}', formatTourniquetDuration(tEval.elapsedSec)),
        level: (tEval.overLimit ? 'crit' : 'warn') as MaintenanceUrgencyLevel,
      };
    }

    const summary = summarizeFirstAid(firstAidSettings, now);

    if (summary.critCount > 0) {
      return {
        title:
          summary.critCount === 1 && summary.worstItem
            ? t('Аптечка: {}', t(summary.worstItem.name))
            : t('Аптечка: просрочено {}', summary.critCount),
        detail:
          summary.critCount === 1 && summary.worstItem
            ? summary.worstItem.eval.label
            : summary.worstItem
              ? `${t(summary.worstItem.name)} · ${summary.worstItem.eval.shortLabel}`
              : t('Просрочено позиций: {}', summary.critCount),
        level: 'crit' as MaintenanceUrgencyLevel,
      };
    }

    if (summary.warnCount > 0) {
      return {
        title:
          summary.warnCount === 1 && summary.worstItem
            ? t('Аптечка: {}', t(summary.worstItem.name))
            : t('Аптечка: истекает {}', summary.warnCount),
        detail:
          summary.warnCount === 1 && summary.worstItem
            ? summary.worstItem.eval.label
            : summary.worstItem
              ? `${t(summary.worstItem.name)} · ${summary.worstItem.eval.shortLabel}`
              : t('До 30 дн.: {}', summary.warnCount),
        level: 'warn' as MaintenanceUrgencyLevel,
      };
    }

    if (summary.kitTotalCount === 0) {
      const hasAnyGear = summary.gearMissingCount < summary.gearTotalCount;
      return {
        title: t('Аптечка'),
        detail: hasAnyGear
          ? t('Состав не заполнен · не хватает {}', summary.gearMissingCount)
          : t('Состав не заполнен'),
        level: 'ok' as MaintenanceUrgencyLevel,
      };
    }

    if (summary.gearMissingCount > 0) {
      return {
        title: t('Аптечка и комплект'),
        detail: t('Не хватает позиций: {}', summary.gearMissingCount),
        level: 'warn' as MaintenanceUrgencyLevel,
      };
    }

    if (summary.kitInfoCount > 0 && summary.worstItem) {
      return {
        title: t('Аптечка'),
        detail: `${t(summary.worstItem.name)} · ${summary.worstItem.eval.shortLabel}`,
        level: 'info' as MaintenanceUrgencyLevel,
      };
    }

    if (summary.kitNoDateCount === summary.kitTotalCount && !summary.worstItem) {
      return {
        title: t('Аптечка'),
        detail: t('Позиций: {} · без срока', summary.kitTotalCount),
        level: 'ok' as MaintenanceUrgencyLevel,
      };
    }

    return {
      title: t('Аптечка'),
      detail: summary.worstItem
        ? `${t(summary.worstItem.name)} · ${summary.worstItem.eval.label}`
        : t('Всё годно ({} поз.)', summary.kitTotalCount),
      level: 'ok' as MaintenanceUrgencyLevel,
    };
  }, [firstAidSettings, liveTickMs, now, lang]);

  if (!viewState) return null;

  const isWarn = viewState.level === 'warn' || viewState.level === 'info';
  const isCrit = viewState.level === 'crit';

  return (
    <button
      type="button"
      onClick={() => {
        if (onOpenTarget) {
          onOpenTarget({ kind: 'kit' });
        } else {
          onOpenKit?.();
        }
      }}
      aria-label={`${viewState.title}: ${viewState.detail}`}
      className="group inline-flex items-center gap-3 max-w-full sm:max-w-xs py-1 pl-2 text-right cursor-pointer select-none focus:outline-none car-transition opacity-90 hover:opacity-100"
    >
      <div className="min-w-0 flex-1">
        <div
          className={`text-sm sm:text-[15px] font-semibold leading-snug truncate ${
            isCrit || isWarn
              ? 'text-zinc-900/90 dark:text-white/90'
              : 'text-zinc-900/75 dark:text-white/75'
          }`}
        >
          {viewState.title}
        </div>
        <div
          className={`text-xs font-mono-tabular leading-snug truncate mt-0.5 ${
            isCrit
              ? 'text-red-600/85 dark:text-red-400/85 font-medium'
              : isWarn
                ? 'text-amber-600/85 dark:text-amber-400/85 font-medium'
                : 'text-zinc-700/70 dark:text-white/55'
          }`}
        >
          {viewState.detail}
        </div>
      </div>

      {/* Right vertical translucent status bar */}
      <span
        className={`w-[3px] self-stretch min-h-[36px] rounded-full shrink-0 transition-colors duration-300 ${barColorClass(viewState.level)}`}
      />
    </button>
  );
});
