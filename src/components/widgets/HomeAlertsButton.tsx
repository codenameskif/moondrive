import React from 'react';
import { AlertTriangle, OctagonAlert } from 'lucide-react';
import type { DetectedProblem } from '../../utils/driverBriefing';
import { t, useLang } from '../../utils/i18n';

export interface HomeAlertsButtonProps {
  problems: readonly DetectedProblem[];
  onOpenWarnings?: () => void;
  compact?: boolean;
}

export const HomeAlertsButton = React.memo<HomeAlertsButtonProps>(
  ({ problems, onOpenWarnings, compact = false }) => {
    useLang();
    if (problems.length === 0) return null;

    const critCount = problems.filter((p) => p.level === 'crit').length;
    const hasCrit = critCount > 0;
    const leadProblem = problems.find((p) => p.level === 'crit') ?? problems[0];

    const toneCls = hasCrit
      ? 'bg-rose-600/92 hover:bg-rose-700 text-white shadow-[0_6px_18px_rgba(225,29,72,0.34)]'
      : 'bg-amber-500/92 hover:bg-amber-600 text-zinc-950 shadow-[0_6px_18px_rgba(245,158,11,0.28)]';

    const countBadgeCls = hasCrit
      ? 'bg-white/22 text-white'
      : 'bg-zinc-950/15 text-zinc-950';

    const Icon = hasCrit ? OctagonAlert : AlertTriangle;
    const accessibleLabel = t('Активные предупреждения: {}', problems.length);

    return (
      <button
        type="button"
        data-testid="home-alerts-button"
        data-alert-level={hasCrit ? 'crit' : 'warn'}
        onClick={onOpenWarnings}
        disabled={!onOpenWarnings}
        aria-label={`${accessibleLabel}. ${leadProblem.title}`}
        title={leadProblem.title}
        className={`inline-flex items-center gap-2 rounded-full font-semibold car-transition backdrop-blur-md active:scale-[0.97] shrink-0 max-w-[280px] sm:max-w-[340px] ${
          onOpenWarnings ? 'cursor-pointer' : 'cursor-default'
        } ${compact ? 'min-h-[36px] px-3 py-1 text-xs' : 'min-h-[40px] px-3.5 py-1.5 text-xs'} ${toneCls}`}
      >
        <Icon className="w-4 h-4 shrink-0" strokeWidth={2.2} />
        <span className="truncate">{leadProblem.title}</span>
        <span
          className={`min-w-[20px] h-5 px-1.5 rounded-full inline-flex items-center justify-center font-mono-tabular text-[11px] font-bold shrink-0 ${countBadgeCls}`}
        >
          {problems.length}
        </span>
      </button>
    );
  },
);
