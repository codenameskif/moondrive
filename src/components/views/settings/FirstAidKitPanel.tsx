import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Edit3,
  Flame,
  HeartPulse,
  HelpCircle,
  ListChecks,
  Minus,
  PhoneCall,
  Play,
  Plus,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEFAULT_MANDATORY_GEAR_ITEMS,
  EMERGENCY_CALL_NUMBERS,
  FIRST_AID_10_STEPS,
  FIRST_AID_ALGORITHM_CHAIN,
  KIT_STANDARD_CATALOG,
  type KitStandardCountry,
  MONTHS_NOMINATIVE_RU,
} from '../../../data/firstAidCatalog';
import { useTimedConfirm } from '../../../hooks/useTimedConfirm';
import type {
  FirstAidKitItem,
  LauncherSettings,
  MandatoryGearItem,
} from '../../../types/launcher';
import {
  type ExpiryLevel,
  buildExpiryIso,
  computeExpiryFromMonths,
  evaluateExpiryStatus,
  evaluateTourniquetTimer,
  formatExpiryDate,
  formatTourniquetDuration,
  hasMatchingKitItem,
  sortKitItemsByUrgency,
  summarizeFirstAid,
} from '../../../utils/firstAid';
import { getAppLocale, t, tp, useLang } from '../../../utils/i18n';
import { CustomSelect } from '../../CustomSelect';
import { useLauncherOverlay } from '../../LauncherOverlayContext';
import { SegmentedSwitch } from '../../SegmentedSwitch';
import { ToggleTrack } from '../../ToggleSwitch';

interface FirstAidKitPanelProps {
  settings: LauncherSettings;
  onUpdateSettings: (updater: (prev: LauncherSettings) => LauncherSettings) => void;
}

type KitPanelTab = 'kit' | 'aid';
type KitFilterMode = 'all' | 'crit' | 'warn' | 'info' | 'none';
type AidGuideSection = 'alg' | 'slr' | 'bleed' | 'pos' | 'hand';

interface EditorState {
  target: 'kit' | 'gear';
  id: string | null; // null => create new kit item
  name: string;
  qty: number;
  exp: string;
  note: string;
}

const QUICK_DURATION_MONTHS = [6, 12, 24, 36, 60] as const;

function levelDotClass(level: ExpiryLevel): string {
  switch (level) {
    case 'crit':
      return 'bg-red-500';
    case 'warn':
      return 'bg-amber-500';
    case 'info':
      return 'bg-sky-500';
    case 'ok':
      return 'bg-emerald-500';
    default:
      return 'bg-zinc-400 dark:bg-zinc-500';
  }
}

function levelTextClass(level: ExpiryLevel): string {
  switch (level) {
    case 'crit':
      return 'text-red-600 dark:text-red-400';
    case 'warn':
      return 'text-amber-600 dark:text-amber-400';
    case 'info':
      return 'text-sky-600 dark:text-sky-400';
    case 'ok':
      return 'text-emerald-600 dark:text-emerald-400';
    default:
      return 'text-zinc-500 dark:text-zinc-400';
  }
}

function parseExpParts(exp: string): { year: number | ''; month: number | ''; day: number | '' } {
  if (!exp) return { year: '', month: '', day: '' };
  const parts = exp.split('-');
  const y: number | '' = Number(parts[0]) || '';
  const m: number | '' = Number(parts[1]) || '';
  const d: number | '' = parts[2] ? Number(parts[2]) || '' : '';
  return { year: y, month: m, day: d };
}

