import type { LauncherSettings } from '../types/launcher';
import { makeUpdateCheckpoint } from '../utils/updateCheckpoint';
import { useCallback, useEffect, useRef, useState } from 'react';
import { t } from '../utils/i18n';
import type { NativeAppUpdateState } from '../types/nativeBridge';
import {
  awaitNativeOperation,
  getNativeBridge,
  parseBridgePayload,
  parseHardwareActionResult,
  subscribeNativeEvent,
} from '../utils/nativeBridge';
import {
  GitHubRateLimitError,
  UPDATE_CHECK_TTL_MS,
  UPDATE_ERROR_COOLDOWN_MS,
  clearSkippedUpdateVersion,
  compareVersions,
  evaluateReleaseTrust,
  fetchLatestUpdateWithFallback,
  readCachedUpdateState,
  readSkippedUpdateVersion,
  resolveCurrentAppVersion,
  writeCachedUpdateState,
  writeSkippedUpdateVersion,
  type GitHubReleaseInfo,
  type GitHubUpdateCacheEntry,
} from '../utils/githubUpdater';

export type GitHubUpdateStatus =
  | 'idle'
  | 'checking'
  | 'up-to-date'
  | 'update-available'
  | 'error';

export interface UseGitHubUpdateResult {
  currentVersion: string;
  status: GitHubUpdateStatus;
  latestRelease: GitHubReleaseInfo | null;
  checkedAt: number | null;
  error: string | null;
  hasUpdate: boolean;
  isChecking: boolean;
  skippedVersion: string | null;
  isVersionSkipped: boolean;
  nativeUpdateState: NativeAppUpdateState | null;
  nativeUpdateActionMsg: string | null;
  canNativeSelfUpdate: boolean;
  checkForUpdates: (force?: boolean) => Promise<void>;
  skipVersion: (version?: string) => void;
  clearSkippedVersion: () => void;
  startNativeUpdate: () => Promise<void>;
  installReadyApk: () => void;
  cancelNativeDownload: () => void;
  openInstallPermission: () => void;
}

let sharedInFlightPromise: Promise<GitHubReleaseInfo> | null = null;

function shouldSkipAutoCheck(cached: GitHubUpdateCacheEntry | null, now = Date.now()): boolean {
  if (!cached) return false;
  if (cached.release !== null && now - cached.checkedAt < UPDATE_CHECK_TTL_MS) {
    return true;
  }
  if (
    typeof cached.errorCooldownUntil === 'number' &&
    Number.isFinite(cached.errorCooldownUntil) &&
    now < cached.errorCooldownUntil
  ) {
    return true;
  }
  return false;
}

