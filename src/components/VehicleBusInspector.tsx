import React, { useMemo, useState } from 'react';
import { CpuSolid, RadioSolid } from './icons/SolidIcons';
import { useVehicleBusSnapshot } from '../contexts/VehicleBusContext';
import {
  VEHICLE_KEY_LIST,
  VEHICLE_KEYS,
  VEHICLE_SOURCE_RANK,
  type VehicleDomain,
  type VehicleKeyId,
  type VehicleResolvedValue,
} from '../utils/vehicleBus';
import { t, useLang } from '../utils/i18n';

const DOMAIN_ORDER: Array<'all' | VehicleDomain> = [
  'all',
  'motion',
  'powertrain',
  'energy',
  'environment',
  'body',
  'climate',
  'tyres',
  'trip',
  'diagnostics',
];

function getDomainLabel(domain: 'all' | VehicleDomain): string {
  switch (domain) {
    case 'all':
      return t('Все');
    case 'motion':
      return t('Движение');
    case 'powertrain':
      return t('Двигатель');
    case 'energy':
      return t('Энергия');
    case 'environment':
      return t('Среда');
    case 'body':
      return t('Кузов');
    case 'climate':
      return t('Климат');
    case 'tyres':
      return t('Шины');
    case 'trip':
      return t('Поездка');
    case 'diagnostics':
      return t('Диагностика');
  }
}

function formatBusValue(entry: VehicleResolvedValue): string {
  const { value, key } = entry;
  const unit = VEHICLE_KEYS[key].unit;
  if (typeof value === 'boolean') {
    return value ? t('Да') : t('Нет');
  }
  if (typeof value === 'number') {
    const formatted = Number.isInteger(value) ? String(value) : value.toFixed(1);
    return unit ? `${formatted} ${unit}` : formatted;
  }
  if (typeof value === 'string') {
    return value;
  }
  if (key === 'tyres' && value && typeof value === 'object') {
    const tires = value as Record<string, { bar?: number | null }>;
    return (['fl', 'fr', 'rl', 'rr'] as const)
      .map((pos) => `${pos.toUpperCase()}:${tires[pos]?.bar?.toFixed(1) ?? '—'}`)
      .join(' ');
  }
  return JSON.stringify(value);
}

function formatSourceKind(kind: keyof typeof VEHICLE_SOURCE_RANK): string {
  return `${kind.toUpperCase()} (${VEHICLE_SOURCE_RANK[kind]})`;
}

export const VehicleBusInspector: React.FC = () => {
  useLang();
  const snapshot = useVehicleBusSnapshot();
  const [domainFilter, setDomainFilter] = useState<'all' | VehicleDomain>('all');

  const liveEntries = useMemo(() => {
    const result: VehicleResolvedValue[] = [];
    for (const key of VEHICLE_KEY_LIST) {
      const def = VEHICLE_KEYS[key];
      if (domainFilter !== 'all' && def.domain !== domainFilter) continue;
      const entry = snapshot.entries[key] as VehicleResolvedValue | undefined;
      if (entry) result.push(entry);
    }
    return result;
  }, [snapshot, domainFilter]);

  const totalLive = Object.keys(snapshot.entries).length;

  return (
    <div className="space-y-4">
      <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <CpuSolid className="w-4 h-4 text-[var(--accent-color)] shrink-0" />
            <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {t('Единая шина данных (Vehicle Bus)')}
            </span>
          </div>
          <span className="text-xs font-mono-tabular text-zinc-500 dark:text-zinc-400">
            {t('Активных ключей: {} / {}', totalLive, VEHICLE_KEY_LIST.length)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400 inline-flex items-center gap-1.5">
            <RadioSolid className="w-3.5 h-3.5" />
            {t('Источники:')}
          </span>
          {snapshot.sources.length === 0 ? (
            <span className="text-xs text-zinc-400">{t('Нет активных источников')}</span>
          ) : (
            snapshot.sources.map((src) => (
              <span
                key={src.id}
                className="px-2.5 py-1 rounded-lg text-[11px] font-mono-tabular font-semibold bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-600 text-zinc-700 dark:text-zinc-200"
                title={formatSourceKind(src.kind)}
              >
                {src.label} · {src.kind}
              </span>
            ))
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {DOMAIN_ORDER.map((domain) => {
          const active = domainFilter === domain;
          return (
            <button
              key={domain}
              type="button"
              onClick={() => setDomainFilter(domain)}
              className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold car-transition cursor-pointer border ${
                active
                  ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-900 dark:border-zinc-100'
                  : 'bg-zinc-50 dark:bg-[#333742] text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-[#3a3e4b]'
              }`}
            >
              {getDomainLabel(domain)}
            </button>
          );
        })}
      </div>

      {liveEntries.length === 0 ? (
        <div className="p-5 rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-700 text-center text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
          {t('Нет живых сигналов в выбранном домене. Подключите OBD-II, GPS или запустите Демо.')}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {liveEntries.map((entry) => {
            const def = VEHICLE_KEYS[entry.key as VehicleKeyId];
            const ageSec = Math.max(0, Math.round((snapshot.updatedAt - entry.updatedAt) / 1000));
            const ttlSec = def.ttlMs ? Math.round(def.ttlMs / 1000) : null;
            const qualityCls =
              entry.quality === 'good'
                ? 'text-emerald-600 dark:text-emerald-400'
                : entry.quality === 'estimated'
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-red-600 dark:text-red-400';

            return (
              <div
                key={entry.key}
                className="px-3.5 py-3 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 flex flex-col justify-between gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-tabular text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                    {entry.key}
                  </span>
                  <span className="px-1.5 py-0.5 rounded-md bg-white dark:bg-[#2A2D36] border border-zinc-200/80 dark:border-zinc-600/80 text-[10px] font-mono-tabular font-semibold text-zinc-600 dark:text-zinc-300 shrink-0">
                    {entry.source.label}
                  </span>
                </div>
                <div className="text-base font-mono-tabular font-bold leading-none text-zinc-900 dark:text-zinc-50 truncate">
                  {formatBusValue(entry)}
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                  <span className={`font-semibold uppercase ${qualityCls}`}>
                    {entry.quality}
                  </span>
                  <span className="font-mono-tabular">
                    {def.bestOf ? 'bestOf' : def.kind}
                    {ttlSec !== null ? ` · ${ageSec}s/${ttlSec}s` : ` · ${ageSec}s`}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
