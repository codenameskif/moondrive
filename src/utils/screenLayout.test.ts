import { describe, expect, it } from 'vitest';
import {
  computePresetFrameStyle,
  detectFormFactor,
  resolveFormFactor,
} from './screenLayout';

describe('screenLayout', () => {
  it('detects standard, ultrawide, and portrait form factors from aspect ratio', () => {
    expect(detectFormFactor(1024, 600)).toBe('standard');
    expect(detectFormFactor(1280, 720)).toBe('standard');
    expect(detectFormFactor(2000, 1200)).toBe('standard');

    expect(detectFormFactor(1280, 480)).toBe('ultrawide');
    expect(detectFormFactor(1920, 720)).toBe('ultrawide');
    expect(detectFormFactor(1920, 600)).toBe('ultrawide');

    expect(detectFormFactor(768, 1024)).toBe('portrait');
    expect(detectFormFactor(800, 1280)).toBe('portrait');
    expect(detectFormFactor(1080, 1920)).toBe('portrait');
  });

  it('uses preset form factor when explicitly selected and viewport when auto', () => {
    expect(resolveFormFactor('1280x480', 1280, 720)).toBe('ultrawide');
    expect(resolveFormFactor('1920x720', 1024, 600)).toBe('ultrawide');
    expect(resolveFormFactor('768x1024', 1440, 900)).toBe('portrait');
    expect(resolveFormFactor('1080x1920', 1280, 720)).toBe('portrait');
    expect(resolveFormFactor('auto', 1920, 720)).toBe('ultrawide');
    expect(resolveFormFactor('auto', 800, 1280)).toBe('portrait');
    expect(resolveFormFactor('auto', 1280, 720)).toBe('standard');
  });

  it('scales portrait and ultrawide preset frames proportionally inside smaller viewports', () => {
    const auto = computePresetFrameStyle('auto', 1280, 720);
    expect(auto.style).toBeUndefined();
    expect(auto.isConstrained).toBe(false);

    const portraitInLandscape = computePresetFrameStyle('768x1024', 1280, 720);
    expect(portraitInLandscape.style).toEqual({
      width: '540px',
      height: '720px',
      maxWidth: '768px',
      maxHeight: '1024px',
    });
    expect(portraitInLandscape.isConstrained).toBe(true);

    const ultrawideScaled = computePresetFrameStyle('1920x720', 1280, 720);
    expect(ultrawideScaled.style).toEqual({
      width: '1280px',
      height: '480px',
      maxWidth: '1920px',
      maxHeight: '720px',
    });
    expect(ultrawideScaled.isConstrained).toBe(true);

    const nativeFit = computePresetFrameStyle('1280x480', 1280, 480);
    expect(nativeFit.style).toEqual({
      width: '1280px',
      height: '480px',
      maxWidth: '1280px',
      maxHeight: '480px',
    });
    expect(nativeFit.isConstrained).toBe(false);
  });
});
