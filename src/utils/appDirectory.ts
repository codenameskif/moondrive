import type { InstalledAndroidApp, NativeOperationResult } from '../types/nativeBridge';
import { getNativeBridge, parseBridgeOperationResult } from './nativeBridge';

export type AppDirectoryFilter = 'all' | 'pinned' | 'recent';
export const MAX_RECENT_APPS = 8;

/** Keep invalid, duplicate or incomplete OEM records out of the launcher UI. */
export function normalizeInstalledApps(raw: unknown): InstalledAndroidApp[] {
  if (!Array.isArray(raw)) return [];
  const apps = new Map<string, InstalledAndroidApp>();
  for (const item of raw) {
    if (!item || typeof item !== 'object' || typeof item.packageName !== 'string') continue;
    const pkg = item.packageName.trim();
    if (!pkg || apps.has(pkg)) continue;
    apps.set(pkg, {
      packageName: pkg,
      label: typeof item.label === 'string' && item.label.trim() ? item.label.trim() : pkg,
      category: ['navi', 'media', 'comm', 'system', 'other'].includes(item.category) ? item.category : 'other',
      iconDataUrl: typeof item.iconDataUrl === 'string' && /^data:image\/(png|jpeg|webp);base64,/i.test(item.iconDataUrl)
        ? item.iconDataUrl : undefined,
    });
  }
  return [...apps.values()];
}

export function matchesAppQuery(query: string, ...fields: string[]): boolean {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const searchable = fields.join(' ').toLowerCase();
  return tokens.every((token) => searchable.includes(token));
}

export function addRecentApp(previous: string[], pkg: string): string[] {
  return [pkg, ...previous.filter((item) => item !== pkg)].slice(0, MAX_RECENT_APPS);
}

export function selectDirectoryApps(
  apps: InstalledAndroidApp[], query: string, filter: AppDirectoryFilter,
  pinnedPackages: Set<string>, recentPackages: string[],
): InstalledAndroidApp[] {
  const recentOrder = new Map(recentPackages.map((pkg, idx) => [pkg, idx]));
  return normalizeInstalledApps(apps)
    .filter((app) => matchesAppQuery(query, app.label, app.packageName))
    .filter((app) => filter === 'all' || (filter === 'pinned' ? pinnedPackages.has(app.packageName) : recentOrder.has(app.packageName)))
    .sort((a, b) => filter === 'recent'
      ? recentOrder.get(a.packageName)! - recentOrder.get(b.packageName)!
      : a.label.localeCompare(b.label, undefined, { sensitivity: 'base', numeric: true }) || a.packageName.localeCompare(b.packageName));
}

/** Never report success just because the native method exists. */
export function launchAndroidApp(packageName: string): NativeOperationResult {
  const bridge = getNativeBridge();
  if (!bridge?.launchApp) return { status: 'unavailable', code: 'BRIDGE_UNAVAILABLE' };
  try {
    const raw = bridge.launchApp(packageName);
    // Older void-returning bridges do not confirm launch; preserve compatibility
    // without recording an unconfirmed request as a successful launch.
    if (raw === undefined) return { status: 'success', pending: true, code: 'UNCONFIRMED' };
    return parseBridgeOperationResult(raw);
  } catch {
    return { status: 'error', code: 'LAUNCH_ERROR' };
  }
}
