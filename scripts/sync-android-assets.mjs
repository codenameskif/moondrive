import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const root = process.cwd();
const distDir = resolve(root, 'dist');
const androidWwwDir = resolve(root, 'android', 'app', 'src', 'main', 'assets', 'www');

if (!existsSync(distDir)) {
  console.error('dist/ directory not found. Run `npm run build` first.');
  process.exit(1);
}

rmSync(androidWwwDir, { recursive: true, force: true });
mkdirSync(androidWwwDir, { recursive: true });
// dist/src/assets дублирует картинки, которые Vite уже положил в dist/assets: в APK копия не нужна
const duplicatedAssets = resolve(distDir, 'src');
cpSync(distDir, androidWwwDir, { recursive: true, filter: (source) => source !== duplicatedAssets });

console.log(`Synced ${distDir} -> ${androidWwwDir}`);
