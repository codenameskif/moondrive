import { FeatureHelp } from '../../../FeatureHelp';
import React, { useEffect, useState } from 'react';
import { compare, readCheck, refuel, saveCheck } from '../../../../utils/fuelComparison';
import { t, getAppLocale } from '../../../../utils/i18n';
export function FuelComparison({ vehicle }: { vehicle: string }) {
  const [c, set] = useState(() => readCheck(vehicle));
  const [failed, error] = useState(false);
  useEffect(() => {
    const refresh = () => set(readCheck(vehicle));
    refresh();
    window.addEventListener('md-fuel-check', refresh);
    return () => window.removeEventListener('md-fuel-check', refresh);
  }, [vehicle]);
  const rows = compare(c);
  const labels = {
    rpm: t('Разброс оборотов'),
    adv: t('Угол зажигания'),
    knockRetard: t('Коррекция детонации'),
    fuelRate: t('Расход'),
    stft: 'STFT',
    ltft: 'LTFT',
  };
  const codes = c.after.codes.filter((code) => !c.before.codes.includes(code));
  function mark() {
    if (
      !window.confirm(
        'MoonDrive · ' + t('Отметить заправку сейчас? Текущие замеры станут базой для нового сравнения.'),
      )
    )
      return;
    error(!saveCheck(vehicle, refuel(readCheck(vehicle), Date.now())));
  }
  return (
    <div data-setting="fuel-check" className="space-y-2 rounded-xl bg-zinc-50 dark:bg-[#333742] p-3.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm font-medium">{t('После заправки')}<FeatureHelp topic="fuel" /></div>
        <button
          type="button"
          className="min-h-[44px] rounded-xl px-3 bg-zinc-200 dark:bg-zinc-700 font-medium"
          onClick={mark}
        >
          {t('Отметить заправку')}
        </button>
      </div>
      {failed && <p role="alert">{t('Не удалось сохранить отметку')}</p>}
      {c.mark > 0 && <div>{new Date(c.mark).toLocaleString(getAppLocale())}</div>}
      <p>
        {!c.mark
          ? t('Сначала поездите с OBD на прогретом двигателе. После заправки нажмите кнопку.')
          : c.before.rows.length < 12
            ? t('До заправки мало замеров. Собираем базу для следующей.')
            : !rows.length
              ? t('Ждём замеров в сопоставимых условиях.')
              : rows.some((r) => r.repeat)
                ? t('Повторяющиеся изменения отмечены знаком Δ.')
                : t('Устойчивых изменений по доступным замерам пока нет.')}
      </p>
      <p>
        {t('Замеры до / после')} · {c.mark ? c.before.rows.length : c.after.rows.length} /{' '}
        {c.mark ? c.after.rows.length : '—'}
      </p>
      {rows.map(({ metric: k, from, to, bin, repeat }) => {
        const idle = bin === 'idle';
        const unit =
          k === 'rpm'
            ? t('об/мин')
            : k === 'fuelRate'
              ? idle
                ? t('л/ч')
                : t('л/100 км')
              : k === 'ltft' || k === 'stft'
                ? '%'
                : '°';
        return (
          <div key={bin + k} className="flex flex-wrap justify-between gap-1">
            <span>
              {repeat ? 'Δ ' : ''}
              {labels[k]} · {idle ? t('Холостой ход') : t('В движении')}
            </span>
            <span className="font-mono-tabular">
              {from.toFixed(1)} → {to.toFixed(1)} {unit}
            </span>
          </div>
        );
      })}
      {c.mark > 0 && codes.length > 0 && (
        <p>
          {t('Коды пропусков, замеченные только после отметки')} · {codes.join(', ')}
        </p>
      )}
      <p className="opacity-75">
        {t(
          'Изменения могут зависеть от погоды и состояния двигателя. По OBD нельзя определить качество топлива или октановое число.',
        )}
      </p>
    </div>
  );
}
