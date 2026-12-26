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

/**
 * Filled, color-coded SVG weather glyph reacting to WMO weather code and day/night state.
 */
export function renderWeatherFilledGlyph(
  code: number | undefined,
  isDay = true,
  className = 'w-5 h-5',
): React.ReactElement {
  const cloudPath =
    'M6.5 16.5h11a3.75 3.75 0 0 0 .54-7.46 5.25 5.25 0 0 0-10.17-.92A4.25 4.25 0 0 0 6.5 16.5Z';

  // Clear sky
  if (code === 0) {
    if (isDay) {
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="5" fill="#FBBF24" />
          <path
            d="M12 2.5v2.2M12 19.3v2.2M4.93 4.93l1.56 1.56M17.51 17.51l1.56 1.56M2.5 12h2.2M19.3 12h2.2M4.93 19.07l1.56-1.56M17.51 6.49l1.56-1.56"
            stroke="#FBBF24"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
        </svg>
      );
    }
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path
          d="M20.2 14.3A8.5 8.5 0 0 1 9.7 3.8a8.5 8.5 0 1 0 10.5 10.5Z"
          fill="#818CF8"
        />
      </svg>
    );
  }

  // Partly cloudy
  if (code === 1 || code === 2) {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        {isDay ? (
          <>
            <circle cx="15.5" cy="8.5" r="3.6" fill="#FBBF24" />
            <path
              d="M15.5 2.4v1.3M21.6 8.5h-1.3M19.8 4.2l-.9.9"
              stroke="#FBBF24"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </>
        ) : (
          <path
            d="M20.4 9.7a4.6 4.6 0 0 1-5.8-5.8 4.6 4.6 0 1 0 5.8 5.8Z"
            fill="#818CF8"
          />
        )}
        <path
          d="M6.2 18.2h10.1a3.4 3.4 0 0 0 .48-6.77 4.8 4.8 0 0 0-9.28-.84 3.85 3.85 0 0 0-1.3 7.61Z"
          fill="#94A3B8"
        />
      </svg>
    );
  }

  // Fog / mist
  if (code === 45 || code === 48) {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path
          d="M6.5 14.5h11a3.5 3.5 0 0 0 .5-6.96 4.9 4.9 0 0 0-9.5-.86A3.95 3.95 0 0 0 6.5 14.5Z"
          fill="#94A3B8"
        />
        <path
          d="M5 17.5h14M7 20.5h10"
          stroke="#94A3B8"
          strokeWidth="2"
          strokeLinecap="round"
          strokeOpacity="0.85"
        />
      </svg>
    );
  }

  // Rain / drizzle / showers
  if (code !== undefined && ((code >= 51 && code <= 67) || (code >= 80 && code <= 82))) {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path
          d="M6.5 14.5h11a3.5 3.5 0 0 0 .5-6.96 4.9 4.9 0 0 0-9.5-.86A3.95 3.95 0 0 0 6.5 14.5Z"
          fill="#64748B"
        />
        <path
          d="M8.5 17.2l-.9 3.1M12.5 17.2l-.9 3.1M16.5 17.2l-.9 3.1"
          stroke="#38BDF8"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  // Snow
  if (code !== undefined && ((code >= 71 && code <= 77) || code === 85 || code === 86)) {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path
          d="M6.5 14.5h11a3.5 3.5 0 0 0 .5-6.96 4.9 4.9 0 0 0-9.5-.86A3.95 3.95 0 0 0 6.5 14.5Z"
          fill="#94A3B8"
        />
        <circle cx="8.5" cy="18.2" r="1.4" fill="#60A5FA" />
        <circle cx="12.5" cy="19.6" r="1.4" fill="#60A5FA" />
        <circle cx="16.5" cy="18.2" r="1.4" fill="#60A5FA" />
      </svg>
    );
  }

  // Thunderstorm
  if (code !== undefined && code >= 95 && code <= 99) {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path
          d="M6.5 14.2h11a3.5 3.5 0 0 0 .5-6.96 4.9 4.9 0 0 0-9.5-.86A3.95 3.95 0 0 0 6.5 14.2Z"
          fill="#64748B"
        />
        <path
          d="M12.8 13.5 9.8 18h2.6l-.8 3.5 3.4-4.7h-2.6l.4-3.3Z"
          fill="#FBBF24"
        />
      </svg>
    );
  }

  // Cloudy / overcast / fallback
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d={cloudPath} fill="#94A3B8" />
    </svg>
  );
}
