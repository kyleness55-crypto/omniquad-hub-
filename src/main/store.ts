/**
 * The app's local database on disk, in Documents\OmniQuad Hub:
 *   backups\   every diff all (automatic on connect, plus imported ones)
 *   logs\      imported blackbox logs
 *   journal.jsonl
 *   catalog\  downloaded copy of the shared parts catalog (newer than the bundled one)
 *   my-quad.json  the "My quad" profile (board, locked settings, parts on the quad)
 * Parts come from the parts catalog (bundled catalog/ or the downloaded copy) plus user-parts.json.
 */
import { appendFile, copyFile, mkdir, open, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { compareDiffs, changesToCli, parseDiff, Change } from '../core/diff';
import { JournalEntry, parseJournal, serializeEntry } from '../core/journal';
import { BackupInfo, classifyImport, dateFromBackupName, safeFileName, uniqueName } from '../core/library';
import { Part, PartsLibrary, validateLibrary } from '../core/parts';
import { CatalogFile, CatalogManifest, combineParts, isManifest } from '../core/catalog';
import { EMPTY_PROFILE, LEGACY_PROFILE, QuadProfile, checkProfile } from '../core/quadprofile';
import { existsSync } from 'node:fs';
import { PracticeSnapshot } from '../core/practice';

export class Store {
  constructor(private root: string, private bundledCatalogDir: string) {}

  get bundledDir() {
    return this.bundledCatalogDir;
  }

  get catalogCacheDir() {
    return path.join(this.root, 'catalog');
  }

  get backupsDir() {
    return path.join(this.root, 'backups');
  }
  get logsDir() {
    return path.join(this.root, 'logs');
  }
  private get journalFile() {
    return path.join(this.root, 'journal.jsonl');
  }

  async ensure() {
    await mkdir(this.backupsDir, { recursive: true });
    await mkdir(this.logsDir, { recursive: true });
  }

  // ---- backups ----
  async listBackups(): Promise<BackupInfo[]> {
    await this.ensure();
    const out: BackupInfo[] = [];
    for (const name of await readdir(this.backupsDir)) {
      if (!/\.(txt|diff|cli)$/i.test(name)) continue;
      const s = await stat(path.join(this.backupsDir, name));
      const d = dateFromBackupName(name) ?? s.mtime;
      out.push({ name, at: d.toISOString(), size: s.size, automatic: name.startsWith('diff_') });
    }
    return out.sort((a, b) => b.at.localeCompare(a.at));
  }

  async readBackup(name: string): Promise<string> {
    if (!safeFileName(name)) throw new Error('Bad file name');
    return readFile(path.join(this.backupsDir, name), 'utf8');
  }

  async compareBackups(older: string, newer: string): Promise<{ changes: Change[]; cli: string }> {
    const [a, b] = await Promise.all([this.readBackup(older), this.readBackup(newer)]);
    const changes = compareDiffs(parseDiff(a), parseDiff(b));
    return { changes, cli: changesToCli(changes) };
  }

  // ---- logs ----
  async listLogs(): Promise<Array<{ name: string; size: number; at: string }>> {
    await this.ensure();
    const out = [];
    for (const name of await readdir(this.logsDir)) {
      const s = await stat(path.join(this.logsDir, name));
      out.push({ name, size: s.size, at: s.mtime.toISOString() });
    }
    return out.sort((a, b) => b.at.localeCompare(a.at));
  }

  // ---- ESC backups (raw settings blocks before any write) ----
  async saveEscBackup(at: Date, escs: Array<{ index: number; raw: number[]; firmware: string; version?: string; layout: string }>): Promise<string> {
    const dir = path.join(this.root, 'esc-backups');
    await mkdir(dir, { recursive: true });
    const pad = (n: number) => String(n).padStart(2, '0');
    const name = `esc_${at.getFullYear()}${pad(at.getMonth() + 1)}${pad(at.getDate())}_${pad(at.getHours())}${pad(at.getMinutes())}${pad(at.getSeconds())}.json`;
    const file = path.join(dir, name);
    await writeFile(file, JSON.stringify({ savedAt: at.toISOString(), escs }, null, 1), 'utf8');
    return file;
  }

  async listEscBackups(): Promise<Array<{ name: string; at: string; escs: number }>> {
    const dir = path.join(this.root, 'esc-backups');
    await mkdir(dir, { recursive: true });
    const out: Array<{ name: string; at: string; escs: number }> = [];
    for (const name of await readdir(dir)) {
      if (!/^esc_[\d_]+\.json$/.test(name)) continue;
      try {
        const j = JSON.parse(await readFile(path.join(dir, name), 'utf8'));
        out.push({ name, at: String(j.savedAt ?? ''), escs: Array.isArray(j.escs) ? j.escs.length : 0 });
      } catch {
        // skip unreadable files
      }
    }
    return out.sort((a, b) => b.at.localeCompare(a.at));
  }

  async readEscBackup(name: string): Promise<{ savedAt: string; escs: Array<{ index: number; raw: number[]; firmware: string; version?: string; layout: string }> }> {
    if (!/^esc_[\d_]+\.json$/.test(name)) throw new Error('Bad file name');
    return JSON.parse(await readFile(path.join(this.root, 'esc-backups', name), 'utf8'));
  }

  async readLog(name: string): Promise<Buffer> {
    if (!safeFileName(name)) throw new Error('Bad file name');
    return readFile(path.join(this.logsDir, name));
  }

  // ---- journal ----
  async addJournal(e: Omit<JournalEntry, 'at'> & { at?: string }): Promise<void> {
    await mkdir(this.root, { recursive: true });
    await appendFile(this.journalFile, serializeEntry({ ...e, at: e.at ?? new Date().toISOString() }), 'utf8');
  }

  async journal(): Promise<JournalEntry[]> {
    try {
      return parseJournal(await readFile(this.journalFile, 'utf8'));
    } catch {
      return [];
    }
  }

  // ---- import ----
  async importFiles(paths: string[]): Promise<Array<{ file: string; kind: string; savedAs?: string }>> {
    await this.ensure();
    const takenB = new Set(await readdir(this.backupsDir));
    const takenL = new Set(await readdir(this.logsDir));
    const out = [];
    for (const p of paths) {
      const base = path.basename(p);
      let head = '';
      try {
        const fh = await open(p, 'r');
        const buf = Buffer.alloc(4096);
        const { bytesRead } = await fh.read(buf, 0, 4096, 0);
        await fh.close();
        head = buf.subarray(0, bytesRead).toString('latin1');
      } catch {
        out.push({ file: base, kind: 'unreadable' });
        continue;
      }
      const kind = classifyImport(base, head);
      if (kind === 'unknown') {
        out.push({ file: base, kind });
        continue;
      }
      const clean = base.replace(/[^\w .()-]/g, '_');
      const dir = kind === 'backup' ? this.backupsDir : this.logsDir;
      const taken = kind === 'backup' ? takenB : takenL;
      const name = uniqueName(kind === 'backup' ? `imported_${clean}` : clean, taken);
      taken.add(name);
      await copyFile(p, path.join(dir, name));
      await this.addJournal({ kind: 'import', text: `Imported ${kind === 'backup' ? 'backup' : 'blackbox log'} ${base}`, file: name });
      out.push({ file: base, kind, savedAs: name });
    }
    return out;
  }

  // ---- parts ----
  private partsCache?: PartsLibrary;
  private catalogCache?: { manifest: CatalogManifest; parts: Part[]; from: 'bundled' | 'downloaded' };

  private async readManifest(dir: string): Promise<CatalogManifest | undefined> {
    try {
      const m = JSON.parse(await readFile(path.join(dir, 'manifest.json'), 'utf8'));
      return isManifest(m) ? m : undefined;
    } catch {
      return undefined;
    }
  }

  /** The newer of the bundled catalog and the downloaded copy. */
  async catalog(): Promise<{ manifest: CatalogManifest; parts: Part[]; from: 'bundled' | 'downloaded' }> {
    if (this.catalogCache) return this.catalogCache;
    const bundled = await this.readManifest(this.bundledCatalogDir);
    const cached = await this.readManifest(this.catalogCacheDir);
    const useCache = !!cached && (!bundled || cached.version >= bundled.version);
    const dir = useCache ? this.catalogCacheDir : this.bundledCatalogDir;
    const manifest = (useCache ? cached : bundled) ?? { version: 0, updated: '', files: {} };
    const parts: Part[] = [];
    for (const f of Object.values(manifest.files)) {
      try {
        const j = JSON.parse(await readFile(path.join(dir, f.file), 'utf8')) as CatalogFile;
        parts.push(...j.parts);
      } catch {
        /* a missing file just leaves that type out */
      }
    }
    this.catalogCache = { manifest, parts, from: useCache ? 'downloaded' : 'bundled' };
    return this.catalogCache;
  }

  /** Called after a catalog download so the next read picks it up. */
  dropPartsCache() {
    this.catalogCache = undefined;
    this.partsCache = undefined;
  }

  async parts(): Promise<PartsLibrary> {
    if (!this.partsCache) {
      const cat = await this.catalog();
      const prof = await this.quadProfile();
      this.partsCache = { version: cat.manifest.version, updated: cat.manifest.updated, parts: combineParts(cat.parts, await this.userParts(), new Set(prof.parts)) };
    }
    return this.partsCache;
  }

  // ---- My quad profile ----
  private profileCache?: QuadProfile;
  private get profileFile() {
    return path.join(this.root, 'my-quad.json');
  }

  /** Reads my-quad.json. First run: an existing install keeps the values the app used to have built in. */
  async quadProfile(): Promise<QuadProfile> {
    if (this.profileCache) return this.profileCache;
    try {
      const chk = checkProfile(JSON.parse(await readFile(this.profileFile, 'utf8')));
      if (chk.profile) return (this.profileCache = chk.profile);
    } catch {
      /* first run */
    }
    const existing = existsSync(this.journalFile) || existsSync(this.backupsDir);
    const p = existing ? LEGACY_PROFILE : EMPTY_PROFILE;
    await this.saveQuadProfile(p);
    return p;
  }

  async saveQuadProfile(p: QuadProfile): Promise<QuadProfile> {
    const chk = checkProfile(p);
    if (!chk.profile) throw new Error(chk.errors.join(' '));
    await mkdir(this.root, { recursive: true });
    await writeFile(this.profileFile, JSON.stringify(chk.profile, null, 1), 'utf8');
    this.profileCache = chk.profile;
    this.partsCache = undefined;
    return chk.profile;
  }

  private get userPartsFile() {
    return path.join(this.root, 'user-parts.json');
  }

  /** Parts you added yourself (form, link or the Claude panel). Kept out of the catalog so updates don't erase them. */
  async userParts(): Promise<Part[]> {
    try {
      const j = JSON.parse(await readFile(this.userPartsFile, 'utf8'));
      return Array.isArray(j?.parts) ? (j.parts as Part[]) : [];
    } catch {
      return [];
    }
  }

  async addUserPart(part: Part): Promise<void> {
    const mine = (await this.userParts()).filter((p) => p.id !== part.id);
    mine.push(part);
    const errs = validateLibrary({ version: 1, updated: '', parts: mine });
    if (errs.length) throw new Error(errs.join('; '));
    await mkdir(this.root, { recursive: true });
    await writeFile(this.userPartsFile, JSON.stringify({ version: 1, parts: mine.map(({ owned: _o, mine: _m, ...p }) => p) }, null, 1), 'utf8');
    this.partsCache = undefined;
  }

  async removeUserPart(id: string): Promise<void> {
    const mine = (await this.userParts()).filter((p) => p.id !== id);
    await writeFile(this.userPartsFile, JSON.stringify({ version: 1, parts: mine }, null, 1), 'utf8');
    this.partsCache = undefined;
  }

  // ---- Claude panel: encrypted key and monthly spend ----
  get claudeDir() {
    return path.join(this.root, 'claude');
  }

  async readJson<T>(name: string): Promise<T | undefined> {
    try {
      return JSON.parse(await readFile(path.join(this.claudeDir, name), 'utf8')) as T;
    } catch {
      return undefined;
    }
  }

  async writeJson(name: string, v: unknown): Promise<void> {
    await mkdir(this.claudeDir, { recursive: true });
    await writeFile(path.join(this.claudeDir, name), JSON.stringify(v, null, 1), 'utf8');
  }

  async readBinary(name: string): Promise<Buffer | undefined> {
    try {
      return await readFile(path.join(this.claudeDir, name));
    } catch {
      return undefined;
    }
  }

  async writeBinary(name: string, b: Buffer | undefined): Promise<void> {
    await mkdir(this.claudeDir, { recursive: true });
    const f = path.join(this.claudeDir, name);
    if (b) await writeFile(f, b);
    else await rm(f, { force: true });
  }

  /** Buy links may only open URLs that are in the parts library. */
  async isKnownLink(url: string): Promise<boolean> {
    const lib = await this.parts();
    return url.startsWith('https://') && lib.parts.some((p) => p.links?.some((l) => l.url === url));
  }

  // ---- practice mode snapshot (copied quietly from the real quad while connected) ----
  private snapCache?: PracticeSnapshot;
  private snapTimer?: NodeJS.Timeout;
  private get snapFile() {
    return path.join(this.root, 'practice', 'snapshot.json');
  }

  async practiceSnapshot(): Promise<PracticeSnapshot | undefined> {
    if (this.snapCache) return this.snapCache;
    try {
      this.snapCache = JSON.parse(await readFile(this.snapFile, 'utf8')) as PracticeSnapshot;
    } catch {
      return undefined;
    }
    return this.snapCache;
  }

  /** Merge a piece of the real FC's config into the snapshot; written to disk shortly after. */
  mergeSnapshot(part: Partial<PracticeSnapshot>) {
    const cur: PracticeSnapshot = this.snapCache ?? {};
    // A new connection (new diff) starts a fresh snapshot so old dumps never mix with new settings.
    const fresh = part.diff !== undefined && cur.diff !== undefined && part.diff !== cur.diff;
    const base: PracticeSnapshot = fresh ? { gets: cur.gets } : cur;
    this.snapCache = { ...base, ...part, gets: { ...(base.gets ?? {}), ...(part.gets ?? {}) } };
    if (this.snapTimer) clearTimeout(this.snapTimer);
    this.snapTimer = setTimeout(() => {
      const data = JSON.stringify(this.snapCache);
      mkdir(path.dirname(this.snapFile), { recursive: true })
        .then(() => writeFile(this.snapFile, data, 'utf8'))
        .catch(() => undefined);
    }, 1500);
  }

  /** The newest backup's text, for practice mode when there is no snapshot yet. */
  async latestBackup(): Promise<{ name: string; at: string; text: string } | undefined> {
    const all = await this.listBackups();
    const b = [...all].sort((x, y) => y.at.localeCompare(x.at))[0];
    return b ? { name: b.name, at: b.at, text: await this.readBackup(b.name) } : undefined;
  }
}