export const FirstAidKitPanel: React.FC<FirstAidKitPanelProps> = ({
  settings,
  onUpdateSettings,
}) => {
  const lang = useLang();
  const { modalHostEl } = useLauncherOverlay();
  const [subTab, setSubTab] = useState<KitPanelTab>('kit');
  const [filterMode, setFilterMode] = useState<KitFilterMode>('all');
  const [aidGuide, setAidGuide] = useState<AidGuideSection>('alg');
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [standardCountry, setStandardCountry] = useState<KitStandardCountry>(() =>
    settings.maintenanceSettings.tireCountry === 'ru' ? 'ru' : 'kz',
  );
  const [refPickerOpen, setRefPickerOpen] = useState<boolean>(false);
  const [selectedPresetKeys, setSelectedPresetKeys] = useState<Set<string>>(() => new Set());
  const [confirmDeleteId, setConfirmDeleteId] = useTimedConfirm<string>();
  const [confirmResetTimer, setConfirmResetTimer] = useTimedConfirm<boolean>();
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const firstAid = settings.firstAidSettings;
  const timerState = firstAid.tourniquetTimer;
  const now = useMemo(() => new Date(nowMs), [nowMs]);

  useEffect(() => {
    const intervalMs = timerState.running ? 1000 : 30_000;
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [timerState.running]);

  useEffect(() => {
    if (!editor && !refPickerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setEditor(null);
        setRefPickerOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editor, refPickerOpen]);

  const summary = useMemo(() => summarizeFirstAid(firstAid, now), [firstAid, now, lang]);
  const sortedKitItems = useMemo(
    () => sortKitItemsByUrgency(firstAid.kitItems, now),
    [firstAid.kitItems, now, lang],
  );
  const filteredKitItems = useMemo(() => {
    if (filterMode === 'all') return sortedKitItems;
    return sortedKitItems.filter((entry) => entry.eval.level === filterMode);
  }, [sortedKitItems, filterMode]);

  const timerEval = useMemo(
    () => evaluateTourniquetTimer(timerState, nowMs),
    [timerState, nowMs, lang],
  );

  const activeStandard = KIT_STANDARD_CATALOG[standardCountry];

  const selectUnmatchedForCountry = (country: KitStandardCountry) => {
    const initial = new Set<string>();
    for (const preset of KIT_STANDARD_CATALOG[country].items) {
      if (!hasMatchingKitItem(firstAid.kitItems, preset.name)) {
        initial.add(preset.key);
      }
    }
    setSelectedPresetKeys(initial);
  };

  const openRefPicker = (countryOverride?: KitStandardCountry) => {
    const targetCountry = countryOverride ?? standardCountry;
    if (countryOverride) setStandardCountry(countryOverride);
    selectUnmatchedForCountry(targetCountry);
    setRefPickerOpen(true);
  };

  const handleSelectStandardCountry = (nextCountry: KitStandardCountry) => {
    setStandardCountry(nextCountry);
    selectUnmatchedForCountry(nextCountry);
  };

  const handleConfirmRefAdd = () => {
    const toAdd: FirstAidKitItem[] = [];
    for (const preset of activeStandard.items) {
      if (!selectedPresetKeys.has(preset.key)) continue;
      if (hasMatchingKitItem(firstAid.kitItems, preset.name)) continue;
      toAdd.push({
        id: `kit-${preset.key}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        name: preset.name,
        qty: preset.defaultQty,
        exp: '',
        note: preset.note,
      });
    }
    if (toAdd.length > 0) {
      onUpdateSettings((prev) => ({
        ...prev,
        firstAidSettings: {
          ...prev.firstAidSettings,
          kitItems: [...prev.firstAidSettings.kitItems, ...toAdd],
        },
      }));
    }
    setRefPickerOpen(false);
  };

  const openCreateKitEditor = () => {
    setEditorError(null);
    setEditor({
      target: 'kit',
      id: null,
      name: '',
      qty: 1,
      exp: '',
      note: '',
    });
  };

  const openEditKitEditor = (item: FirstAidKitItem) => {
    setEditorError(null);
    setEditor({
      target: 'kit',
      id: item.id,
      name: item.name,
      qty: item.qty,
      exp: item.exp,
      note: item.note ?? '',
    });
  };

  const openEditGearEditor = (gear: MandatoryGearItem) => {
    setEditorError(null);
    setEditor({
      target: 'gear',
      id: gear.id,
      name: gear.name,
      qty: 1,
      exp: gear.exp,
      note: gear.note ?? '',
    });
  };

  const handleSaveEditor = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editor) return;
    const trimmedName = editor.name.trim();
    if (!trimmedName) {
      setEditorError(t('Введите название позиции'));
      return;
    }

    const trimmedNote = editor.note.trim();

    if (editor.target === 'kit') {
      onUpdateSettings((prev) => {
        const list = prev.firstAidSettings.kitItems;
        if (editor.id === null) {
          const created: FirstAidKitItem = {
            id: `kit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: trimmedName,
            qty: Math.max(1, Math.min(99, editor.qty)),
            exp: editor.exp,
            ...(trimmedNote ? { note: trimmedNote } : {}),
          };
          return {
            ...prev,
            firstAidSettings: {
              ...prev.firstAidSettings,
              kitItems: [created, ...list],
            },
          };
        }
        return {
          ...prev,
          firstAidSettings: {
            ...prev.firstAidSettings,
            kitItems: list.map((item) =>
              item.id === editor.id
                ? {
                    ...item,
                    name: trimmedName,
                    qty: Math.max(1, Math.min(99, editor.qty)),
                    exp: editor.exp,
                    ...(trimmedNote ? { note: trimmedNote } : { note: undefined }),
                  }
                : item,
            ),
          },
        };
      });
    } else if (editor.id) {
      onUpdateSettings((prev) => ({
        ...prev,
        firstAidSettings: {
          ...prev.firstAidSettings,
          gearItems: prev.firstAidSettings.gearItems.map((gear) =>
            gear.id === editor.id
              ? {
                  ...gear,
                  name: trimmedName,
                  exp: editor.exp,
                  ...(trimmedNote ? { note: trimmedNote } : { note: undefined }),
                }
              : gear,
          ),
        },
      }));
    }

    setEditor(null);
  };

  const handleQuickSetKitExpiry = (id: string, monthsFromNow: number) => {
    const nextExp = computeExpiryFromMonths(monthsFromNow, now);
    onUpdateSettings((prev) => ({
      ...prev,
      firstAidSettings: {
        ...prev.firstAidSettings,
        kitItems: prev.firstAidSettings.kitItems.map((item) =>
          item.id === id ? { ...item, exp: nextExp } : item,
        ),
      },
    }));
  };

  const handleDeleteKitItem = (id: string) => {
    onUpdateSettings((prev) => ({
      ...prev,
      firstAidSettings: {
        ...prev.firstAidSettings,
        kitItems: prev.firstAidSettings.kitItems.filter((item) => item.id !== id),
      },
    }));
    setConfirmDeleteId(null);
  };

  const handleToggleGearPresent = (id: string) => {
    onUpdateSettings((prev) => ({
      ...prev,
      firstAidSettings: {
        ...prev.firstAidSettings,
        gearItems: prev.firstAidSettings.gearItems.map((g) =>
          g.id === id ? { ...g, present: !g.present } : g,
        ),
      },
    }));
  };

  const handleQuickSetGearExpiry = (id: string, monthsFromNow: number) => {
    const nextExp = computeExpiryFromMonths(monthsFromNow, now);
    onUpdateSettings((prev) => ({
      ...prev,
      firstAidSettings: {
        ...prev.firstAidSettings,
        gearItems: prev.firstAidSettings.gearItems.map((g) =>
          g.id === id ? { ...g, present: true, tracksExpiry: true, exp: nextExp } : g,
        ),
      },
    }));
  };

  const handleRestoreDefaultGear = () => {
    onUpdateSettings((prev) => {
      const existingIds = new Set(prev.firstAidSettings.gearItems.map((g) => g.id));
      const missing = DEFAULT_MANDATORY_GEAR_ITEMS.filter((g) => !existingIds.has(g.id));
      if (!missing.length) return prev;
      return {
        ...prev,
        firstAidSettings: {
          ...prev.firstAidSettings,
          gearItems: [...prev.firstAidSettings.gearItems, ...missing],
        },
      };
    });
  };

  const handleStartTourniquet = () => {
    const startedAt = Date.now();
    setNowMs(startedAt);
    onUpdateSettings((prev) => ({
      ...prev,
      firstAidSettings: {
        ...prev.firstAidSettings,
        tourniquetTimer: {
          ...prev.firstAidSettings.tourniquetTimer,
          running: true,
          startedAt,
        },
      },
    }));
  };

  const handleResetTourniquet = () => {
    setConfirmResetTimer(null);
    onUpdateSettings((prev) => ({
      ...prev,
      firstAidSettings: {
        ...prev.firstAidSettings,
        tourniquetTimer: {
          ...prev.firstAidSettings.tourniquetTimer,
          running: false,
          startedAt: null,
        },
      },
    }));
  };

  const handleSeasonChange = (season: 'summer' | 'winter') => {
    onUpdateSettings((prev) => ({
      ...prev,
      firstAidSettings: {
        ...prev.firstAidSettings,
        tourniquetTimer: {
          ...prev.firstAidSettings.tourniquetTimer,
          season,
        },
      },
    }));
  };

  const currentYear = now.getFullYear();
  const yearOptions = useMemo(() => {
    const opts: Array<{ value: number | ''; label: string }> = [{ value: '', label: t('Год') }];
    for (let y = currentYear - 2; y <= currentYear + 12; y++) {
      opts.push({ value: y, label: String(y) });
    }
    return opts;
  }, [currentYear, lang]);

  const monthOptions = useMemo(
    () => [
      { value: '' as number | '', label: t('Месяц') },
      ...MONTHS_NOMINATIVE_RU.map((name, idx) => ({ value: idx + 1, label: t(name) })),
    ],
    [lang],
  );

  const dayOptions = useMemo(() => {
    const opts: Array<{ value: number | ''; label: string }> = [
      { value: '', label: t('День (необяз.)') },
    ];
    for (let d = 1; d <= 31; d++) {
      opts.push({ value: d, label: String(d) });
    }
    return opts;
  }, [lang]);

  const editorExpParts: { year: number | ''; month: number | ''; day: number | '' } = editor
    ? parseExpParts(editor.exp)
    : { year: '', month: '', day: '' };

  const updateEditorExpPart = (patch: Partial<{ year: number | ''; month: number | ''; day: number | '' }>) => {
    if (!editor) return;
    const next = { ...editorExpParts, ...patch };
    if (!next.year && !next.month && !next.day) {
      setEditor({ ...editor, exp: '' });
      return;
    }
    const targetYear = next.year || currentYear;
    const targetMonth = next.month || 1;
    const built = buildExpiryIso(targetYear, targetMonth, next.day);
    if (built !== null) {
      setEditor({ ...editor, exp: built });
    }
  };

  const statFilters: Array<{
    key: KitFilterMode;
    label: string;
    value: number;
    colorClass: string;
  }> = [
    {
      key: 'crit',
      label: t('Просрочено'),
      value: summary.kitCritCount,
      colorClass: summary.kitCritCount > 0 ? 'text-red-500' : 'text-zinc-900 dark:text-zinc-100',
    },
    {
      key: 'warn',
      label: t('До 30 дн.'),
      value: summary.kitWarnCount,
      colorClass: summary.kitWarnCount > 0 ? 'text-amber-500' : 'text-zinc-900 dark:text-zinc-100',
    },
    {
      key: 'info',
      label: t('До 90 дн.'),
      value: summary.kitInfoCount,
      colorClass: summary.kitInfoCount > 0 ? 'text-sky-500' : 'text-zinc-900 dark:text-zinc-100',
    },
    {
      key: 'all',
      label: t('Всего'),
      value: summary.kitTotalCount,
      colorClass: 'text-zinc-900 dark:text-zinc-100',
    },
  ];

  const availablePresets = activeStandard.items.filter(
    (p) => !hasMatchingKitItem(firstAid.kitItems, p.name),
  );

  return (
    <div className="space-y-5">
      {/* Header */}
      <div>
        <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
          <span>{t('Аптечка и ЧС')}</span>
          <span
            className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold border ${
              summary.badgeLevel === 'crit'
                ? 'bg-red-500/12 border-red-500/30 text-red-600 dark:text-red-400'
                : summary.badgeLevel === 'warn'
                  ? 'bg-amber-500/12 border-amber-500/30 text-amber-600 dark:text-amber-400'
                  : summary.badgeLevel === 'ok'
                    ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
                    : 'bg-zinc-100 dark:bg-[#333742] border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300'
            }`}
          >
            {summary.badgeText}
          </span>
        </h2>
        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
          {t('Контроль сроков аптечки, огнетушитель, экстренные номера и таймер наложения жгута')}
        </p>
      </div>

      {/* Виджет главного экрана */}
      <button
        type="button"
        role="switch"
        aria-checked={firstAid.showOnHome}
        onClick={() =>
          onUpdateSettings((prev) => ({
            ...prev,
            firstAidSettings: {
              ...prev.firstAidSettings,
              showOnHome: !prev.firstAidSettings.showOnHome,
            },
          }))
        }
        className="w-full min-h-[56px] flex items-center justify-between gap-4 p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100/80 dark:hover:bg-zinc-700/70 text-left cursor-pointer car-transition"
      >
        <div className="min-w-0">
          <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
            {t('Показывать виджет')}
          </div>
          <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            {t('В верхнем виджете на главном экране отображается статус аптечки, сроков годности и таймера жгута.')}
          </div>
        </div>
        <ToggleTrack checked={firstAid.showOnHome} />
      </button>

      {/* Sub-tab Switcher */}
      <div>
        <SegmentedSwitch<KitPanelTab>
          value={subTab}
          onChange={setSubTab}
          size="sm"
          ariaLabel={t('Разделы аптечки и помощи')}
          options={[
            {
              value: 'kit',
              label: t('Состав и сроки'),
              icon: <ListChecks className="w-3.5 h-3.5" />,
            },
            {
              value: 'aid',
              label: timerEval.running ? t('Помощь · жгут') : t('Первая помощь'),
              icon: (
                <HeartPulse
                  className={`w-3.5 h-3.5 ${timerEval.running ? 'text-red-500 animate-pulse' : ''}`}
                />
              ),
            },
          ]}
        />
      </div>

      {subTab === 'kit' ? (
        <div className="space-y-5">
          {/* Active Tourniquet Warning Banner (visible even on kit tab if running) */}
          {timerEval.running && (
            <button
              type="button"
              onClick={() => setSubTab('aid')}
              className={`w-full p-3 rounded-xl border flex items-center justify-between gap-3 text-left cursor-pointer car-transition ${
                timerEval.overLimit
                  ? 'bg-red-500/15 border-red-500/40 text-red-700 dark:text-red-300'
                  : 'bg-amber-500/12 border-amber-500/35 text-amber-800 dark:text-amber-300'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Clock className="w-4 h-4 shrink-0 animate-pulse" />
                <span className="text-xs font-semibold truncate">
                  {t(
                    'Таймер жгута активен: {} (лимит {} мин)',
                    formatTourniquetDuration(timerEval.elapsedSec),
                    timerEval.limitMinutes,
                  )}
                </span>
              </div>
              <span className="text-xs font-bold shrink-0 underline">{t('Открыть')}</span>
            </button>
          )}

          {/* 4 Interactive Summary Counters */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {statFilters.map((stat) => {
              const active = filterMode === stat.key;
              return (
                <button
                  key={stat.key}
                  type="button"
                  onClick={() =>
                    setFilterMode((prev) =>
                      stat.key === 'all' ? 'all' : prev === stat.key ? 'all' : stat.key,
                    )
                  }
                  className={`min-h-[68px] p-2.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border text-center cursor-pointer car-transition ${
                    active
                      ? 'border-[var(--accent-color)] ring-1 ring-[var(--accent-color)]'
                      : 'border-zinc-200 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-500'
                  }`}
                >
                  <span className={`block font-mono-tabular text-2xl font-bold leading-tight ${stat.colorClass}`}>
                    {stat.value}
                  </span>
                  <span className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mt-0.5">
                    {stat.label}
                  </span>
                </button>
              );
            })}
          </div>

          {summary.kitNoDateCount > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <span className="text-xs text-zinc-500 dark:text-zinc-400">
                {t('Позиций без срока годности:')}{' '}
                <strong className="font-mono-tabular">{summary.kitNoDateCount}</strong>
              </span>
              <button
                type="button"
                onClick={() => setFilterMode((prev) => (prev === 'none' ? 'all' : 'none'))}
                className={`min-h-[32px] px-2.5 rounded-lg text-xs font-medium border cursor-pointer car-transition ${
                  filterMode === 'none'
                    ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                    : 'bg-zinc-50 dark:bg-[#333742] border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300'
                }`}
              >
                {filterMode === 'none' ? t('Показать все') : t('Только без срока')}
              </button>
            </div>
          )}

          {/* First-Aid Kit List Section */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {t('Автоаптечка')}
                </div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400">
                  {t('Просроченные и позиции без даты отображаются сверху')}
                </div>
              </div>
              {firstAid.kitItems.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openRefPicker()}
                    className="min-h-[40px] px-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-500 text-xs font-semibold text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer car-transition"
                  >
                    <ListChecks className="w-4 h-4 text-[var(--accent-color)]" />
                    {t('По стандарту')}
                  </button>
                  <button
                    type="button"
                    onClick={openCreateKitEditor}
                    className="min-h-[40px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer car-transition hover:opacity-95"
                    style={{
                      backgroundColor: 'var(--accent-color)',
                      color: 'var(--accent-contrast)',
                    }}
                  >
                    <Plus className="w-4 h-4" />
                    {t('Добавить')}
                  </button>
                </div>
              )}
            </div>

            {firstAid.kitItems.length === 0 ? (
              <div className="p-6 rounded-2xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-center space-y-3.5">
                <div className="w-11 h-11 rounded-2xl bg-zinc-200/70 dark:bg-[#22252D] mx-auto grid place-items-center text-[var(--accent-color)]">
                  <HeartPulse className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    {t('Состав аптечки ещё не добавлен')}
                  </div>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-md mx-auto">
                    {t('Загрузите готовый список по стандарту Казахстана, России или США — или добавьте лекарства и расходники вручную.')}
                  </p>
                </div>
                <div className="flex justify-center">
                  <SegmentedSwitch<KitStandardCountry>
                    value={standardCountry}
                    onChange={setStandardCountry}
                    size="xs"
                    ariaLabel={t('Выбор стандарта страны')}
                    options={[
                      { value: 'kz', label: t('Казахстан') },
                      { value: 'ru', label: t('Россия') },
                      { value: 'us', label: t('США') },
                    ]}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => openRefPicker(standardCountry)}
                    className="min-h-[44px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-2 cursor-pointer car-transition"
                    style={{
                      backgroundColor: 'var(--accent-color)',
                      color: 'var(--accent-contrast)',
                    }}
                  >
                    <ListChecks className="w-4 h-4" />
                    {t('Выбрать по стандарту ({} · {})', t(activeStandard.shortLabel), activeStandard.items.length)}
                  </button>
                  <button
                    type="button"
                    onClick={openCreateKitEditor}
                    className="min-h-[44px] px-4 rounded-xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer car-transition"
                  >
                    <Plus className="w-4 h-4" />
                    {t('Добавить вручную')}
                  </button>
                </div>
              </div>
            ) : filteredKitItems.length === 0 ? (
              <div className="p-4 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 flex items-center justify-between gap-3 text-xs">
                <span className="text-zinc-600 dark:text-zinc-300">
                  {t('В выбранном фильтре нет позиций.')}
                </span>
                <button
                  type="button"
                  onClick={() => setFilterMode('all')}
                  className="min-h-[36px] px-3 rounded-lg bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 font-semibold cursor-pointer"
                >
                  {t('Показать все')}
                </button>
              </div>
            ) : (
              <div className="divide-y divide-zinc-200/75 dark:divide-zinc-700/75 border-t border-zinc-200/75 dark:border-zinc-700/75">
                {filteredKitItems.map(({ item, eval: ev }) => {
                  const formattedDate = formatExpiryDate(item.exp);
                  const isConfirming = confirmDeleteId === item.id;
                  const displayItemName = t(item.name);
                  return (
                    <div key={item.id} className="py-3 px-1 space-y-2">
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          <span
                            className={`w-2.5 h-2.5 rounded-full mt-1.5 shrink-0 ${levelDotClass(
                              ev.level,
                            )}`}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                              <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 break-words">
                                {displayItemName}
                              </span>
                              {item.qty > 1 && (
                                <span className="font-mono-tabular text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                                  {t('· {} шт.', item.qty)}
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                              <span className={`text-xs font-semibold ${levelTextClass(ev.level)}`}>
                                {ev.label}
                              </span>
                              {formattedDate && (
                                <span className="font-mono-tabular text-[11px] text-zinc-500 dark:text-zinc-400">
                                  {t('· до {}', formattedDate)}
                                </span>
                              )}
                            </div>
                            {item.note && (
                              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-snug mt-1">
                                {t(item.note)}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditKitEditor(item)}
                            title={t('Изменить или обновить срок')}
                            aria-label={t('Изменить {}', displayItemName)}
                            className="min-w-[40px] min-h-[40px] px-2.5 rounded-xl bg-zinc-100/80 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 hover:border-zinc-400 text-xs font-semibold text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer car-transition"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">
                              {ev.level === 'crit' || ev.level === 'warn' ? t('Обновить') : t('Срок')}
                            </span>
                          </button>

                          {isConfirming ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleDeleteKitItem(item.id)}
                                className="min-h-[40px] px-2.5 rounded-xl bg-red-600 text-white text-xs font-semibold cursor-pointer"
                              >
                                {t('Удалить')}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                aria-label={t('Отменить удаление')}
                                className="min-w-[36px] min-h-[40px] rounded-xl bg-zinc-100/80 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 grid place-items-center cursor-pointer"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(item.id)}
                              title={t('Удалить позицию')}
                              aria-label={t('Удалить {}', displayItemName)}
                              className="min-w-[40px] min-h-[40px] rounded-xl bg-zinc-100/80 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 hover:border-red-400 text-zinc-500 hover:text-red-500 grid place-items-center cursor-pointer car-transition"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Quick 1-tap renewal buttons when missing date or expired/soon */}
                      {(ev.level === 'none' || ev.level === 'crit' || ev.level === 'warn') && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1 pl-5">
                          <span className="text-[11px] text-zinc-500 dark:text-zinc-400 mr-1">
                            {t('Быстрый срок:')}
                          </span>
                          {[12, 24, 36].map((m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => handleQuickSetKitExpiry(item.id, m)}
                              className="min-h-[30px] px-2.5 rounded-lg bg-zinc-100/80 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 hover:border-[var(--accent-color)] text-[11px] font-mono-tabular font-semibold text-zinc-700 dark:text-zinc-200 cursor-pointer car-transition"
                            >
                              {tp(m / 12, ['+{} год', '+{} года', '+{} лет'])}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Mandatory Safety Gear Section (Огнетушитель, Знак, Жилет, Трос) */}
          <div className="space-y-3 pt-4 border-t border-zinc-100 dark:border-zinc-700">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {t('Обязательный автокомплект')}
                </div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400">
                  {t('Огнетушитель (со сроком перезарядки), знак аварийной остановки, жилет и трос')}
                </div>
              </div>
              {firstAid.gearItems.length < DEFAULT_MANDATORY_GEAR_ITEMS.length && (
                <button
                  type="button"
                  onClick={handleRestoreDefaultGear}
                  className="min-h-[36px] px-3 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-medium cursor-pointer"
                >
                  {t('Восстановить список')}
                </button>
              )}
            </div>

            <div className="divide-y divide-zinc-200/75 dark:divide-zinc-700/75 border-t border-zinc-200/75 dark:border-zinc-700/75">
              {firstAid.gearItems.map((gear) => {
                const ev = gear.tracksExpiry ? evaluateExpiryStatus(gear.exp, now) : null;
                const formattedDate = gear.exp ? formatExpiryDate(gear.exp) : '';
                return (
                  <div key={gear.id} className="py-3 px-1 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2.5">
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <span className="mt-0.5 shrink-0 text-[var(--accent-color)]">
                          {gear.category === 'extinguisher' ? (
                            <Flame className="w-4 h-4" />
                          ) : gear.present ? (
                            <ShieldCheck className="w-4 h-4 text-emerald-500" />
                          ) : (
                            <ShieldAlert className="w-4 h-4 text-amber-500" />
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                            {t(gear.name)}
                          </div>
                          {gear.present ? (
                            ev ? (
                              <div className="flex flex-wrap items-center gap-x-2 text-xs mt-0.5">
                                <span className={`font-semibold ${levelTextClass(ev.level)}`}>
                                  {ev.label}
                                </span>
                                {formattedDate && (
                                  <span className="font-mono-tabular text-[11px] text-zinc-500 dark:text-zinc-400">
                                    {t('· до {}', formattedDate)}
                                  </span>
                                )}
                              </div>
                            ) : (
                              <div className="text-xs font-medium text-emerald-600 dark:text-emerald-400 mt-0.5">
                                {t('В наличии в автомобиле')}
                              </div>
                            )
                          ) : (
                            <div className="text-xs font-semibold text-amber-600 dark:text-amber-400 mt-0.5">
                              {t('Отсутствует — положите в багажник')}
                            </div>
                          )}
                          {gear.note && (
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-snug">
                              {t(gear.note)}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {gear.tracksExpiry && (
                          <button
                            type="button"
                            onClick={() => openEditGearEditor(gear)}
                            className="min-h-[38px] px-3 rounded-xl bg-zinc-100/80 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 hover:border-zinc-400 text-xs font-semibold text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer car-transition"
                          >
                            <Calendar className="w-3.5 h-3.5" />
                            <span>{t('Срок')}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          role="switch"
                          aria-checked={gear.present}
                          onClick={() => handleToggleGearPresent(gear.id)}
                          className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer car-transition ${
                            gear.present
                              ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                              : 'bg-zinc-100/80 dark:bg-[#333742] border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300'
                          }`}
                        >
                          {gear.present ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              <span>{t('Есть')}</span>
                            </>
                          ) : (
                            <span>{t('Нет')}</span>
                          )}
                        </button>
                      </div>
                    </div>

                    {gear.tracksExpiry && gear.present && (!gear.exp || (ev && (ev.level === 'crit' || ev.level === 'warn'))) && (
                      <div className="flex flex-wrap items-center gap-1.5 pl-6 pt-0.5">
                        <span className="text-[11px] text-zinc-500 dark:text-zinc-400 mr-1">
                          {t('Быстрый срок проверки:')}
                        </span>
                        {[12, 24, 60].map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => handleQuickSetGearExpiry(gear.id, m)}
                            className="min-h-[30px] px-2.5 rounded-lg bg-zinc-100/80 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 hover:border-[var(--accent-color)] text-[11px] font-mono-tabular font-semibold text-zinc-700 dark:text-zinc-200 cursor-pointer car-transition"
                          >
                            {tp(m / 12, ['+{} год', '+{} года', '+{} лет'])}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        /* Sub-tab 2: Первая помощь и таймер наложения жгута */
        <div className="space-y-5">
          {/* Tourniquet Timer Card */}
          <div
            className={`p-4 rounded-2xl border space-y-3.5 ${
              timerEval.overLimit
                ? 'bg-red-500/12 border-red-500/40'
                : timerEval.nearLimit
                  ? 'bg-amber-500/12 border-amber-500/40'
                  : timerEval.running
                    ? 'bg-zinc-50 dark:bg-[#333742] border-[var(--accent-color)]'
                    : 'bg-zinc-50 dark:bg-[#333742] border-zinc-200 dark:border-zinc-700'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div>
                <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[var(--accent-color)]" />
                  <span>{t('Таймер наложения жгута')}</span>
                </div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  {t('Максимум: 60 минут летом и 30 минут зимой — обязательно передайте время бригаде СМП')}
                </div>
              </div>

              <SegmentedSwitch<'summer' | 'winter'>
                value={timerState.season}
                onChange={handleSeasonChange}
                size="xs"
                ariaLabel={t('Сезон для лимита жгута')}
                options={[
                  { value: 'summer', label: t('Лето · 60 мин') },
                  { value: 'winter', label: t('Зима · 30 мин') },
                ]}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
              <div className="min-w-0">
                <div
                  className={`font-mono-tabular text-3xl sm:text-4xl font-bold tracking-tight ${
                    timerEval.overLimit
                      ? 'text-red-600 dark:text-red-400'
                      : timerEval.nearLimit
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-zinc-900 dark:text-zinc-100'
                  }`}
                >
                  {formatTourniquetDuration(timerEval.elapsedSec)}
                </div>
                <div className="text-xs text-zinc-600 dark:text-zinc-300 mt-1 font-mono-tabular">
                  {timerEval.running && timerState.startedAt ? (
                    timerEval.overLimit ? (
                      <span className="text-red-600 dark:text-red-400 font-semibold">
                        {t(
                          'Превышен лимит {} мин! Наложен в {}',
                          timerEval.limitMinutes,
                          new Date(timerState.startedAt).toLocaleTimeString(getAppLocale(), {
                            hour: '2-digit',
                            minute: '2-digit',
                          }),
                        )}
                      </span>
                    ) : (
                      <span>
                        {t(
                          'Наложен в {} · осталось {}',
                          new Date(timerState.startedAt).toLocaleTimeString(getAppLocale(), {
                            hour: '2-digit',
                            minute: '2-digit',
                          }),
                          formatTourniquetDuration(timerEval.remainingSec),
                        )}
                      </span>
                    )
                  ) : (
                    <span>{t('Готов к запуску при наложении кровоостанавливающего жгута')}</span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {!timerEval.running ? (
                  <button
                    type="button"
                    onClick={handleStartTourniquet}
                    className="min-h-[44px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-2 cursor-pointer car-transition"
                    style={{
                      backgroundColor: 'var(--accent-color)',
                      color: 'var(--accent-contrast)',
                    }}
                  >
                    <Play className="w-4 h-4" />
                    {t('Зафиксировать время')}
                  </button>
                ) : confirmResetTimer ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleResetTourniquet}
                      className="min-h-[44px] px-3.5 rounded-xl bg-red-600 text-white text-xs font-semibold cursor-pointer"
                    >
                      {t('Сбросить таймер')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmResetTimer(null)}
                      className="min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 text-xs font-medium cursor-pointer"
                    >
                      {t('Отмена')}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmResetTimer(true)}
                    className="min-h-[44px] px-4 rounded-xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 hover:border-red-400 text-xs font-semibold text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-2 cursor-pointer car-transition"
                  >
                    <RotateCcw className="w-4 h-4" />
                    {t('Сбросить')}
                  </button>
                )}
              </div>
            </div>

            {timerEval.running && (
              <div className="h-2 w-full rounded-full bg-zinc-200 dark:bg-[#22252D] overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${
                    timerEval.overLimit
                      ? 'bg-red-500'
                      : timerEval.nearLimit
                        ? 'bg-amber-500'
                        : 'bg-emerald-500'
                  }`}
                  style={{ width: `${timerEval.progressPct}%` }}
                />
              </div>
            )}
          </div>

          {/* Emergency Call Numbers */}
          <div className="space-y-2.5">
            <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {t('Куда звонить при ДТП')}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {EMERGENCY_CALL_NUMBERS.map((item) => (
                <a
                  key={item.num}
                  href={`tel:${item.num}`}
                  className={`min-h-[68px] p-3 rounded-xl border flex flex-col items-center justify-center text-center car-transition ${
                    item.primary
                      ? 'bg-red-600 border-red-600 text-white hover:bg-red-700'
                      : 'bg-zinc-50 dark:bg-[#333742] border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 hover:border-zinc-400'
                  }`}
                >
                  <span className="font-mono-tabular text-2xl font-bold leading-none flex items-center gap-1.5">
                    <PhoneCall className="w-4 h-4 opacity-85" />
                    {item.num}
                  </span>
                  <span
                    className={`text-[11px] mt-1 font-medium ${
                      item.primary ? 'text-white/85' : 'text-zinc-500 dark:text-zinc-400'
                    }`}
                  >
                    {t(item.label)}
                  </span>
                </a>
              ))}
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
              {t('При звонке сообщите диспетчеру: точный адрес или километр трассы, число пострадавших, наличие сознания и дыхания, есть ли возгорание или утечка топлива.')}
            </p>
          </div>

          {/* Guide Section Selector */}
          <div className="space-y-3 pt-2 border-t border-zinc-100 dark:border-zinc-700">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'alg', label: t('10 шагов') },
                  { id: 'slr', label: t('СЛР 30 : 2') },
                  { id: 'bleed', label: t('Кровотечение') },
                  { id: 'pos', label: t('Положение и осмотр') },
                  { id: 'hand', label: t('Передача СМП') },
                ] as const
              ).map((sec) => {
                const active = aidGuide === sec.id;
                return (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => setAidGuide(sec.id)}
                    className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold cursor-pointer car-transition ${
                      active
                        ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                        : 'bg-zinc-50 dark:bg-[#333742] border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:border-zinc-400'
                    }`}
                  >
                    {sec.label}
                  </button>
                );
              })}
            </div>

            {aidGuide === 'alg' && (
              <div className="space-y-3">
                <div className="p-3 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 flex flex-wrap items-center gap-1.5 text-xs">
                  {FIRST_AID_ALGORITHM_CHAIN.map((stepName, idx) => (
                    <React.Fragment key={stepName}>
                      <span className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 font-semibold text-[var(--accent-color)]">
                        {t(stepName)}
                      </span>
                      {idx < FIRST_AID_ALGORITHM_CHAIN.length - 1 && (
                        <span className="text-zinc-400">→</span>
                      )}
                    </React.Fragment>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {FIRST_AID_10_STEPS.map((item) => (
                    <div
                      key={item.step}
                      className="p-3 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 flex items-start gap-3"
                    >
                      <span className="w-7 h-7 rounded-full bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 font-mono-tabular text-xs font-bold text-[var(--accent-color)] grid place-items-center shrink-0">
                        {item.step}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                          {t(item.title)}
                        </div>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-snug">
                          {t(item.detail)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {aidGuide === 'slr' && (
              <div className="p-4 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-2 text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
                <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {t('Сердечно-лёгочная реанимация (30 : 2)')}
                </div>
                <ul className="list-disc pl-4 space-y-1.5">
                  <li>
                    <strong>{t('Давление на грудину:')}</strong>{' '}
                    {t('глубина 5–6 см, частота 100–120 нажатий в минуту. Руки прямые, центр грудной клетки.')}
                  </li>
                  <li>
                    <strong>{t('Искусственное дыхание:')}</strong>{' '}
                    {t('запрокинуть голову, зажать нос, 2 спокойных вдоха по 1 секунде до подъёма грудной клетки.')}
                  </li>
                  <li>
                    <strong>{t('Чередование:')}</strong>{' '}
                    {t('30 нажатий → 2 вдоха до приезда скорой или появления дыхания.')}
                  </li>
                  <li>
                    {t('Используйте маску/клапан для ИВЛ и перчатки из аптечки для личной безопасности.')}
                  </li>
                </ul>
              </div>
            )}

            {aidGuide === 'bleed' && (
              <div className="p-4 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-2.5 text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
                <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {t('Остановка кровотечения и жгут')}
                </div>
                <ul className="list-disc pl-4 space-y-1.5">
                  <li>
                    {t('Жгут накладывают выше раны (плечо или бедро) поверх одежды или подложив мягкую ткань.')}
                  </li>
                  <li>{t('Затягивайте до полной остановки алого пульсирующего кровотечения.')}</li>
                  <li>{t('Обязательно зафиксируйте точное время наложения — используйте таймер выше и приложите записку. Жгут не закрывать одеждой.')}</li>
                  <li>{t('При венозном (тёмном) кровотечении — плотная давящая повязка прямо на рану.')}</li>
                </ul>
                <div className="p-2.5 rounded-lg bg-amber-500/12 border border-amber-500/30 text-amber-800 dark:text-amber-300 font-medium">
                  {t('Максимальное время жгута: 60 минут в тёплое время и 30 минут зимой.')}
                </div>
              </div>
            )}

            {aidGuide === 'pos' && (
              <div className="p-4 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-2 text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
                <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {t('Устойчивое положение и осмотр')}
                </div>
                <p>
                  <strong>{t('Устойчивое боковое положение:')}</strong>{' '}
                  {t('если пострадавший без сознания, но дышит — переверните на бок, согните верхнюю ногу, подложите кисть под щёку. Это предотвращает удушье.')}
                </p>
                <ul className="list-disc pl-4 space-y-1.5">
                  <li>
                    <strong>{t('Голова и шея:')}</strong>{' '}
                    {t('при подозрении на травму шеи минимизируйте любые перемещения.')}
                  </li>
                  <li>
                    <strong>{t('Грудная клетка:')}</strong>{' '}
                    {t('при проникающем ранении используйте стерильный перевязочный пакет (ИПП).')}
                  </li>
                  <li>
                    <strong>{t('Конечности:')}</strong>{' '}
                    {t('при переломе зафиксируйте конечность подручной шиной и бинтами, не вправляя отломки.')}
                  </li>
                </ul>
              </div>
            )}

            {aidGuide === 'hand' && (
              <div className="p-4 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-2.5 text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
                <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {t('Передача пострадавшего бригаде скорой помощи')}
                </div>
                <ul className="list-disc pl-4 space-y-1.5">
                  <li>{t('Время ДТП и сколько минут человек находится в текущем состоянии.')}</li>
                  <li>{t('Наличие сознания/дыхания, проводилась ли СЛР и сколько циклов.')}</li>
                  <li>{t('Наложен ли жгут и точное время наложения.')}</li>
                  <li>{t('Какие медикаменты или перевязочные средства применялись.')}</li>
                </ul>
                <div className="p-2.5 rounded-lg bg-zinc-100 dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300">
                  {t('После оказания помощи утилизируйте использованные перчатки, бинты и салфетки и сразу восполните состав аптечки.')}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal 1: Add / Edit Kit or Gear Item */}
      {editor &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className={`${
              modalHostEl ? 'pointer-events-auto absolute' : 'fixed'
            } inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-4`}
            onClick={() => setEditor(null)}
            role="dialog"
            aria-modal="true"
            aria-label={editor.id ? t('Редактировать позицию') : t('Новая позиция аптечки')}
          >
            <form
              onSubmit={handleSaveEditor}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-3xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700/80 p-4 sm:p-5 shadow-2xl text-zinc-900 dark:text-zinc-100 space-y-4 max-h-full overflow-y-auto car-scroll"
            >
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-display text-base sm:text-lg font-semibold truncate">
                  {editor.target === 'gear'
                    ? t('Срок проверки предмета')
                    : editor.id
                      ? t('Обновить позицию аптечки')
                      : t('Добавить в аптечку')}
                </h3>
                <button
                  type="button"
                  onClick={() => setEditor(null)}
                  aria-label={t('Закрыть')}
                  className="min-w-[44px] min-h-[44px] rounded-xl bg-zinc-100 dark:bg-[#333742] hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-300 flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  {t('Название')}
                </span>
                <input
                  type="text"
                  maxLength={96}
                  autoFocus
                  placeholder={t('Например: Перекись водорода 3%')}
                  value={editor.name}
                  onChange={(e) => {
                    setEditorError(null);
                    setEditor({ ...editor, name: e.target.value });
                  }}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-sm font-semibold focus:outline-none focus:border-[var(--accent-color)]"
                />
              </label>

              {editor.target === 'kit' && (
                <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700">
                  <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
                    {t('Количество (шт.)')}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setEditor({ ...editor, qty: Math.max(1, editor.qty - 1) })
                      }
                      aria-label={t('Уменьшить количество')}
                      className="w-10 h-10 rounded-xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 grid place-items-center cursor-pointer"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <span className="w-8 text-center font-mono-tabular text-sm font-bold">
                      {editor.qty}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setEditor({ ...editor, qty: Math.min(99, editor.qty + 1) })
                      }
                      aria-label={t('Увеличить количество')}
                      className="w-10 h-10 rounded-xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 grid place-items-center cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    {t('Годен до (день необязателен)')}
                  </span>
                  {editor.exp && (
                    <button
                      type="button"
                      onClick={() => setEditor({ ...editor, exp: '' })}
                      className="text-xs text-red-500 hover:underline cursor-pointer"
                    >
                      {t('Очистить дату')}
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <CustomSelect<number | ''>
                    value={editorExpParts.month}
                    ariaLabel={t('Месяц окончания срока')}
                    options={monthOptions}
                    onChange={(month) => updateEditorExpPart({ month })}
                  />
                  <CustomSelect<number | ''>
                    value={editorExpParts.year}
                    ariaLabel={t('Год окончания срока')}
                    options={yearOptions}
                    onChange={(year) => updateEditorExpPart({ year })}
                  />
                  <CustomSelect<number | ''>
                    value={editorExpParts.day}
                    ariaLabel={t('День окончания срока')}
                    options={dayOptions}
                    onChange={(day) => updateEditorExpPart({ day })}
                  />
                </div>

                <div className="flex flex-wrap gap-1.5 pt-1">
                  {QUICK_DURATION_MONTHS.map((months) => (
                    <button
                      key={months}
                      type="button"
                      onClick={() =>
                        setEditor({
                          ...editor,
                          exp: computeExpiryFromMonths(months, now),
                        })
                      }
                      className="min-h-[34px] px-3 rounded-lg bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 hover:border-[var(--accent-color)] text-xs font-mono-tabular font-semibold cursor-pointer car-transition"
                    >
                      {months === 6
                        ? t('+6 мес')
                        : tp(months / 12, ['+{} год', '+{} года', '+{} лет'])}
                    </button>
                  ))}
                </div>
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  {t('Памятка по применению (необязательно)')}
                </span>
                <input
                  type="text"
                  maxLength={200}
                  placeholder={t('Назначение или где лежит в машине')}
                  value={editor.note}
                  onChange={(e) => setEditor({ ...editor, note: e.target.value })}
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs focus:outline-none focus:border-[var(--accent-color)]"
                />
              </label>

              {editorError && (
                <p className="text-xs font-medium text-red-500">{editorError}</p>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setEditor(null)}
                  className="min-h-[44px] px-4 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-semibold cursor-pointer"
                >
                  {t('Отмена')}
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] px-5 rounded-xl text-xs font-semibold cursor-pointer"
                  style={{
                    backgroundColor: 'var(--accent-color)',
                    color: 'var(--accent-contrast)',
                  }}
                >
                  {t('Сохранить')}
                </button>
              </div>
            </form>
          </div>,
          modalHostEl ?? document.body,
        )}

      {/* Modal 2: Standard Kit Picker (KZ / RU / US) */}
      {refPickerOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className={`${
              modalHostEl ? 'pointer-events-auto absolute' : 'fixed'
            } inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-4`}
            onClick={() => setRefPickerOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-label={t('Выбор состава по стандарту')}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl rounded-3xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700/80 p-4 sm:p-5 shadow-2xl text-zinc-900 dark:text-zinc-100 flex flex-col max-h-full gap-3"
            >
              <div className="flex items-start justify-between gap-3 shrink-0">
                <div>
                  <h3 className="font-display text-base sm:text-lg font-bold">
                    {t('{} ({} поз.)', t(activeStandard.title), activeStandard.items.length)}
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                    {t(activeStandard.subtitle)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setRefPickerOpen(false)}
                  aria-label={t('Закрыть')}
                  className="min-w-[44px] min-h-[44px] rounded-xl bg-zinc-100 dark:bg-[#333742] hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-300 grid place-items-center shrink-0 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
                <SegmentedSwitch<KitStandardCountry>
                  value={standardCountry}
                  onChange={handleSelectStandardCountry}
                  size="xs"
                  ariaLabel={t('Стандарт страны')}
                  options={[
                    { value: 'kz', label: t('Казахстан') },
                    { value: 'ru', label: t('Россия') },
                    { value: 'us', label: t('США') },
                  ]}
                />

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedPresetKeys(new Set(availablePresets.map((p) => p.key)))
                    }
                    disabled={availablePresets.length === 0}
                    className="min-h-[36px] px-3 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-semibold cursor-pointer disabled:opacity-40"
                  >
                    {t('Выбрать все ({})', availablePresets.length)}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedPresetKeys(new Set())}
                    disabled={selectedPresetKeys.size === 0}
                    className="min-h-[36px] px-3 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-semibold cursor-pointer disabled:opacity-40"
                  >
                    {t('Снять все')}
                  </button>
                </div>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto car-scroll space-y-1.5 pr-0.5">
                {activeStandard.items.map((preset, idx) => {
                  const alreadyHave = hasMatchingKitItem(firstAid.kitItems, preset.name);
                  const checked = !alreadyHave && selectedPresetKeys.has(preset.key);
                  return (
                    <button
                      key={preset.key}
                      type="button"
                      disabled={alreadyHave}
                      onClick={() => {
                        setSelectedPresetKeys((prev) => {
                          const next = new Set(prev);
                          if (next.has(preset.key)) next.delete(preset.key);
                          else next.add(preset.key);
                          return next;
                        });
                      }}
                      className={`w-full p-3 rounded-xl border text-left flex items-start gap-3 car-transition ${
                        alreadyHave
                          ? 'bg-zinc-50/60 dark:bg-[#2A2D36] border-zinc-200/70 dark:border-zinc-700/60 opacity-65 cursor-default'
                          : checked
                            ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white cursor-pointer'
                            : 'bg-zinc-50 dark:bg-[#333742] border-zinc-200 dark:border-zinc-700 hover:border-zinc-400 cursor-pointer'
                      }`}
                    >
                      <span
                        className={`w-5 h-5 mt-0.5 rounded-md border flex items-center justify-center shrink-0 ${
                          alreadyHave
                            ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-500'
                            : checked
                              ? 'border-[var(--accent-color)] bg-[var(--accent-color)] text-white'
                              : 'border-zinc-300 dark:border-zinc-600'
                        }`}
                      >
                        {(checked || alreadyHave) && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs sm:text-sm font-semibold">
                          {idx + 1}. {t(preset.name)}
                          {alreadyHave && (
                            <span className="ml-2 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                              {t('· уже есть')}
                            </span>
                          )}
                        </div>
                        <div
                          className={`text-[11px] mt-0.5 leading-snug ${
                            checked && !alreadyHave
                              ? 'text-white/80 dark:text-zinc-600'
                              : 'text-zinc-500 dark:text-zinc-400'
                          }`}
                        >
                          {t(preset.note)}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={selectedPresetKeys.size === 0}
                onClick={handleConfirmRefAdd}
                className="w-full min-h-[44px] rounded-full text-sm font-semibold cursor-pointer disabled:opacity-40 shrink-0"
                style={{
                  backgroundColor: 'var(--accent-color)',
                  color: 'var(--accent-contrast)',
                }}
              >
                {selectedPresetKeys.size > 0
                  ? t('Добавить отмеченные ({})', selectedPresetKeys.size)
                  : t('Все позиции уже добавлены')}
              </button>
            </div>
          </div>,
          modalHostEl ?? document.body,
        )}
    </div>
  );
};
