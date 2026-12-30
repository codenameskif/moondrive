// @vitest-environment jsdom
import React from 'react';
import {render} from '@testing-library/react';
import {describe, expect, it, vi} from 'vitest';
import {ClockWeatherWidget} from './ClockWeatherWidget';
import type {GpsReading} from '../../types/launcher';
vi.mock('../../hooks/useNow',()=>({useNow:()=>new Date(2026,11,30,10,7,40)}));
const gps:GpsReading={available:false,latitude:null,longitude:null,headingDeg:null,speedKmh:null,altitudeM:null,accuracyM:null,error:null};
const props={now:new Date(2026,11,30,10,7,40),gps,showMapTile:true,weather:null,weatherLoading:false,weatherError:null,reduceMotion:true,onRefreshWeather:vi.fn(),onCycleSize:vi.fn()};
describe('ClockWeatherWidget column layout',()=>{
  it('renders the entire clock outside the scrollable forecast, with date and controls retained',()=>{
    const {container,rerender}=render(<ClockWeatherWidget {...props} size="column"/>);
    const clock=container.querySelector('[data-clock-weather-clock]')!;
    const body=container.querySelector('.clock-weather-column-body')!;
    expect(clock.querySelector('.clock-weather-hours')).toHaveTextContent('10:07');
    expect(clock.querySelector('.clock-weather-seconds')).toHaveTextContent(':40');
    expect(clock.parentElement).toBe(body.parentElement);
    expect(clock.nextElementSibling).toBe(body);
    expect(body.contains(clock)).toBe(false);
    expect(body).toHaveClass('justify-start');
    expect(container.querySelector('button[aria-label]')).toBeInTheDocument();
    rerender(<ClockWeatherWidget {...props} size="compact"/>);
    expect(container.querySelector('[data-clock-weather-clock]')).toBeNull();
    expect(container).toHaveTextContent('10:07');
  });
});
