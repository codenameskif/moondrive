import { useEffect, useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import type { ResolutionPreset } from '../types/launcher';
import {
  computePresetFrameStyle,
  resolveFormFactor,
  type ScreenFormFactor,
} from '../utils/screenLayout';

export interface ScreenFormFactorResult {
  formFactor: ScreenFormFactor;
  frameStyle: CSSProperties | undefined;
  isConstrained: boolean;
  viewportWidth: number;
  viewportHeight: number;
}

function readViewport(): { width: number; height: number } {
  if (typeof window === 'undefined') {
    return { width: 1280, height: 720 };
  }
  return {
    width: window.innerWidth || 1280,
    height: window.innerHeight || 720,
  };
}

export function useScreenFormFactor(preset: ResolutionPreset): ScreenFormFactorResult {
  const [viewport, setViewport] = useState(readViewport);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let raf=0;
    const handleResize = () => {
      if(raf)cancelAnimationFrame(raf);
      raf=requestAnimationFrame(()=>{raf=0;
      setViewport((prev) => {
        const next = readViewport();
        if (prev.width === next.width && prev.height === next.height) {
          return prev;
        }
        return next;
      });
      });
    };
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);
    return () => {
      if(raf)cancelAnimationFrame(raf);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
    };
  }, []);

  return useMemo(() => {
    const formFactor = resolveFormFactor(preset, viewport.width, viewport.height);
    const { style, isConstrained } = computePresetFrameStyle(
      preset,
      viewport.width,
      viewport.height,
    );
    return {
      formFactor,
      frameStyle: style,
      isConstrained,
      viewportWidth: viewport.width,
      viewportHeight: viewport.height,
    };
  }, [preset, viewport.width, viewport.height]);
}
