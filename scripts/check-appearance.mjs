import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const root = new URL('../', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('appearance-manifest.json', import.meta.url), 'utf8'));
const changed = [];
for (const [file, expected] of Object.entries(manifest)) {
  try {
    const hash = createHash('sha256').update(readFileSync(new URL(file, root))).digest('hex');
    if (hash !== expected) changed.push(file);
  } catch { changed.push(file); }
}
if (changed.length) {
  console.error('Protected appearance differs from the approved baseline:\n' + changed.join('\n'));
  process.exitCode = 1;
} else console.log(`Appearance OK (${Object.keys(manifest).length} files)`);
