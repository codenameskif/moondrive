import { useCallback, useMemo } from 'react';
import {
  DEFAULT_DOCK_MAX_APPS,
  getAndroidPackageFromDockId,
  MAX_DOCK_APPS,
  MIN_DOCK_APPS,
} from '../data/dockIcons';
import type {
  ActiveScreen,
  CustomPidDef,
  DockIconKey,
  DockItemId,
  LauncherSettings,
  PinnedAndroidAppMeta,
  PinnedContactItem,
  VehicleMetricKey,
} from '../types/launcher';
import type { InstalledAndroidApp } from '../types/nativeBridge';

interface UseLauncherLayoutActionsParams {
  dockApps: DockItemId[];
  androidApps: InstalledAndroidApp[];
  updateProfile: (updater: (prev: LauncherSettings) => LauncherSettings) => void;
}

export function useLauncherLayoutActions({
  dockApps,
  androidApps,
  updateProfile,
}: UseLauncherLayoutActionsParams) {
  const buildPinnedAndroidAppsMap = useCallback(
    (
      nextApps: DockItemId[],
      existingPinned?: Record<string, PinnedAndroidAppMeta>,
    ): Record<string, PinnedAndroidAppMeta> => {
      const map: Record<string, PinnedAndroidAppMeta> = {};
      for (const item of nextApps) {
        const pkg = getAndroidPackageFromDockId(item);
        if (!pkg) continue;
        const live = androidApps.find((a) => a.packageName === pkg);
        const saved = existingPinned?.[pkg];
        if (live) {
          map[pkg] = {
            packageName: live.packageName,
            label: live.label,
            category: live.category,
            iconDataUrl: live.iconDataUrl,
          };
        } else if (saved) {
          map[pkg] = saved;
        } else {
          map[pkg] = { packageName: pkg, label: pkg };
        }
      }
      return map;
    },
    [androidApps],
  );

  const handleTogglePinDockApp = useCallback(
    (id: DockItemId) => {
      updateProfile((p) => {
        const limit = Math.max(
          MIN_DOCK_APPS,
          Math.min(MAX_DOCK_APPS, Math.round(p.launcherLayout.dockMaxApps ?? DEFAULT_DOCK_MAX_APPS)),
        );
        const current = p.launcherLayout.dockApps
          .filter((d): d is DockItemId => d !== 'home')
          .slice(0, limit);
        let nextApps: DockItemId[];
        if (current.includes(id)) {
          if (current.length <= 1) return p;
          nextApps = current.filter((d) => d !== id);
        } else {
          if (current.length >= limit) return p;
          nextApps = [...current, id];
        }
        return {
          ...p,
          launcherLayout: {
            ...p.launcherLayout,
            dockApps: nextApps,
            pinnedAndroidApps: buildPinnedAndroidAppsMap(
              [...nextApps, ...(p.launcherLayout.appsWidgetApps ?? [])],
              p.launcherLayout.pinnedAndroidApps,
            ),
          },
        };
      });
    },
    [buildPinnedAndroidAppsMap, updateProfile],
  );

  const handleUpdatePinnedContacts = useCallback(
    (next: PinnedContactItem[]) => {
      updateProfile((p) => ({
        ...p,
        launcherLayout: {
          ...p.launcherLayout,
          pinnedContacts: next.slice(0, 3),
        },
      }));
    },
    [updateProfile],
  );

  const handleUpdateAppsWidgetApps = useCallback(
    (next: DockItemId[]) => {
      updateProfile((p) => ({
        ...p,
        launcherLayout: {
          ...p.launcherLayout,
          appsWidgetApps: next,
          pinnedAndroidApps: buildPinnedAndroidAppsMap(
            [...p.launcherLayout.dockApps, ...next],
            p.launcherLayout.pinnedAndroidApps,
          ),
        },
      }));
    },
    [buildPinnedAndroidAppsMap, updateProfile],
  );

  const handleUpdateVehicleWidgetMetrics = useCallback(
    (next: VehicleMetricKey[]) => {
      updateProfile((p) => ({
        ...p,
        launcherLayout: {
          ...p.launcherLayout,
          vehicleWidgetMetrics: next.slice(0, 4),
        },
      }));
    },
    [updateProfile],
  );

  const handleUpdateCustomPids = useCallback(
    (updater: (prev: CustomPidDef[]) => CustomPidDef[]) =>
      updateProfile((p) => ({
        ...p,
        customPids: updater(p.customPids),
      })),
    [updateProfile],
  );

  const handleChangeDock = useCallback(
    (nextApps: DockItemId[], nextOverrides?: Partial<Record<DockItemId, DockIconKey>>) =>
      updateProfile((p) => ({
        ...p,
        launcherLayout: {
          ...p.launcherLayout,
          dockApps: nextApps,
          pinnedAndroidApps: buildPinnedAndroidAppsMap(
            [...nextApps, ...(p.launcherLayout.appsWidgetApps ?? [])],
            p.launcherLayout.pinnedAndroidApps,
          ),
          ...(nextOverrides !== undefined ? { dockIconOverrides: nextOverrides } : {}),
        },
      })),
    [buildPinnedAndroidAppsMap, updateProfile],
  );

  const screenOrder = useMemo<ActiveScreen[]>(() => {
    const order: ActiveScreen[] = ['home'];
    const add = (screen: ActiveScreen) => {
      if (!order.includes(screen)) order.push(screen);
    };
    for (const item of dockApps) {
      switch (item) {
        case 'media':
        case 'radio':
          add('media');
          break;
        case 'phone':
          add('phone');
          break;
        case 'apps':
        case 'obd':
          add('apps');
          break;
        case 'settings':
        case 'kit':
          add('settings');
          break;
        case 'checklist':
          add('checklist');
          break;
        case 'weather':
          add('weather');
          break;
        case 'navi':
          add('map');
          break;
        default:
          break;
      }
    }
    const fallback: ActiveScreen[] = [
      'map',
      'media',
      'phone',
      'apps',
      'settings',
      'checklist',
      'weather',
    ];
    for (const s of fallback) add(s);
    return order;
  }, [dockApps]);

  return {
    handleTogglePinDockApp,
    handleUpdatePinnedContacts,
    handleUpdateAppsWidgetApps,
    handleUpdateVehicleWidgetMetrics,
    handleUpdateCustomPids,
    handleChangeDock,
    screenOrder,
  };
}
