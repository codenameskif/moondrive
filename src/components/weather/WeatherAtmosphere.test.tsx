// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { WeatherData } from '../../hooks/useWeather';
import { classifyPrecipitation, WeatherAtmosphere } from './WeatherAtmosphere';

function makeWeather(patch: Partial<WeatherData>): WeatherData {
  return {
    temperatureC: 10,
    apparentTempC: 8,
    humidityPct: 70,
    windKmh: 12,
    weatherCode: 0,
    isDay: true,
    locationLabel: 'Алматы',
    updatedAt: 1_700_000_000_000,
    hourly3h: [],
    hourly12h: [],
    daily5d: [],
    ...patch,
  };
}

describe('WeatherAtmosphere', () => {
  it('renders nothing for clear/cloudy weather without precipitation', () => {
    const { container } = render(<WeatherAtmosphere weather={makeWeather({ weatherCode: 2, precipitationMm: 0 })} />);
    expect(container.querySelector('[data-weather-effect]')).toBeNull();
  });

  it('classifies and renders rain streaks scaled by intensity and wind', () => {
    const light = makeWeather({ weatherCode: 51, precipitationMm: 0.3, windKmh: 8 });
    const heavy = makeWeather({ weatherCode: 65, precipitationMm: 5.2, windKmh: 35 });

    const lightProfile = classifyPrecipitation(light);
    const heavyProfile = classifyPrecipitation(heavy);
    expect(lightProfile.kind).toBe('rain');
    expect(lightProfile.intensity).toBe('light');
    expect(heavyProfile.kind).toBe('rain');
    expect(heavyProfile.intensity).toBe('heavy');
    expect(heavyProfile.windTiltDeg).toBeGreaterThan(lightProfile.windTiltDeg);

    const lightRender = render(<WeatherAtmosphere weather={light} />);
    const heavyRender = render(<WeatherAtmosphere weather={heavy} />);
    const lightDrops = lightRender.container.querySelectorAll('.weather-rain-streak').length;
    const heavyDrops = heavyRender.container.querySelectorAll('.weather-rain-streak').length;
    expect(lightDrops).toBeGreaterThan(0);
    expect(heavyDrops).toBeGreaterThan(lightDrops);
  });

  it('renders snow flakes for snowy weather and respects reduceMotion', () => {
    const snow = makeWeather({ weatherCode: 75, temperatureC: -5, precipitationMm: 2.5, windKmh: 18 });
    const { container, rerender } = render(<WeatherAtmosphere weather={snow} />);

    const layer = container.querySelector('[data-weather-effect="snow"]');
    expect(layer).toBeTruthy();
    expect(layer).toHaveAttribute('data-weather-intensity', 'heavy');
    expect(container.querySelectorAll('.weather-snow-flake').length).toBeGreaterThan(10);

    rerender(<WeatherAtmosphere weather={snow} reduceMotion />);
    const firstFlake = container.querySelector('.weather-snow-flake');
    expect(firstFlake).toHaveClass('weather-particle-static');
  });

  it('renders mixed sleet particles and storm flash', () => {
    const sleet = makeWeather({ weatherCode: 66, temperatureC: 0, precipitationMm: 1.4 });
    const sleetRender = render(<WeatherAtmosphere weather={sleet} />);
    expect(sleetRender.container.querySelector('[data-weather-effect="sleet"]')).toBeTruthy();
    expect(sleetRender.container.querySelectorAll('.weather-rain-streak').length).toBeGreaterThan(0);
    expect(sleetRender.container.querySelectorAll('.weather-snow-flake').length).toBeGreaterThan(0);

    const storm = makeWeather({ weatherCode: 95, precipitationMm: 4.0, windKmh: 40 });
    const stormRender = render(<WeatherAtmosphere weather={storm} />);
    expect(stormRender.container.querySelector('[data-weather-effect="storm"]')).toBeTruthy();
    expect(stormRender.container.querySelector('.weather-storm-flash')).toBeTruthy();
  });
});
