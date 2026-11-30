/**
 * Keeps the local copy of the shared parts catalog up to date, in the background.
 * Downloads the small manifest, then only the part-type files whose hash changed. Each file is
 * checked against its hash and the parts rules before it replaces the local copy, and the new
 * manifest is written last, so a cut-off download never leaves a half-updated catalog.
 * Startup never waits for this.
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { CATALOG_RAW_BASE, CatalogManifest, changedFiles, checkCatalogFile, isManifest } from '../core/catalog';
import { Store } from './store';

export type CatalogMode = 'startup' | 'daily' | 'off';

export interface CatalogSettings {
  mode: CatalogMode;
  lastCheck?: string;
  lastResult?: string;
}

export interface CatalogStatus extends CatalogSettings {
  version: number;
  updated: string;
  from: 'bundled' | 'downloaded';
  count: number;
  checking: boolean;
}

const DAY = 24 * 3600 * 1000;

export class CatalogService {
  private checking = false;

  constructor(
    private store: Store,
    private onUpdated: () => void,
    private fetchText: (url: string) => Promise<string> = async (url) => {
      const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.text();
    },
  ) {}

  private get settingsFile() {
    return path.join(this.store.catalogCacheDir, '..', 'catalog-settings.json');
  }

  async settings(): Promise<CatalogSettings> {
    try {
      const j = JSON.parse(await readFile(this.settingsFile, 'utf8'));
      const mode: CatalogMode = ['startup', 'daily', 'off'].includes(j?.mode) ? j.mode : 'startup';
      return { mode, lastCheck: j.lastCheck, lastResult: j.lastResult };
    } catch {
      return { mode: 'startup' };
    }
  }

  private async saveSettings(s: CatalogSettings) {
    await mkdir(path.dirname(this.settingsFile), { recursive: true });
    await writeFile(this.settingsFile, JSON.stringify(s, null, 1), 'utf8');
  }

  async setMode(mode: CatalogMode) {
    const s = await this.settings();
    await this.saveSettings({ ...s, mode });
    return this.status();
  }

  async status(): Promise<CatalogStatus> {
    const [s, cat] = await Promise.all([this.settings(), this.store.catalog()]);
    return { ...s, version: cat.manifest.version, updated: cat.manifest.updated, from: cat.from, count: cat.parts.length, checking: this.checking };
  }

  /** Called once after the window opens. Respects the mode; never throws. */
  async autoCheck(now = new Date()) {
    const s = await this.settings();
    if (s.mode === 'off') return;
    if (s.mode === 'daily' && s.lastCheck && now.getTime() - Date.parse(s.lastCheck) < DAY) return;
    await this.check(now).catch(() => undefined);
  }

  /** Checks now. Returns a plain-words result. */
  async check(now = new Date()): Promise<{ ok: boolean; message: string; downloaded: number }> {
    if (this.checking) return { ok: false, message: 'Already checking.', downloaded: 0 };
    this.checking = true;
    let result: { ok: boolean; message: string; downloaded: number };
    try {
      result = await this.download();
    } catch (e) {
      result = { ok: false, message: `Couldn't reach the parts catalog (${(e as Error).message}). Your current list still works.`, downloaded: 0 };
    } finally {
      this.checking = false;
    }
    const s = await this.settings();
    await this.saveSettings({ ...s, lastCheck: now.toISOString(), lastResult: result.message }).catch(() => undefined);
    return result;
  }

  private async download(): Promise<{ ok: boolean; message: string; downloaded: number }> {
    const remote = JSON.parse(await this.fetchText(`${CATALOG_RAW_BASE}/manifest.json`));
    if (!isManifest(remote)) return { ok: false, message: 'The catalog list online looks wrong, so nothing was changed.', downloaded: 0 };
    const cur = await this.store.catalog();
    if (remote.version <= cur.manifest.version) return { ok: true, message: `Parts catalog is up to date (version ${cur.manifest.version}).`, downloaded: 0 };

    const dir = this.store.catalogCacheDir;
    await mkdir(dir, { recursive: true });
    // Start from what's in the local copy (or the bundled one) so unchanged files are not downloaded.
    const local: CatalogManifest | undefined = cur.manifest;
    const want = changedFiles(local, remote);
    const texts: Record<string, string> = {};
    for (const [cat, f] of Object.entries(remote.files)) {
      if (want.includes(f.file)) {
        const text = await this.fetchText(`${CATALOG_RAW_BASE}/${f.file}`);
        const problems = checkCatalogFile(text, f.sha256, cat);
        if (problems.length) return { ok: false, message: `Catalog update skipped: ${problems[0]}.`, downloaded: 0 };
        texts[f.file] = text;
      } else {
        // Unchanged: copy from where the current catalog lives, unless it's already in the cache.
        const src = path.join(cur.from === 'downloaded' ? dir : this.store.bundledDir, f.file);
        texts[f.file] = await readFile(src, 'utf8');
      }
    }
    for (const [file, text] of Object.entries(texts)) {
      await writeFile(path.join(dir, `${file}.tmp`), text, 'utf8');
      await rename(path.join(dir, `${file}.tmp`), path.join(dir, file));
    }
    await writeFile(path.join(dir, 'manifest.json'), JSON.stringify(remote, null, 1), 'utf8');
    this.store.dropPartsCache();
    this.onUpdated();
    return { ok: true, message: `Parts catalog updated to version ${remote.version} (${want.length} part type${want.length === 1 ? '' : 's'} downloaded).`, downloaded: want.length };
  }
}
