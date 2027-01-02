import { SettingsChoice } from '../../SettingsChoice';
import {BodyPanel} from "./BodyPanel";
import { FeatureHelp } from '../../FeatureHelp';
import { useMemo, useState, useEffect, useContext } from 'react';
import { t } from '../../../utils/i18n';
import { getNativeBridge } from '../../../utils/nativeBridge';
import { clearTrackParts, BOX, TRACE, csv, exportRoad, parseGPX, read, toGPX, write, type Incident } from '../../../utils/road';
import { roadCommand, RoadContext } from '../../../hooks/useRoad';
import { loadGpsTrack, clearGpsTrack, type GpsTrackPoint } from '../../../utils/gpsTrack';
import { clearTripJournal } from '../../../utils/tripJournal';
import { clearTelemetryLogs } from '../../../utils/localDb';
import { DEFAULT_SETTINGS } from '../../../data/defaults';
import type { LauncherSettings as Profile } from '../../../types/launcher';

const control =
  'rounded-xl bg-zinc-100 dark:bg-white/[0.08] text-sm min-h-[44px] px-3 py-2 max-w-full disabled:opacity-50';
const group = 'flex flex-wrap gap-2 items-center';
const section = 'space-y-3 pt-4 border-t border-zinc-200 dark:border-zinc-700 text-sm';
type Props = { settings: Profile; update: (fn: (p: Profile) => Profile) => void };
function save(name: string, data: string) {
  try {
    window.alert('MoonDrive · ' + exportRoad(name, data));
  } catch {
    window.alert('MoonDrive · ' + t('Ошибка сохранения файла'));
  }
}
function Wheel({ settings, update }: Props) {
  const learnText = t('Обучить кнопку'),
    androidText = t('Только Android APK');
  const learnHint = t('Нажмите кнопку на руле в течение 12 секунд');
  const [key, setKey] = useState(''),
    [learn, listen] = useState(false);
  const bridge = getNativeBridge(),
    bindings = settings.wheel ?? {},
    packed = JSON.stringify(bindings);
  useEffect(() => {
    if (!learn) return;
    const done = (e: Event) => {
      setKey(String((e as CustomEvent).detail));
      listen(false);
    };
    const timer = setTimeout(() => listen(false), 12000);
    window.addEventListener('md-learn', done);
    bridge?.wheelKeys?.(packed, true);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('md-learn', done);
      bridge?.wheelKeys?.(packed, false);
    };
  }, [learn, packed, bridge]);
  const actions: Record<string, string> = {
    home: t('Домой'),
    map: t('Карта'),
    phone: t('Телефон'),
    media: t('Музыка'),
    play: t('Пуск / пауза'),
    mute: t('Без звука'),
    next: t('Следующий трек'),
    prev: t('Предыдущий трек'),
    record: t('Сохранить событие'),
  };
  for (const rule of settings.automationSettings?.rules ?? [])
    if (rule.enabled && settings.automationSettings?.enabled) actions['rule:' + rule.id] = rule.name;
  const keys = Array.from(
    new Set(
      Object.keys(bindings)
        .map((k) => k.split(':')[0])
        .concat(key ? [key] : []),
    ),
  );
  return (
    <div className={section} data-setting="wheel">
      <strong>{t('Кнопки руля')}<FeatureHelp topic="wheel" /></strong>
      <p>{t('Обучение на стоянке. Работают только кнопки, доступные активному лаунчеру.')}</p>
      {bridge?.wheelKeys ? (
        <button className={control} onClick={() => listen(!learn)}>
          {learn ? learnHint : learnText}
        </button>
      ) : (
        <p>{androidText}</p>
      )}
      {keys.map((code) => (
        <div className={group} key={code}>
          <b>KEY {code}</b>
          {['tap', 'hold', 'double'].map((kind, i) => {
            const id = code + ':' + kind;
            return (
              <label className="grid gap-1 max-w-full" key={id}>
                {[t('Короткое'), t('Долгое'), t('Двойное')][i]}
                <SettingsChoice
                  className={control}
                  disabled={i > 0 && !bindings[code + ':tap']}
                  value={bindings[id] ?? ''}
                  onValue={choice=> {
                    const value = choice;
                    update((p) => {
                      const wheel = { ...p.wheel };
                      if (value) wheel[id] = value;
                      else {
                        delete wheel[id];
                        if (!i) {
                          delete wheel[code + ':hold'];
                          delete wheel[code + ':double'];
                        }
                      }
                      return { ...p, wheel };
                    });
                  }}
                >
                  <option value="">{i ? t('Откл.') : t('Штатное действие')}</option>
                  {bindings[id] && !actions[bindings[id]] && (
                    <option value={bindings[id]}>{t('Сценарий недоступен')}</option>
                  )}
                  {Object.entries(actions).map(([v, label]) => (
                    <option key={v} value={v}>
                      {label}
                    </option>
                  ))}
                </SettingsChoice>
              </label>
            );
          })}
        </div>
      ))}
    </div>
  );
}
function Track() {
  const busy = t('Сначала завершите маршрут или симуляцию');
  const finish = t('Завершить TrackBack');
  const { recording, progress, blocked } = useContext(RoadContext);
  const [segments, setSegments] = useState<GpsTrackPoint[][]>([]);
  const [version, refresh] = useState(0);
  const points = useMemo(() => read<GpsTrackPoint[]>(TRACE, []), [recording, version]);
  function replace(list: GpsTrackPoint[]) {
    if (points.length && !confirm('MoonDrive · ' + t('Заменить сохранённый трек?'))) return false;
    if (!write(TRACE, list)) {
      alert('MoonDrive · ' + t('Недостаточно места для записи'));
      return false;
    }
    refresh((n) => n + 1);
    setSegments([]);
    return true;
  }
  return (
    <div className={section} data-setting="track">
      <strong>TrackBack · GPX<FeatureHelp topic="track" /></strong>
      <p>{t('Обратный след не учитывает запреты проезда. Азимут отсчитывается от севера.')}</p>
      <p>{progress || (recording ? t('Идёт запись') : t('Точек в треке') + ' ' + points.length)}</p>
      <div className={group}>
        {recording ? (
          <button className={control} onClick={() => roadCommand('pause')}>
            {t('Остановить запись')}
          </button>
        ) : progress ? (
          <button className={control} onClick={() => roadCommand('stop')}>
            {finish}
          </button>
        ) : (
          <>
            <button
              className={control}
              disabled={blocked}
              onClick={() => {
                if (replace([])) roadCommand('capture');
              }}
            >
              {t('Новый трек')}
            </button>
            <button
              className={control}
              onClick={() => {
                const list = loadGpsTrack();
                if (list.length < 2) alert('MoonDrive · ' + t('Недостаточно точек'));
                else replace(list);
              }}
            >
              {t('Взять текущий след')}
            </button>
            <label className={control}>
              {t('Импорт GPX')}
              <input
                type="file"
                className="sr-only"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  try {
                    if (file.size > 4000000) throw Error();
                    const groups = parseGPX(await new Response(file).text());
                    if (groups.length === 1) replace(groups[0]);
                    else setSegments(groups);
                  } catch {
                    alert('MoonDrive · ' + t('Проверьте GPX. До 4 МБ и 20 000 точек.'));
                  }
                }}
              />
            </label>
            {segments.length > 0 && (
              <SettingsChoice className={control} value="" onValue={choice=> replace(segments[Number(choice)])}>
                <option value="" disabled>
                  {t('Выберите участок')}
                </option>
                {segments.map((s, i) => (
                  <option key={i} value={i}>
                    {i + 1} · {s.length}
                  </option>
                ))}
              </SettingsChoice>
            )}
            {points.length > 1 && (
              <>
                <button className={control} disabled={blocked} onClick={() => roadCommand('back')}>
                  {t('Вернуться по следу')}
                </button>
                <button
                  className={control}
                  onClick={() => save('MoonDrive-' + Date.now() + '.gpx', toGPX(points))}
                >
                  {t('Экспорт GPX')}
                </button>
              </>
            )}
            {points.length > 0 && (
              <button className={control} onClick={() => replace([])}>
                {t('Удалить трек')}
              </button>
            )}
          </>
        )}
      </div>
      {blocked && <p>{busy}</p>}
    </div>
  );
}
function Box({ settings, update }: Props) {
  const [, refresh] = useState(0);
  const events = read<Incident[]>(BOX, []).filter(
    (e) => e && Array.isArray(e.rows) && e.rows.length && Array.isArray(e.reasons),
  );
  return (
    <div className={section} data-setting="box">
      <strong>{t('Автомобильный чёрный ящик')}<FeatureHelp topic="box" /></strong>
      <p>
        {t('Локально до 6 событий с GPS и телеметрией. До 60 с перед событием и 30 с после в активном лаунчере.')}
      </p>
      <div className={group}>
        <button
          className={control}
          role="switch"
          aria-checked={!!settings.recorder}
          onClick={() => update((p) => ({ ...p, recorder: !p.recorder }))}
        >
          {settings.recorder ? t('Выключить запись') : t('Включить запись')}
        </button>
        {settings.recorder && (
          <button
            className={control}
            onClick={() => {
              roadCommand('record');
              refresh((n) => n + 1);
            }}
          >
            {t('Сохранить событие')}
          </button>
        )}
      </div>
      {events.map((e) => (
        <div className={group} key={e.at}>
          <span>
            {new Date(e.at).toLocaleString()} · {e.reasons.join(' / ')}
          </span>
          <button className={control} onClick={() => save('event-' + e.at + '.json', JSON.stringify(e))}>
            JSON
          </button>
          <button className={control} onClick={() => save('event-' + e.at + '.csv', csv(e))}>
            CSV
          </button>
        </div>
      ))}
      {!!events.length && (
        <button
          className={control}
          onClick={() => {
            if (confirm('MoonDrive · ' + t('Удалить все записи событий?'))) {
              roadCommand('clear');
              refresh((n) => n + 1);
            }
          }}
        >
          {t('Очистить события')}
        </button>
      )}
    </div>
  );
}
export function RoadPanels({ tab, ...props }: Props & { tab: string }) {
  const { usbGps, usbTyres, ports } = useContext(RoadContext);
  const native = getNativeBridge();
  if (tab === 'gestures') return <Wheel {...props} />;
  if (tab === 'wx') return <Track />;
  if (tab === 'maint') return <Box {...props} />;
  if (tab === 'connections')
    return (
      <>
      <div className={section} data-setting="usb">
        <strong>{t('Устройства USB и автоматизация Android')}<FeatureHelp topic="usb" /></strong>
        {Object.entries(ports).map(([mode, state]) => (
          <p key={mode}>
            {mode} ·{' '}
            {
              {
                permission: t('Требуется разрешение'),
                conflict: t('Конфликт устройств'),
                protocol: t('Ошибка протокола'),
                waiting: t('Ожидание данных'),
                live: t('Данные поступают'),
                stale: t('Данные устарели'),
                connecting: t('Подключение'),
              }[state]
            }
          </p>
        ))}
        <p>
          GPS · {usbGps ? 'USB NMEA' : t('Нет данных USB')} · TPMS USB {usbTyres}/4
        </p>
        <button
          className={control}
          disabled={!native?.configurePeripherals}
          onClick={() => native?.configurePeripherals?.()}
        >
          {native?.configurePeripherals ? 'USB GPS / TPMS / SLCAN · Android Intent' : t('Только Android APK')}
        </button>
      </div>
      <BodyPanel {...props}/>
      </>
    );
  if (tab === 'backup')
    return (
      <div className={section} data-setting="clean">
        <strong>{t('Что удаляет очистка')}<FeatureHelp topic="clean" /></strong>
        <div className={group}>
          <button
            className={control}
            onClick={async () => {
              const { pruneLiveMapCache } = await import('../../../utils/offlineMapCache');
              alert('MoonDrive · ' + t('Удалено временных тайлов: {}', await pruneLiveMapCache(0)));
            }}
          >
            {t('Очистить временный кэш карты')}
          </button>
          <button
            className={control}
            onClick={async () => {
              if (
                !confirm(
                  'MoonDrive · ' +
                    t('Удалить поездки, трек, события, журнал ТО и диагностику? Сохраните копию заранее.'),
                )
              )
                return;
              window.dispatchEvent(new Event('md-discard-track'));
              roadCommand('stop');
              roadCommand('clear');
              clearTripJournal();
              clearGpsTrack();
              clearTrackParts();
              for (const key of [TRACE, 'moondrive:obd-history:v1', 'moondrive:precision-diagnostics:v1'])
                localStorage.removeItem(key);
              props.update((p) => ({
                ...p,
                maintenanceSettings: {
                  ...DEFAULT_SETTINGS.maintenanceSettings,
                  currency: p.maintenanceSettings.currency,
                  tireCountry: p.maintenanceSettings.tireCountry,
                },
              }));
              await clearTelemetryLogs();
            }}
          >
            {t('Очистить журналы и данные ТО')}
          </button>
          {native?.requestErase && (
            <button className={control} onClick={() => native.requestErase?.()}>
              {t('Полный сброс приложения')}
            </button>
          )}
        </div>
      </div>
    );
  return null;
}
