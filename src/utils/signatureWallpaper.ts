import type { BackgroundStyle } from '../types/launcher';
import kitsuneUrl from '../assets/images/kitsune_bg.webp';
import craneUrl from '../assets/images/crane_bg.webp';
import dragonDarkUrl from '../assets/images/dragon_final_dark_1798461033448.jpg';
import dragonLightUrl from '../assets/images/dragon_light_final_1798461036000.jpg';

export function signatureWallpaperUrl(style: BackgroundStyle, dark: boolean): string | undefined {
  switch (style) {
    case 'kitsune': return kitsuneUrl;
    case 'crane': return craneUrl;
    case 'dragon': return dark ? dragonDarkUrl : dragonLightUrl;
  }
  return undefined;
}

