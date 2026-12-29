import { useCallback, useEffect, useRef, useState } from 'react';
import type { HeadUnitShortcutId, HeadUnitShortcutsSettings } from '../types/launcher';
import type { InstalledAndroidApp } from '../types/nativeBridge';
import { HEAD_UNIT_SHORTCUT_META, resolveHeadUnitShortcut } from '../utils/headUnitShortcuts';
import { addRecentApp, launchAndroidApp } from '../utils/appDirectory';
import { t } from '../utils/i18n';

interface UseShortcutLauncherParams {
  androidApps: InstalledAndroidApp[];
  headUnitShortcuts?: HeadUnitShortcutsSettings;
}

export function useShortcutLauncher({ androidApps, headUnitShortcuts }: UseShortcutLauncherParams) {
  const [shortcutToast, setShortcutToast] = useState<{ title: string; sub: string } | null>(null);
  const [recentApps, setRecentApps] = useState<string[]>([]);
  const lastLaunch=useRef({pkg:'',at:-Infinity});
  const shortcutToastTimerRef = useRef<number | null>(null);
  const clearShortcutToast = useCallback(() => {
    if (shortcutToastTimerRef.current !== null) {
      window.clearTimeout(shortcutToastTimerRef.current);
      shortcutToastTimerRef.current = null;
    }
    setShortcutToast(null);
  }, []);
  useEffect(() => () => {
    if (shortcutToastTimerRef.current !== null) window.clearTimeout(shortcutToastTimerRef.current);
  }, []);
  const showToast = useCallback((title: string, sub: string) => {
    if (shortcutToastTimerRef.current !== null) window.clearTimeout(shortcutToastTimerRef.current);
    setShortcutToast({ title, sub });
    shortcutToastTimerRef.current = window.setTimeout(() => {
      shortcutToastTimerRef.current = null;
      setShortcutToast(null);
    }, 4500);
  }, []);

  const handleLaunchAndroidApp = useCallback((pkg: string, label?: string) => {
    const now=Date.now();if(lastLaunch.current.pkg===pkg&&now-lastLaunch.current.at>=0&&now-lastLaunch.current.at<650)return;
    lastLaunch.current={pkg,at:now};
    const result = launchAndroidApp(pkg);
    if (result.status === 'success') {
      clearShortcutToast();
      if (!result.pending) setRecentApps((previous) => addRecentApp(previous, pkg));
      return;
    }
    const title = label ?? androidApps.find((app) => app.packageName === pkg)?.label ?? pkg;
    showToast(title, result.code === 'BRIDGE_UNAVAILABLE'
      ? t('Запуск доступен в Android APK ({})', pkg)
      : result.code === 'PACKAGE_NOT_FOUND'
        ? t('Приложение не установлено')
        : t('Не удалось запустить приложение'));
  }, [androidApps, clearShortcutToast, showToast]);

  const handleLaunchShortcut = useCallback((id: HeadUnitShortcutId) => {
    const resolved = resolveHeadUnitShortcut(id, androidApps, headUnitShortcuts);
    if (resolved.resolvedPkg) {
      handleLaunchAndroidApp(resolved.resolvedPkg, resolved.matchedApp?.label ?? t(HEAD_UNIT_SHORTCUT_META[id].titleKey));
    } else {
      showToast(t(HEAD_UNIT_SHORTCUT_META[id].titleKey), t('Приложение не найдено — укажите пакет в Настройках → Связь и авто'));
    }
  }, [androidApps, headUnitShortcuts, handleLaunchAndroidApp, showToast]);

  const clearRecentApps = useCallback(() => setRecentApps([]), []);
  return { shortcutToast, handleLaunchShortcut, handleLaunchAndroidApp, clearShortcutToast, recentApps, clearRecentApps };
}
