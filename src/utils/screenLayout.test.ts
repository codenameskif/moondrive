import { describe, expect, it } from 'vitest';
import {
  detectFormFactor,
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

  it('uses actual viewport dimensions even in narrow or very short cases',()=>{
    expect(detectFormFactor(320,480)).toBe('portrait');
    expect(detectFormFactor(800,360)).toBe('ultrawide');
    expect(detectFormFactor(800,480)).toBe('standard');
    expect(detectFormFactor(0,0)).toBe('standard');
  });

  it('does not expose any frame dimensions or manual aspect ratio override',async()=>{
    const layout=await import('./screenLayout');
    expect(Object.keys(layout)).not.toContain('computePresetFrameStyle');
    expect(Object.keys(layout)).not.toContain('resolveFormFactor');
  });
});
