import { lazy, Suspense, type ComponentProps, type ComponentType } from 'react';
import { MapRuntimeFallback } from './map/MapRuntimeFallback';

/**
 * Редко открываемые экраны и окна грузятся отдельными файлами: главный экран
 * запускается быстрее, а сами экраны подгружаются в фоне (см. preloadSecondaryScreens),
 * поэтому при нажатии открываются без задержки.
 */
function lazyScreen<M, P extends object>(
  importer: () => Promise<M>,
  pick: (module: M) => ComponentType<P>,
) {
  const loader = async () => {
    try {
      const m = await importer();
      return { default: pick(m) };
    } catch {
      await new Promise((r) => setTimeout(r, 300));
      const m = await importer();
      return { default: pick(m) };
    }
  };
  const Lazy = lazy(loader);
  const Wrapped = (props: P) => (
    <Suspense fallback={null}>
      <Lazy {...(props as ComponentProps<typeof Lazy>)} />
    </Suspense>
  );
  return { Wrapped, loader };
}

const settings = lazyScreen(() => import('./views/SettingsView'), (m) => m.SettingsView);
const checklist = lazyScreen(() => import('./views/RoadChecklistView'), (m) => m.RoadChecklistView);
const weather = lazyScreen(() => import('./views/WeatherView'), (m) => m.WeatherView);
const drivingScreen = lazyScreen(() => import('./DrivingSpeedScreen'), (m) => m.DrivingSpeedScreen);
const phone = lazyScreen(() => import('./views/PhoneView'), (m) => m.PhoneView);
const apps = lazyScreen(() => import('./views/AppsView'), (m) => m.AppsView);
// MapLibre 6 can contain BigInt literals that older WebViews cannot parse.
// Keep the main launcher and external navigation available if this chunk fails.
export async function loadMapScreen() {
  if (typeof BigInt !== 'function') return { default: MapRuntimeFallback };
  try {
    const module = await import('./views/MapView');
    return { default: module.MapView };
  } catch {
    return { default: MapRuntimeFallback };
  }
}
const map = lazyScreen(loadMapScreen, (m) => m.default);
const connections = lazyScreen(() => import('./ConnectionsModal'), (m) => m.ConnectionsModal);
const telemetry = lazyScreen(() => import('./TelemetryModal'), (m) => m.TelemetryModal);
const tpms = lazyScreen(() => import('./modals/VehicleTpmsModal'), (m) => m.VehicleTpmsModal);
const warnings = lazyScreen(() => import('./modals/WarningsModal'), (m) => m.WarningsModal);
const maintenance = lazyScreen(() => import('./modals/NearestMaintenanceModal'), (m) => m.NearestMaintenanceModal);
const calendar = lazyScreen(() => import('./modals/CalendarModal'), (m) => m.CalendarModal);
const blePicker = lazyScreen(() => import('./modals/BleObdPickerModal'), (m) => m.BleObdPickerModal);
const appUpdate = lazyScreen(() => import('./modals/AppUpdateModal'), (m) => m.AppUpdateModal);
const pairing = lazyScreen(() => import('./modals/DevicePairingModal'), (m) => m.DevicePairingModal);
const firstRun = lazyScreen(() => import('./modals/FirstRunSetupModal'), (m) => m.FirstRunSetupModal);

export const SettingsView = settings.Wrapped;
export const RoadChecklistView = checklist.Wrapped;
export const WeatherView = weather.Wrapped;
export const DrivingSpeedScreen = drivingScreen.Wrapped;
export const PhoneView = phone.Wrapped;
export const AppsView = apps.Wrapped;
export const MapView = map.Wrapped;
export const ConnectionsModal = connections.Wrapped;
export const TelemetryModal = telemetry.Wrapped;
export const VehicleTpmsModal = tpms.Wrapped;
export const WarningsModal = warnings.Wrapped;
export const NearestMaintenanceModal = maintenance.Wrapped;
export const CalendarModal = calendar.Wrapped;
export const BleObdPickerModal = blePicker.Wrapped;
export const AppUpdateModal = appUpdate.Wrapped;
export const DevicePairingModal = pairing.Wrapped;
export const FirstRunSetupModal = firstRun.Wrapped;

// Порядок: сначала то, что открывают чаще всего
export const SECONDARY_SCREEN_LOADERS = [
  apps, settings, weather, phone, drivingScreen, checklist, connections, telemetry, warnings,
  maintenance, calendar, tpms, pairing, blePicker, appUpdate, firstRun, map,
].map((x) => x.loader);

/** Подгружает остальные экраны в фоне, пока приложение простаивает. */
export function preloadSecondaryScreens(): () => void {
  if (import.meta.env.MODE === 'test') {
    return () => undefined;
  }
  let cancelled = false;
  let index = 2;
  const PRELOAD_ORDER = SECONDARY_SCREEN_LOADERS;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const next = () => {
    if (cancelled || index >= PRELOAD_ORDER.length) return;
    const loader = PRELOAD_ORDER[index++];
    void loader().catch(() => undefined).finally(() => {
      if (!cancelled) timer = setTimeout(next, 300);
    });
  };
  // Preload Apps & Settings immediately after initial paint so dock navigation has zero delay
  timer = setTimeout(() => {
    if (cancelled) return;
    void Promise.allSettled([PRELOAD_ORDER[0](), PRELOAD_ORDER[1]()]).finally(() => {
      if (!cancelled) timer = setTimeout(next, 800);
    });
  }, 150);
  return () => {
    cancelled = true;
    if (timer) clearTimeout(timer);
  };
}
