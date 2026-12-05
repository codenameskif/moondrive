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
cpSync(distDir, androidWwwDir, { recursive: true });

console.log(`Synced ${distDir} -> ${androidWwwDir}`);
