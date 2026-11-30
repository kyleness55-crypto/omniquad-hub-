// Rebuilds catalog/manifest.json from the catalog/*.json files (hash + count per file).
// Run after editing a catalog file: node scripts/catalog-manifest.mjs
// The version goes up by one whenever any file changed, so installed apps download it.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
const dir = new URL('../catalog/', import.meta.url);
const old = existsSync(new URL('manifest.json', dir)) ? JSON.parse(readFileSync(new URL('manifest.json', dir), 'utf8')) : { version: 0, files: {} };
const files = {};
for (const file of readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'manifest.json').sort()) {
  const text = readFileSync(new URL(file, dir), 'utf8');
  const j = JSON.parse(text);
  files[j.category] = { file, sha256: createHash('sha256').update(text).digest('hex'), count: j.parts.length };
}
const changed = JSON.stringify(files) !== JSON.stringify(old.files);
const manifest = { version: changed ? old.version + 1 : old.version, updated: changed ? new Date().toISOString().slice(0, 10) : old.updated, files };
writeFileSync(new URL('manifest.json', dir), `${JSON.stringify(manifest, null, 1)}\n`);
console.log(changed ? `catalog version ${manifest.version}` : 'no changes');
