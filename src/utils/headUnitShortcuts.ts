import type {
  HeadUnitShortcutId,
  HeadUnitShortcutsSettings,
} from '../types/launcher';
import type { InstalledAndroidApp } from '../types/nativeBridge';
import { launchAndroidApp } from './appDirectory';
import { t } from './i18n';

export const HEAD_UNIT_SHORTCUT_IDS: HeadUnitShortcutId[] = [
  'carplay',
  'android_auto',
  'dvr',
  'cam360',
];

export const DEFAULT_HEAD_UNIT_SHORTCUTS: HeadUnitShortcutsSettings = {
  carplay: { packageName: '' },
  android_auto: { packageName: '' },
  dvr: { packageName: '' },
  cam360: { packageName: '' },
};

export function getHeadUnitShortcutText(id: HeadUnitShortcutId): {
  title: string;
  hint: string;
} {
  switch (id) {
    case 'carplay':
      return {
        title: 'CarPlay',
        hint: t('ZLink, CarLink, TLink, AutoKit или штатный модуль'),
      };
    case 'android_auto':
      return {
        title: 'Android Auto',
        hint: t('Android Auto, Headunit Reloaded, ZLink, CarLink'),
      };
    case 'dvr':
      return {
        title: t('Видеорегистратор'),
        hint: t('Штатный видеорегистратор (USB / ADAS DVR)'),
      };
    case 'cam360':
      return {
        title: t('Камеры 360°'),
        hint: t('Штатный круговой обзор AVM 360° / парковочная камера'),
      };
  }
}

export const HEAD_UNIT_SHORTCUT_META: Record<
  HeadUnitShortcutId,
  {
    titleKey: string;
    shortTitleKey: string;
    hintKey: string;
    knownPackages: string[];
    labelKeywords: string[];
  }
> = {
  carplay: {
    titleKey: 'CarPlay',
    shortTitleKey: 'CarPlay',
    hintKey: 'ZLink, CarLink, TLink, AutoKit или штатный модуль',
    knownPackages: [
      'com.zjinnova.zlink',
      'com.carlink.tlink',
      'com.syu.carlink',
      'cn.manstep.phonemirrorBox',
      'com.autokit.carplay',
      'com.tima.carlink',
      'com.nwd.carplay',
      'com.ts.carplay',
      'com.xyauto.carplay',
      'com.dudu.carplay',
    ],
    labelKeywords: ['carplay', 'zlink', 'carlink', 'tlink', 'autokit', 'phonemirror', 'cp/aa'],
  },
  android_auto: {
    titleKey: 'Android Auto',
    shortTitleKey: 'Android Auto',
    hintKey: 'Android Auto, Headunit Reloaded, ZLink, CarLink',
    knownPackages: [
      'com.google.android.projection.gearhead',
      'gb.xxy.hr',
      'com.zjinnova.zlink',
      'com.carlink.tlink',
      'com.syu.carlink',
      'cn.manstep.phonemirrorBox',
      'com.nwd.androidauto',
      'com.dudu.carlink',
    ],
    labelKeywords: ['android auto', 'headunit reloaded', 'zlink', 'carlink', 'tlink', 'gearhead'],
  },
  dvr: {
    titleKey: 'Видеорегистратор',
    shortTitleKey: 'DVR',
    hintKey: 'Штатный видеорегистратор (USB / ADAS DVR)',
    knownPackages: [
      'com.car.dvr',
      'com.ankai.dvr',
      'com.fyt.dvr',
      'com.syu.dvr',
      'com.tw.dvr',
      'com.ts.dvr',
      'com.dudu.dvr',
      'com.buildwin.dvr',
      'com.suding.dvr',
      'com.adas.dvr',
      'com.hd.dvr',
      'com.usb.dvr',
    ],
    labelKeywords: ['dvr', 'видеорегистратор', 'dashcam', 'dash cam', 'adas'],
  },
  cam360: {
    titleKey: 'Камеры 360°',
    shortTitleKey: '360°',
    hintKey: 'Штатный круговой обзор AVM 360° / парковочная камера',
    knownPackages: [
      'com.fyt.avm',
      'com.syu.avm',
      'com.syu.car360',
      'com.tw.avm',
      'com.ts.avm',
      'com.car.avm360',
      'com.zjinnova.avm',
      'com.dudu.avm',
      'com.dudu.panorama',
      'com.xyauto.avm',
      'com.nwd.avm',
      'com.fyt.frontcamera',
    ],
    labelKeywords: ['avm', '360°', '360 camera', 'camera 360', 'cam360', 'car360', '360 panorama', 'panorama 360', 'круговой обзор', 'камера 360', 'камеры 360', 'birdview', 'surround view'],
  },
};

