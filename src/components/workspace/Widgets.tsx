import React, { useContext, useEffect, useState, useRef } from 'react';
import {
  Wind,
  Droplets,
  Signal,
  MapPin,
  CloudSun,
  CloudRain,
  CloudSnow,
  CloudFog,
  Cloud,
  Moon,
  Sun,
  Heart,
  Shuffle,
  SkipBack,
  SkipForward,
  Pause,
  Play,
  ListMusic,
  Disc3,
  Volume2,
  VolumeX,
  Navigation,
  Gauge,
  SquareParking,
  Layers,
  ContactRound,
  Maximize2,
  Activity,
  Thermometer,
  BatteryCharging,
  Lightbulb,
  LockKeyhole,
  LockKeyholeOpen,
  CarFront,
  CalendarDays,
} from 'lucide-react';
import { WifiSolid, MoonSolid, SunSolid, BluetoothSolid, FuelSolid } from '../icons/SolidIcons';
import { getDockItemMeta, renderDockIcon } from '../../data/dockIcons';
import type { HomeViewProps as Home } from '../views/HomeView';
import { t, getAppLocale } from '../../utils/i18n';
import { formatSignedTemp } from '../../utils/weatherInsights';
import { describeWmoCode } from '../../hooks/useWeather';
import { convertSpeedValue, convertDistanceValue, distanceUnitLabel, speedUnitLabel } from '../../utils/units';
import { convTemp, tempUnitLabel } from '../../utils/obdDiagnostics';
import { getTireSeverity, formatTpmsValue, tpmsUnitShort } from '../../utils/tpms';
import { BodyContext } from '../../hooks/useBody';
import { HorizontalCarTpms } from '../widgets/VehicleTpmsWidget';
import { AdaptiveWall } from '../AdaptiveWall';
import { LauncherBackground } from '../LauncherBackground';
import { raster } from '../../utils/wallpaper';
import type { BackgroundStyle, DockItemId } from '../../types/launcher';
export type Props = { p: Home };
export function Paper({ kind, preview = false }: { kind: BackgroundStyle; preview?: boolean }) {
  const prefix = 'paper-' + React.useId().replace(/[^a-z0-9_-]/gi, '');
  return (
    <div className="ws-paper" data-preview={preview}>
      {raster(kind) ? (
        <AdaptiveWall kind={kind} preview={preview}>
          {(url, _, frame) =>
            url ? (
              <img
                src={url}
                alt=""
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  objectPosition: frame.x + '% ' + frame.y + '%',
                }}
              />
            ) : null
          }
        </AdaptiveWall>
      ) : (
        <LauncherBackground style={kind} preview={preview} idPrefix={prefix} />
      )}
    </div>
  );
}
export function Time({ p, small = false }: Props & { small?: boolean }) {
  const digits = new Intl.DateTimeFormat(getAppLocale(p.language), {
    hour: '2-digit',
    minute: '2-digit',
    ...(p.timeFormat !== 'auto' && p.timeFormat ? { hour12: p.timeFormat === '12' } : {}),
  }).formatToParts(p.now);
  return (
    <span className="ws-time">
      {digits.map(({ type, value }, i) => (
        <span
          key={i}
          style={
            type === 'dayPeriod'
              ? { fontSize: '.34em' }
              : type === 'minute' && !small
                ? { color: 'var(--hot)' }
                : undefined
          }
        >
          {value}
        </span>
      ))}
    </span>
  );
}
export function Status({ p, clock = false }: Props & { clock?: boolean }) {
  const c = p.workspace!,
    net = c.network,
    hw = p.hardwareModules;
  if (!c.status) return null;
  return (
    <div className="ws-status">
      {clock && (
        <button onClick={p.onOpenCalendar}>
          <Time p={p} small />
        </button>
      )}
      <button aria-label={t('Тема')} onClick={p.onToggleTheme}>
        {p.isDark ? <MoonSolid /> : <SunSolid />}
      </button>
      <button aria-label={t('Подключения')} onClick={p.onOpenConnectivity}>
        <span style={{ opacity: (c.wifi ?? net.connectionType === 'wifi') ? 1 : 0.4 }}>
          <WifiSolid />
        </span>
        <span style={{ opacity: hw?.bluetoothEnabled ? 1 : 0.4 }}>
          <BluetoothSolid />
        </span>
        <Signal size={22} opacity={net.online ? 1 : 0.4} />
        <small>{net.online ? (net.effectiveType || '').toUpperCase() : '—'}</small>
      </button>
    </div>
  );
}
export function Place({ p }: Props) {
  return (
    <button className="ws-place" onClick={p.onOpenWeatherSettings}>
      <MapPin size={21} />
      <span>
        {p.weather?.locationLabel || p.workspace?.city || p.osmRoadInfo?.streetName || t('Местоположение')}
      </span>
    </button>
  );
}
export function WeatherCard({ p, width, height }: Props & { width: number; height: number }) {
  const data = p.weather;
  const unit = p.tempUnit ?? 'c';
  const temp = data?.temperatureC ?? p.telemetry.outsideTempC;
  const hourly = data?.hourly3h?.slice(0, 3) ?? [];
  const showDetails = !!data && height >= 180 && width >= 214;
  const showHours = showDetails && height >= 254 && width >= 255 && hourly.length > 0;
  const wide = width > height * 1.95;
  const large = Math.min(
    width * (wide ? 0.205 : 0.31),
    height * (showHours ? 0.24 : showDetails ? 0.3 : 0.43),
    125,
  );
  const font = Math.min(23, width / 13, height / (showHours ? 16.6 : showDetails ? 10.6 : 6));
  const Icon = skyIcon(data?.weatherCode, data?.isDay);
  return (
    <button
      className={'ws-card ws-weather' + (wide ? ' is-wide' : '')}
      onClick={p.onOpenFullWeather}
      aria-label={t('Погода')}
      style={{ fontSize: font, padding: Math.min(20, width * 0.05, height * 0.045) }}
    >
      {height >= 216 && (data || p.workspace?.city) && (
        <span className="ws-weather-place">
          <MapPin size="1em" />
          <span>{data?.locationLabel || p.workspace?.city || t('Погода')}</span>
        </span>
      )}
      <span className="ws-weather-main">
        <span className="ws-weather-now" style={{ fontSize: large }}>
          <Icon size=".77em" />
          <b>{temp == null ? '—°' : formatSignedTemp(temp, unit)}</b>
        </span>
        <span className="ws-weather-label">
          {data ? describeWmoCode(data.weatherCode) : temp == null ? t('Нет данных') : t('Погода')}
        </span>
      </span>
      {showDetails && (
        <span className="ws-weather-details">
          <span className="ws-weather-stats">
            <span>
              <Wind size="1.15em" />
              {t('{} км/ч', Math.round(data.windKmh))}
            </span>
            <span>
              <Droplets size="1.15em" />
              {data.humidityPct}%
            </span>
          </span>
          {showHours && (
            <span className="ws-weather-hours">
              {hourly.map((hour, i) => {
                const Glyph = skyIcon(hour.weatherCode, hour.isDay);
                return (
                  <span key={i}>
                    <small>{hour.timeLabel}</small>
                    <Glyph size="1.25em" />
                    <b>{hour.temperatureC == null ? '—°' : formatSignedTemp(hour.temperatureC, unit)}</b>
                  </span>
                );
              })}
            </span>
          )}
        </span>
      )}
    </button>
  );
}
function skyIcon(code?: number | null, day?: boolean | null) {
  return code == null
    ? CloudSun
    : code === 0
      ? day
        ? Sun
        : Moon
      : code < 3
        ? CloudSun
        : code === 3
          ? Cloud
          : code < 50
            ? CloudFog
            : (code >= 71 && code <= 77) || code === 85 || code === 86
              ? CloudSnow
              : CloudRain;
}
export function Weather({ p }: Props) {
  const val = p.weather?.temperatureC ?? p.telemetry.outsideTempC;
  const code = p.weather?.weatherCode;
  const Icon = skyIcon(code, p.weather?.isDay);
  return (
    <button className="ws-sky" onClick={p.onOpenFullWeather}>
      <Icon />
      <strong>{val != null ? formatSignedTemp(val, p.tempUnit ?? 'c') : '—°'}</strong>
      <span>{code != null ? describeWmoCode(code) : t('Погода')}</span>
    </button>
  );
}
export function Clock({ p }: Props) {
  return (
    <button className="ws-clock" onClick={p.onOpenCalendar}>
      <Time p={p} />
      <span>
        {p.now.toLocaleDateString(getAppLocale(p.language), {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
        })}
      </span>
    </button>
  );
}
export function Hero({ p }: Props) {
  return (
    <>
      <div className="ws-intro">
        <Place p={p} />
        <Clock p={p} />
        <Weather p={p} />
      </div>
      <div className="ws-actions">
        {[
          [Navigation, t('Навигация'), t('Открыть карты'), p.onOpenMaps],
          [Gauge, t('Автомобиль'), t('Телеметрия'), p.onOpenVehicleView],
          [SquareParking, t('Парковка'), t('Парковочный таймер'), () => p.onToggleExpandWidget('parking')],
        ].map(([Icon, title, note, fn]: any) => (
          <button key={title} onClick={fn}>
            <Icon />
            <span>
              <b>{title}</b>
              <small>{note}</small>
            </span>
          </button>
        ))}
      </div>
    </>
  );
}
const tracksTime = (s: number) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
export function Cover({ p }: Props) {
  const ext = p.usingExternalMedia ? p.externalMedia : null,
    url = ext
      ? ext.artworkDataUrl || ext.iconDataUrl
      : p.activeSource === 'fm'
        ? undefined
        : p.currentTrack?.coverArtUrl;
  return <span className="ws-cover">{url ? <img src={url} alt="" /> : <Disc3 />}</span>;
}
export function Music({ p, layout = 'card' }: Props & { layout?: 'card' | 'strip' | 'bar' | 'mini' | 'tiny' }) {
  const fm = p.activeSource === 'fm',
    ext = p.usingExternalMedia ? p.externalMedia : null;
  const title =
    ext?.title || (fm ? 'FM ' + p.fmFrequency : ext?.appName || p.currentTrack?.title) || t('Треки не выбраны');
  const sub =
    ext?.artist ||
    ext?.appName ||
    (!fm && p.currentTrack?.artist) ||
    (p.activeSource === 'local' ? t('Локально') : p.activeSource.toUpperCase());
  const duration = (ext ? ext.durationSec : fm ? 0 : p.currentTrack?.durationSec) ?? 0;
  const [s, set] = useState(0),
    prev = useRef(40);
  useEffect(() => {
    const sync = () => set(Math.max(0, Math.floor(ext?.positionSec ?? p.getElapsedSec?.() ?? 0)));
    sync();
    return p.subscribeElapsed?.(sync);
  }, [p.getElapsedSec, p.subscribeElapsed, ext?.positionSec, p.currentTrack?.id]);
  const elapsed = Math.min(duration, s),
    playing = ext?.isPlaying ?? p.isPlaying;
  const ctx = p.workspace!,
    vol = p.audioSettings.volume;
  const toggle = () => {
    if (!ext && !fm && !p.currentTrack && p.tracks.length === 0) p.onOpenFullMedia();
    else p.onTogglePlay();
  };
  return (
    <div className={'ws-card ws-player ws-player-' + layout}>
      {layout === 'bar' && (
        <button
          className="ws-volume"
          aria-label={t('Громкость')}
          onClick={() => {
            if (vol > 0) prev.current = vol;
            p.onAudioChange({ volume: vol > 0 ? 0 : prev.current });
          }}
        >
          {vol ? <Volume2 /> : <VolumeX />}
        </button>
      )}
      <button className="ws-meta" onClick={p.onOpenFullMedia}>
        <Cover p={p} />
        <span>
          <b style={title.length > 15 ? { fontSize: '18px' } : undefined}>{title}</b>
          <small>{sub}</small>
        </span>
      </button>
      {layout !== 'strip' && layout !== 'tiny' && (
        <button
          aria-label={t('Избранное')}
          className="ws-like"
          onClick={p.onToggleLike}
          aria-pressed={p.isLiked}
        >
          <Heart fill={p.isLiked ? 'currentColor' : 'none'} />
        </button>
      )}
      {layout !== 'bar' && layout !== 'tiny' && (
        <div className="ws-progress">
          <input
            type="range"
            min="0"
            aria-label={t('Перемотка')}
            max={duration || 1}
            value={elapsed}
            onChange={(e) => p.onSeekTrack(+e.currentTarget.value)}
            disabled={!duration || ext?.canSeek === false}
            style={{
              background:
                'linear-gradient(to right,var(--hot) ' +
                (duration ? (elapsed / duration) * 100 : 0) +
                '%,var(--track) 0)',
            }}
          />
          <div>
            <span>{tracksTime(elapsed)}</span>
            <span>{duration ? tracksTime(duration) : '–:––'}</span>
          </div>
        </div>
      )}
      <div className="ws-transport">
        {layout === 'card' && (
          <button
            aria-label={t('В случайном порядке')}
            className="ws-shuffle"
            aria-pressed={ctx.shuffle}
            onClick={ctx.toggleShuffle}
            disabled={!!ext || fm}
          >
            <Shuffle />
          </button>
        )}
        <button aria-label={t('Предыдущий трек')} onClick={p.onPrevTrack}>
          <SkipBack fill="currentColor" />
        </button>
        <button aria-label={playing ? t('Пауза') : t('Воспроизвести')} className="ws-play" onClick={toggle}>
          {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
        </button>
        <button aria-label={t('Следующий трек')} onClick={p.onNextTrack}>
          <SkipForward fill="currentColor" />
        </button>
        {layout === 'card' && (
          <button aria-label={t('Плейлист')} className="ws-queue" onClick={p.onOpenFullMedia}>
            <ListMusic />
          </button>
        )}
      </div>
    </div>
  );
}
export function Apps({ p }: Props) {
  const defaults: DockItemId[] = ['weather', 'phone', 'android_auto', 'dvr', 'apps'];
  let items: (DockItemId | 'contacts')[] = p.layout.appsWidgetApps?.length
    ? [...p.layout.appsWidgetApps].slice(0, 6)
    : [...defaults.slice(0, 3), 'contacts', ...defaults.slice(3)];
  const accents = ['#ffc372', '#64daba', '#70cfff', '#8ab5ff', '#fb7276', 'currentColor'];
  return (
    <div className="ws-card ws-apps">
      {items.map((id, i) => {
        const meta = id === 'contacts' ? null : getDockItemMeta(id, p.androidApps, p.layout.pinnedAndroidApps);
        return (
          <button
            key={id}
            onClick={() => (id === 'contacts' ? p.onNavigateScreen?.('phone') : p.workspace!.action(id))}
          >
            <i style={{ color: accents[i] }}>
              {id === 'contacts' ? (
                <ContactRound />
              ) : id === 'weather' ? (
                <CloudSun />
              ) : id === 'android_auto' ? (
                <Layers />
              ) : (
                renderDockIcon(id, undefined, '', p.androidApps, p.layout.pinnedAndroidApps, true)
              )}
            </i>
            <span>{meta ? t(meta.label) : t('Контакты')}</span>
          </button>
        );
      })}
    </div>
  );
}
export function stats(p: Home) {
  const { telemetry: v, language: l, vehicleSettings: u, obdState: o } = p,
    vals = o?.values ?? {},
    speed = convertSpeedValue(p.workspace!.speed, u.speedUnit, l),
    distance = (km?: number | null) => convertDistanceValue(km, u.distanceUnit, u.speedUnit, l);
  const fmt = (n?: number | null, d = 0) =>
    n != null && Number.isFinite(n)
      ? n.toLocaleString(getAppLocale(l), { maximumFractionDigits: d, minimumFractionDigits: d })
      : '—';
  const cons =
    v.tripKm && v.tripKm > 0.1 && v.tripFuelLiters != null
      ? (v.tripFuelLiters * 100) / v.tripKm
      : (vals.recentCons ?? vals.cons);
  const fuel = v.fuelLevelPct ?? vals.fuel;
  const range =
    fuel != null && cons != null && cons > 0 ? (fuel * (p.maintenanceSettings?.tankLiters ?? 55)) / cons : null;
  const cool = v.coolantTempC ?? vals.ect;
  const dist = distanceUnitLabel(u.distanceUnit, u.speedUnit, l);
  return {
    speed,
    limit: convertSpeedValue(p.osmRoadInfo?.speedLimitKmh, u.speedUnit, l),
    fmt,
    unit: speedUnitLabel(u.speedUnit, l),
    data: [
      [Gauge, t('Скорость'), fmt(speed), speedUnitLabel(u.speedUnit, l), 'var(--hot)'],
      [Navigation, t('Пройдено'), fmt(distance(v.tripKm), 1), dist, '#70cfff'],
      [FuelSolid, t('Расход'), fmt(cons, 1), t('л/100 км'), '#ffc372'],
      [
        Thermometer,
        t('Охлаждение'),
        fmt(cool == null ? null : convTemp(cool, p.tempUnit ?? 'c')),
        tempUnitLabel(p.tempUnit ?? 'c'),
        '#64daba',
      ],
      [BatteryCharging, t('Аккумулятор'), fmt(v.voltage12v, 1), t('В'), '#64daba'],
      [FuelSolid, t('Запас хода'), fmt(distance(range)), dist, '#ffc372'],
      [Activity, t('В пути'), fmt(v.driveMinutes), t('мин'), '#70cfff'],
    ] as const,
  };
}
export function SpeedLimit({ p }: Props) {
  const limit = stats(p).limit;
  return limit != null && limit > 0 ? <span className="ws-limit">{limit}</span> : null;
}
export function Metrics({
  p,
  layout = 'card',
}: Props & { layout?: 'card' | 'cockpit' | 'portrait' | 'speed' }) {
  const { data, speed, unit } = stats(p);
  const array = { card: [1, 2, 3, 4], portrait: [0, 1, 5], cockpit: [5, 3, 4, 1, 2], speed: [1, 6, 2] }[layout];
  return (
    <button className={'ws-card ws-metrics ws-metrics-' + layout} onClick={p.onOpenVehicleView}>
      {(layout === 'card' || layout === 'speed') && (
        <span className="ws-title">
          {layout === 'card' ? <Activity /> : <Gauge />}
          {t('Поездка')}
          {layout === 'card' ? <Maximize2 /> : <SpeedLimit p={p} />}
        </span>
      )}
      {layout === 'speed' && (
        <span className="ws-kmh">
          <b>{stats(p).fmt(speed)}</b> {unit}
        </span>
      )}
      <span className="ws-values">
        {array.map((i) => {
          const [Icon, name, value, unit, color] = data[i];
          return (
            <span key={i}>
              <span>
                <Icon style={{ color }} />
                {name}
              </span>
              <strong>
                {value}
                <small>{unit}</small>
              </strong>
            </span>
          );
        })}
      </span>
    </button>
  );
}
export function Vehicle({ p, full = false }: Props & { full?: boolean }) {
  const body = useContext(BodyContext),
    u = p.vehicleSettings.tpmsUnit,
    tu = p.tempUnit ?? 'c',
    tel = p.telemetry;
  const open = body.doorFL || body.doorFR || body.doorRL || body.doorRR;
  const locked = body.locked ?? tel.doorsLocked,
    lamp = body.lowBeam ?? tel.headlightsOn;
  return (
    <button
      className={'ws-car ' + (full ? 'ws-car-full' : 'ws-card')}
      onClick={p.onOpenTpmsView || p.onOpenVehicleView}
    >
      <span className="ws-title">
        {!full && (
          <>
            <CarFront />
            {t('Автомобиль')}
          </>
        )}
        <small>
          {full && t('Давление') + ', '}
          {tpmsUnitShort(u)}
          {full ? ' · ' + t('Температура') + ', ' : ' / '}
          {tempUnitLabel(tu)}
        </small>
      </span>
      <div className="ws-auto">
        <HorizontalCarTpms
          telemetry={{ ...tel, headlightsOn: lamp, trunkOpen: body.trunk ?? tel.trunkOpen }}
          tpmsUnit={u}
          tempUnit={tu}
          scale="column"
        />
      </div>
      <span className="ws-tires">
        {(['fl', 'rl', 'fr', 'rr'] as const).map((key) => {
          const { bar, tempC } = tel.tiresBar[key];
          return (
            <span key={key}>
              <i
                style={{
                  background: bar == null ? '#888' : getTireSeverity(bar) === 'normal' ? '#64daba' : '#fa6060',
                }}
              />
              {bar == null ? '—' : formatTpmsValue(bar, u)}
              <small>{tempC == null ? '—' : Math.round(convTemp(tempC, tu)) + '°'}</small>
            </span>
          );
        })}
      </span>
      <span className="ws-lock">
        <span>
          {locked && !open ? <LockKeyhole /> : <LockKeyholeOpen />}
          {open
            ? t('Дверь открыта')
            : locked == null
              ? t('Замки: нет данных')
              : locked
                ? t('Замки закрыты')
                : t('Замки открыты')}
        </span>
        <span>
          <Lightbulb />
          {lamp == null ? t('Свет: нет данных') : lamp ? t('Свет включён') : t('Свет выключен')}
        </span>
      </span>
    </button>
  );
}
