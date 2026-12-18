import React from 'react';
import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Moon,
  Sun,
} from 'lucide-react';

export function renderWeatherGlyph(
  code: number | undefined,
  isDay = true,
  className = 'w-5 h-5',
): React.ReactElement {
  if (code === undefined) {
    return <Cloud className={className} />;
  }
  if (code === 0) {
    return isDay ? <Sun className={className} /> : <Moon className={className} />;
  }
  if (code === 1 || code === 2) {
    return <CloudSun className={className} />;
  }
  if (code === 45 || code === 48) {
    return <CloudFog className={className} />;
  }
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) {
    return <CloudRain className={className} />;
  }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    return <CloudSnow className={className} />;
  }
  if (code >= 95 && code <= 99) {
    return <CloudLightning className={className} />;
  }
  return <Cloud className={className} />;
}