export interface ResolvedHeadUnitShortcut {
  id: HeadUnitShortcutId;
  configuredPkg: string;
  resolvedPkg: string | null;
  matchedApp: InstalledAndroidApp | null;
  source: 'manual' | 'auto' | 'none';
}

export function isHeadUnitShortcutId(id: string): id is HeadUnitShortcutId {
  return (HEAD_UNIT_SHORTCUT_IDS as string[]).includes(id);
}

export function matchInstalledAppForShortcut(
  id: HeadUnitShortcutId,
  androidApps: InstalledAndroidApp[],
): InstalledAndroidApp | null {
  if (androidApps.length === 0) return null;
  const meta = HEAD_UNIT_SHORTCUT_META[id];

  for (const pkg of meta.knownPackages) {
    const exact = androidApps.find((app) => app.packageName === pkg);
    if (exact) return exact;
  }

  for (const app of androidApps) {
    const lowerLabel = app.label.toLowerCase();
    const lowerPkg = app.packageName.toLowerCase();
    if (meta.labelKeywords.some((kw) => lowerLabel.includes(kw) || lowerPkg.includes(kw))) {
      return app;
    }
  }

  return null;
}

export function resolveHeadUnitShortcut(
  id: HeadUnitShortcutId,
  androidApps: InstalledAndroidApp[] = [],
  settings?: HeadUnitShortcutsSettings,
): ResolvedHeadUnitShortcut {
  const configuredPkg = settings?.[id]?.packageName?.trim() || '';
  if (configuredPkg) {
    const matched = androidApps.find((app) => app.packageName === configuredPkg) ?? null;
    return {
      id,
      configuredPkg,
      resolvedPkg: configuredPkg,
      matchedApp: matched,
      source: 'manual',
    };
  }

  const autoMatched = matchInstalledAppForShortcut(id, androidApps);
  if (autoMatched) {
    return {
      id,
      configuredPkg: '',
      resolvedPkg: autoMatched.packageName,
      matchedApp: autoMatched,
      source: 'auto',
    };
  }

  return {
    id,
    configuredPkg: '',
    resolvedPkg: null,
    matchedApp: null,
    source: 'none',
  };
}

export interface LaunchHeadUnitShortcutResult {
  launched: boolean;
  packageName: string | null;
  matchedLabel: string | null;
}

export function launchHeadUnitShortcut(
  id: HeadUnitShortcutId,
  androidApps: InstalledAndroidApp[] = [],
  settings?: HeadUnitShortcutsSettings,
): LaunchHeadUnitShortcutResult {
  const resolved = resolveHeadUnitShortcut(id, androidApps, settings);
  if (resolved.resolvedPkg) {
    const result = launchAndroidApp(resolved.resolvedPkg);
    if (result.status !== 'success') {
      return { launched: false, packageName: resolved.resolvedPkg, matchedLabel: resolved.matchedApp?.label ?? null };
    }
    return {
      launched: true,
      packageName: resolved.resolvedPkg,
      matchedLabel: resolved.matchedApp?.label ?? settings?.[id]?.label ?? resolved.resolvedPkg,
    };
  }
  return {
    launched: false,
    packageName: resolved.resolvedPkg,
    matchedLabel: resolved.matchedApp?.label ?? settings?.[id]?.label ?? null,
  };
}