export function useGitHubUpdate(autoCheckOnMount = true, profile?: LauncherSettings): UseGitHubUpdateResult {
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const currentVersion = resolveCurrentAppVersion();
  const initialCache = useRef(readCachedUpdateState()).current;

  const [latestRelease, setLatestRelease] = useState<GitHubReleaseInfo | null>(
    initialCache?.release ?? null,
  );
  const [checkedAt, setCheckedAt] = useState<number | null>(initialCache?.checkedAt ?? null);
  const [isChecking, setIsChecking] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [skippedVersion, setSkippedVersion] = useState<string | null>(() =>
    readSkippedUpdateVersion(),
  );
  const [nativeUpdateState, setNativeUpdateState] = useState<NativeAppUpdateState | null>(() => {
    const bridge = getNativeBridge();
    if (typeof bridge?.getAppUpdateState !== 'function') return null;
    try {
      return parseBridgePayload<NativeAppUpdateState>(bridge.getAppUpdateState());
    } catch {
      return null;
    }
  });
  const [nativeUpdateActionMsg, setNativeUpdateActionMsg] = useState<string | null>(null);
  const mountedRef = useRef(true);

  const canNativeSelfUpdate =
    typeof getNativeBridge()?.downloadAndInstallUpdateAsync === 'function';

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const bridge = getNativeBridge();
    if (typeof bridge?.getAppUpdateState === 'function') {
      try {
        const initial = parseBridgePayload<NativeAppUpdateState>(bridge.getAppUpdateState());
        if (initial && mountedRef.current) {
          setNativeUpdateState(initial);
        }
      } catch {
        // Ignore bridge init errors
      }
    }

    return subscribeNativeEvent('update', (ev: Event) => {
      const detail = parseBridgePayload<NativeAppUpdateState>(
        (ev as CustomEvent<NativeAppUpdateState | string>).detail,
      );
      if (detail && mountedRef.current) {
        setNativeUpdateState(detail);
      }
    });
  }, []);

  const checkForUpdates = useCallback(async (force = false) => {
    const cached = readCachedUpdateState();
    const skipAuto = !force && shouldSkipAutoCheck(cached);

    if (skipAuto && cached) {
      if (mountedRef.current) {
        setLatestRelease(cached.release);
        setCheckedAt(cached.checkedAt);
        setError(null);
      }
      return;
    }

    if (mountedRef.current) {
      setIsChecking(true);
      setError(null);
    }

    try {
      if (!sharedInFlightPromise || force) {
        sharedInFlightPromise = fetchLatestUpdateWithFallback();
      }
      const release = await sharedInFlightPromise;
      const now = Date.now();
      writeCachedUpdateState({ checkedAt: now, release, errorCooldownUntil: null });
      if (mountedRef.current) {
        setLatestRelease(release);
        setCheckedAt(now);
        setError(null);
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : t('Ошибка проверки обновлений с GitHub');
      const now = Date.now();
      const cooldownUntil =
        err instanceof GitHubRateLimitError && err.resetAtMs !== null
          ? Math.max(now + 60_000, err.resetAtMs + 5_000)
          : now + UPDATE_ERROR_COOLDOWN_MS;
      writeCachedUpdateState({
        checkedAt: cached?.checkedAt ?? now,
        release: cached?.release ?? null,
        errorCooldownUntil: cooldownUntil,
      });
      if (mountedRef.current) {
        setError(msg);
      }
    } finally {
      sharedInFlightPromise = null;
      if (mountedRef.current) {
        setIsChecking(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!autoCheckOnMount) return;
    const cached = readCachedUpdateState();
    if (!shouldSkipAutoCheck(cached)) {
      void checkForUpdates(false);
    }
  }, [autoCheckOnMount, checkForUpdates]);

  const skipVersion = useCallback(
    (version?: string) => {
      const target = (version ?? latestRelease?.version ?? '').trim();
      if (!target) return;
      writeSkippedUpdateVersion(target);
      if (mountedRef.current) {
        setSkippedVersion(target);
      }
    },
    [latestRelease?.version],
  );

  const handleClearSkippedVersion = useCallback(() => {
    clearSkippedUpdateVersion();
    if (mountedRef.current) {
      setSkippedVersion(null);
    }
  }, []);

  const startNativeUpdate = useCallback(async () => {
    const release = latestRelease;
    const apk = release?.apkAsset;
    if (!release || !apk) return;

    const trust = evaluateReleaseTrust(release);
    if (!trust.downloadAllowed) {
      if (mountedRef.current) {
        setNativeUpdateActionMsg(t('Загрузка этого релиза заблокирована проверкой безопасности'));
      }
      return;
    }

    const bridge = getNativeBridge();
    if (typeof bridge?.downloadAndInstallUpdateAsync !== 'function') {
      return;
    }

    if (mountedRef.current) {
      setNativeUpdateActionMsg(null);
    }

    if(!makeUpdateCheckpoint(release.version,profileRef.current)){
      setNativeUpdateActionMsg(t('Не удалось создать резервную копию перед обновлением'));
      return;
    }
    const expectedSha = trust.sha256Hex ?? '';
    const opResult = await awaitNativeOperation(
      (reqId) =>
        bridge.downloadAndInstallUpdateAsync?.(
          apk.downloadUrl,
          release.version,
          expectedSha,
          reqId,
        ),
      180_000,
    );

    if (!mountedRef.current) return;
    if (opResult.status === 'success') {
      setNativeUpdateActionMsg(opResult.message ?? t('Системный установщик открыт'));
    } else if (opResult.code === 'INSTALL_PERMISSION_REQUIRED') {
      setNativeUpdateActionMsg(
        opResult.reason ?? t('Разрешите установку обновлений для MoonDrive в настройках Android'),
      );
    } else if (opResult.code === 'CANCELLED') {
      setNativeUpdateActionMsg(t('Загрузка обновления отменена'));
    } else {
      setNativeUpdateActionMsg(
        opResult.reason ?? opResult.message ?? t('Не удалось загрузить обновление'),
      );
    }
  }, [latestRelease]);

  const installReadyApk = useCallback(() => {
    const bridge = getNativeBridge();
    if (typeof bridge?.installDownloadedUpdate !== 'function') return;
    if(!makeUpdateCheckpoint(latestRelease?.version??'pending',profileRef.current)){
      setNativeUpdateActionMsg(t('Не удалось создать резервную копию перед обновлением'));
      return;
    }
    const res = parseHardwareActionResult(bridge.installDownloadedUpdate());
    if (mountedRef.current) {
      setNativeUpdateActionMsg(
        res.message ?? res.reason ?? (res.status === 'success' ? t('Установщик открыт') : null),
      );
    }
  }, [latestRelease]);

  const cancelNativeDownload = useCallback(() => {
    const bridge = getNativeBridge();
    if (typeof bridge?.cancelUpdateDownload !== 'function') return;
    const res = parseHardwareActionResult(bridge.cancelUpdateDownload());
    if (mountedRef.current) {
      setNativeUpdateActionMsg(res.message ?? res.reason ?? t('Загрузка отменена'));
    }
  }, []);

  const openInstallPermission = useCallback(() => {
    const bridge = getNativeBridge();
    if (typeof bridge?.openPermissionSettings === 'function') {
      bridge.openPermissionSettings('install_packages');
    } else if (typeof bridge?.openSystemSettings === 'function') {
      bridge.openSystemSettings('install_packages');
    }
  }, []);

  const hasUpdate =
    latestRelease !== null && compareVersions(latestRelease.version, currentVersion) > 0;
  const isVersionSkipped =
    hasUpdate &&
    skippedVersion !== null &&
    latestRelease !== null &&
    compareVersions(skippedVersion, latestRelease.version) === 0;

  let status: GitHubUpdateStatus = 'idle';
  if (isChecking) {
    status = 'checking';
  } else if (error) {
    status = 'error';
  } else if (latestRelease) {
    status = hasUpdate ? 'update-available' : 'up-to-date';
  }

  return {
    currentVersion,
    status,
    latestRelease,
    checkedAt,
    error,
    hasUpdate,
    isChecking,
    skippedVersion,
    isVersionSkipped,
    nativeUpdateState,
    nativeUpdateActionMsg,
    canNativeSelfUpdate,
    checkForUpdates,
    skipVersion,
    clearSkippedVersion: handleClearSkippedVersion,
    startNativeUpdate,
    installReadyApk,
    cancelNativeDownload,
    openInstallPermission,
  };
}
