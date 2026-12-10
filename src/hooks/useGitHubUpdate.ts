import { useCallback, useEffect, useRef, useState } from 'react';
import { t } from '../utils/i18n';
import {
  UPDATE_CHECK_TTL_MS,
  compareVersions,
  fetchLatestGitHubRelease,
  readCachedUpdateState,
  resolveCurrentAppVersion,
  writeCachedUpdateState,
  type GitHubReleaseInfo,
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
  checkForUpdates: (force?: boolean) => Promise<void>;
}

let sharedInFlightPromise: Promise<GitHubReleaseInfo> | null = null;

export function useGitHubUpdate(autoCheckOnMount = true): UseGitHubUpdateResult {
  const currentVersion = resolveCurrentAppVersion();
  const initialCache = useRef(readCachedUpdateState()).current;

  const [latestRelease, setLatestRelease] = useState<GitHubReleaseInfo | null>(
    initialCache?.release ?? null,
  );
  const [checkedAt, setCheckedAt] = useState<number | null>(initialCache?.checkedAt ?? null);
  const [isChecking, setIsChecking] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const checkForUpdates = useCallback(async (force = false) => {
    const cached = readCachedUpdateState();
    const cacheFresh =
      !force &&
      cached !== null &&
      cached.release !== null &&
      Date.now() - cached.checkedAt < UPDATE_CHECK_TTL_MS;

    if (cacheFresh && cached) {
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
        sharedInFlightPromise = fetchLatestGitHubRelease();
      }
      const release = await sharedInFlightPromise;
      const now = Date.now();
      writeCachedUpdateState({ checkedAt: now, release });
      if (mountedRef.current) {
        setLatestRelease(release);
        setCheckedAt(now);
        setError(null);
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : t('Ошибка проверки обновлений с GitHub');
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
    const cacheFresh =
      cached !== null &&
      cached.release !== null &&
      Date.now() - cached.checkedAt < UPDATE_CHECK_TTL_MS;
    if (!cacheFresh) {
      void checkForUpdates(false);
    }
  }, [autoCheckOnMount, checkForUpdates]);

  const hasUpdate =
    latestRelease !== null && compareVersions(latestRelease.version, currentVersion) > 0;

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
    checkForUpdates,
  };
}
