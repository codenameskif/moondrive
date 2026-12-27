import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig, type Plugin} from 'vite';

function parseCssNumber(raw: string): number {
  const s = raw.trim().toLowerCase();
  if (s === 'none' || s === '') return 0;
  if (s.endsWith('%')) {
    return parseFloat(s.slice(0, -1)) / 100;
  }
  return parseFloat(s);
}

function linearToSrgbByte(c: number): number {
  const clamped = Math.min(1, Math.max(0, c));
  const v = clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
  return Math.round(Math.min(255, Math.max(0, v * 255)));
}

function oklabToCssColor(L: number, a: number, b: number, alpha = 1): string {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  const lr = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const lg = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const lb = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;

  const r = linearToSrgbByte(lr);
  const g = linearToSrgbByte(lg);
  const bl = linearToSrgbByte(lb);

  if (alpha < 0.999) {
    const cleanAlpha = Math.round(Math.min(1, Math.max(0, alpha)) * 1000) / 1000;
    return `rgba(${r},${g},${bl},${cleanAlpha})`;
  }
  const toHex = (n: number) => n.toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(bl)}`;
}

function convertColorFunctionsToRgb(css: string): string {
  let out = css.replace(/oklch\(([^()]+)\)/gi, (_m, inner: string) => {
    const [coordsPart, alphaPart] = inner.split('/');
    const parts = coordsPart.trim().split(/\s+/);
    if (parts.length < 3) return _m;
    const L = parseCssNumber(parts[0]);
    const C = parts[1].trim() === 'none' ? 0 : parseFloat(parts[1]);
    const Hdeg = parts[2].trim() === 'none' ? 0 : parseFloat(parts[2]);
    if (!Number.isFinite(L) || !Number.isFinite(C) || !Number.isFinite(Hdeg)) return _m;
    const alpha = alphaPart !== undefined ? parseCssNumber(alphaPart) : 1;
    const rad = (Hdeg * Math.PI) / 180;
    return oklabToCssColor(L, C * Math.cos(rad), C * Math.sin(rad), alpha);
  });

  out = out.replace(/oklab\(([^()]+)\)/gi, (_m, inner: string) => {
    const [coordsPart, alphaPart] = inner.split('/');
    const parts = coordsPart.trim().split(/\s+/);
    if (parts.length < 3) return _m;
    const L = parseCssNumber(parts[0]);
    const a = parts[1].trim() === 'none' ? 0 : parseFloat(parts[1]);
    const b = parts[2].trim() === 'none' ? 0 : parseFloat(parts[2]);
    if (!Number.isFinite(L) || !Number.isFinite(a) || !Number.isFinite(b)) return _m;
    const alpha = alphaPart !== undefined ? parseCssNumber(alphaPart) : 1;
    return oklabToCssColor(L, a, b, alpha);
  });

  out = out.replace(/([:,\s(])#([0-9a-f]{8})(?=[;\s,)}!])/gi, (_m, prefix: string, hex: string) => {
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    const a = Math.round((parseInt(hex.slice(6, 8), 16) / 255) * 1000) / 1000;
    return `${prefix}rgba(${r},${g},${b},${a})`;
  });
  out = out.replace(/([:,\s(])#([0-9a-f]{4})(?=[;\s,)}!])/gi, (_m, prefix: string, hex: string) => {
    const r = parseInt(hex[0] + hex[0], 16);
    const g = parseInt(hex[1] + hex[1], 16);
    const b = parseInt(hex[2] + hex[2], 16);
    const a = Math.round((parseInt(hex[3] + hex[3], 16) / 255) * 1000) / 1000;
    return `${prefix}rgba(${r},${g},${b},${a})`;
  });

  return out;
}

function unwrapAtLayers(css: string): string {
  let result = '';
  let i = 0;
  while (i < css.length) {
    if (css.startsWith('@layer ', i)) {
      const braceIdx = css.indexOf('{', i);
      const semiIdx = css.indexOf(';', i);
      if (semiIdx !== -1 && (braceIdx === -1 || semiIdx < braceIdx)) {
        i = semiIdx + 1;
        continue;
      }
      if (braceIdx !== -1) {
        let depth = 1;
        let j = braceIdx + 1;
        while (j < css.length && depth > 0) {
          const ch = css[j];
          if (ch === '{') depth += 1;
          else if (ch === '}') depth -= 1;
          j += 1;
        }
        if (depth === 0) {
          const inner = css.slice(braceIdx + 1, j - 1);
          result += inner;
          i = j;
          continue;
        }
      }
    }
    result += css[i];
    i += 1;
  }
  return result;
}

function downgradeModernMediaQueries(css: string): string {
  return css
    .replace(/\(\s*width\s*>=\s*([^)]+)\)/gi, '(min-width:$1)')
    .replace(/\(\s*width\s*<=\s*([^)]+)\)/gi, '(max-width:$1)')
    .replace(/\(\s*height\s*>=\s*([^)]+)\)/gi, '(min-height:$1)')
    .replace(/\(\s*height\s*<=\s*([^)]+)\)/gi, '(max-height:$1)');
}

function legacyWebViewCssCompat(css: string): string {
  return downgradeModernMediaQueries(unwrapAtLayers(convertColorFunctionsToRgb(css)));
}

function androidWebViewCssCompatPlugin(): Plugin {
  return {
    name: 'android-webview-css-compat',
    enforce: 'post',
    transform(code: string, id: string) {
      if (id.endsWith('.css') || id.includes('.css?')) {
        return {
          code: legacyWebViewCssCompat(code),
          map: null,
        };
      }
      return null;
    },
    generateBundle(_options, bundle) {
      for (const chunk of Object.values(bundle)) {
        if (chunk.type === 'asset' && chunk.fileName.endsWith('.css') && typeof chunk.source === 'string') {
          chunk.source = legacyWebViewCssCompat(chunk.source);
        }
      }
    },
  };
}

export default defineConfig(() => {
  return {
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      androidWebViewCssCompatPlugin(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    build: {
      target: ['es2018', 'chrome66'],
      chunkSizeWarningLimit: 700,
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            if (id.includes('node_modules')) {
              if (
                id.includes('/react/') ||
                id.includes('/react-dom/') ||
                id.includes('/scheduler/')
              ) {
                return 'vendor-react';
              }
              if (id.includes('/lucide-react/')) {
                return 'vendor-icons';
              }
              if (id.includes('/maplibre-gl/') || id.includes('/pmtiles/')) {
                return 'vendor-map';
              }
              return undefined;
            }
            const normalized = id.replace(/\\/g, '/');
            if (
              normalized.includes('/src/utils/obd') ||
              normalized.includes('/src/hooks/obd/')
            ) {
              return 'obd-engine';
            }
            if (normalized.includes('/src/utils/driverBriefing')) {
              return 'driver-briefing';
            }
            if (
              normalized.includes('/src/utils/errorLog') ||
              normalized.includes('/src/utils/githubUpdater')
            ) {
              return 'diagnostics';
            }
            if (normalized.includes('/src/utils/osm')) {
              return 'osm-data';
            }
            return undefined;
          },
        },
      },
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
