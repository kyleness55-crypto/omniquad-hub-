/**
 * Firmware tab, main process side. Order of a flash:
 *   1. get the firmware (Betaflight cloud build for the board, or a .hex file the user picks)
 *   2. check it is for this board
 *   3. back up (diff all), then `bl` so the FC restarts into its USB bootloader
 *   4. erase, write, read back and compare, restart
 *   5. after the user reconnects: put the backup's settings back (they save with the usual confirm)
 * Nothing starts without the user pressing Flash and confirming.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  BUILD_API,
  BuildOptionGroups,
  TargetDetail,
  TargetRelease,
  TargetSummary,
  buildRequest,
  defaultOptionChoices,
  normalizeOptions,
  parseHex,
  parseVersionOptions,
  safeFirmwareUrl,
  safeTarget,
  usableReleases,
  ParsedHex,
} from '../core/firmware';
import { DfuError, DfuFlasher, FlashProgress } from '../core/dfu';
import type { ConnectionManager } from '../core/connection';
import { findDfu, openDfu } from './dfu-usb';

export interface Firmware {
  source: 'cloud' | 'file';
  name: string;
  target?: string;
  release?: string;
  hex: ParsedHex;
}

export interface FlashDeps {
  conn(): ConnectionManager;
  practice(): boolean;
  send(channel: string, payload: unknown): void;
  journal(kind: 'backup' | 'problem' | 'log' | 'change', text: string, file?: string): Promise<void>;
  appVersion: string;
  sleep(ms: number): Promise<void>;
}

const cache = new Map<string, { at: number; data: unknown }>();

export class FirmwareService {
  firmware?: Firmware;
  /** The backup taken just before the last flash, to put back afterwards. */
  lastBackup?: { text: string; path: string; at: string };
  private busy = false;
  private abort = { aborted: false };

  constructor(private d: FlashDeps) {}

  private headers() {
    return { 'User-Agent': `OmniQuad-Hub/${this.d.appVersion}`, 'X-CFG-VER': this.d.appVersion };
  }

  private async getJson<T>(url: string, cacheMs = 3600_000): Promise<T> {
    const hit = cache.get(url);
    if (hit && Date.now() - hit.at < cacheMs) return hit.data as T;
    const r = await fetch(url, { headers: this.headers() });
    if (r.status === 404) throw new Error('The build server has nothing for that board or version.');
    if (!r.ok) throw new Error(`The Betaflight build server answered ${r.status}. Try again in a minute.`);
    const data = (await r.json()) as T;
    cache.set(url, { at: Date.now(), data });
    return data;
  }

  private progress(p: FlashProgress | { stage: 'building' | 'downloading' | 'backup' | 'bootloader'; percent: number; text: string }) {
    this.d.send('fw:progress', p);
  }

  /** What the tab shows on open: connected board, its firmware, and whether a bootloader is plugged in. */
  async status() {
    const c = this.d.conn();
    const v = c.identity?.version;
    let dfu = false;
    try {
      dfu = !!(await findDfu());
    } catch {
      dfu = false;
    }
    return {
      connected: c.mode === 'betaflight',
      board: v?.boardName,
      target: v?.target,
      firmware: v ? `${v.firmware} ${v.version}` : undefined,
      unsaved: c.unsaved,
      fcOptions: c.versionText ? parseVersionOptions(c.versionText) : undefined,
      dfu,
      firmwareLoaded: this.firmware ? { source: this.firmware.source, name: this.firmware.name, target: this.firmware.target, release: this.firmware.release, bytes: this.firmware.hex.bytesTotal } : undefined,
      lastBackup: this.lastBackup ? { path: path.basename(this.lastBackup.path), at: this.lastBackup.at } : undefined,
      busy: this.busy,
      practice: this.d.practice(),
    };
  }

  async targets(): Promise<string[]> {
    const list = await this.getJson<TargetSummary[]>(`${BUILD_API}/api/targets`, 24 * 3600_000);
    return list.map((t) => t.target).filter(safeTarget).sort();
  }

  async releases(target: string): Promise<TargetRelease[]> {
    if (!safeTarget(target)) throw new Error('Unknown board name.');
    const r = await this.getJson<{ releases?: TargetRelease[] }>(`${BUILD_API}/api/targets/${target}`);
    return usableReleases(r.releases ?? []);
  }

  async options(target: string, release: string) {
    if (!safeTarget(target) || !/^4\.5\.\d+$/.test(release)) throw new Error('Pick a board and a 4.5 release.');
    const detail = await this.getJson<TargetDetail>(`${BUILD_API}/api/builds/${release}/${target}`);
    const groups: BuildOptionGroups = normalizeOptions(await this.getJson<BuildOptionGroups>(`${BUILD_API}/api/options/${release}`));
    const c = this.d.conn();
    const fcOptions = c.versionText ? parseVersionOptions(c.versionText) : undefined;
    return { detail: { target: detail.target, release: detail.release, cloudBuild: !!detail.cloudBuild }, groups, chosen: defaultOptionChoices(groups, fcOptions), fromFc: !!fcOptions?.length };
  }

  /** Ask the build server for firmware and download it. */
  async cloudBuild(target: string, release: string, chosen: string[]): Promise<Firmware> {
    if (this.busy) throw new Error('Busy with another firmware job.');
    this.busy = true;
    this.abort = { aborted: false };
    try {
      if (!safeTarget(target) || !/^4\.5\.\d+$/.test(release)) throw new Error('Pick a board and a 4.5 release.');
      const detail = await this.getJson<TargetDetail>(`${BUILD_API}/api/builds/${release}/${target}`);
      const req = buildRequest({ ...detail, target, release }, chosen.filter((o) => /^[A-Z0-9_]+$/.test(o)));
      this.progress({ stage: 'building', percent: 5, text: 'Asking the Betaflight build server for your firmware' });
      const r = await fetch(`${BUILD_API}/api/builds`, { method: 'POST', headers: { ...this.headers(), 'Content-Type': 'application/json' }, body: JSON.stringify(req) });
      if (!r.ok) throw new Error(`The build server refused the request (${r.status}).`);
      const resp = (await r.json()) as { key?: string; url?: string; file?: string };
      if (detail.cloudBuild && resp.key) {
        let tries = 0;
        for (;;) {
          if (this.abort.aborted) throw new Error('Stopped.');
          const s = await fetch(`${BUILD_API}/api/builds/${encodeURIComponent(resp.key)}/status`, { headers: this.headers() });
          const st = s.ok ? ((await s.json()) as { status?: string; timeOut?: number }) : {};
          if (st.status === 'success') break;
          if (st.status && st.status !== 'queued') throw new Error(`The build failed on the server (${st.status}). Try different options or try again later.`);
          const limit = Math.ceil((st.timeOut ?? 120) / 5);
          if (++tries > limit) throw new Error('The build server took too long. Try again in a few minutes.');
          this.progress({ stage: 'building', percent: Math.min(90, 5 + (tries / limit) * 85), text: 'Building on the Betaflight server (usually under a minute)' });
          await this.d.sleep(5000);
        }
      }
      const url = resp.url ? safeFirmwareUrl(resp.url) : undefined;
      if (!url) throw new Error("The build server didn't give a download link the app trusts.");
      this.progress({ stage: 'downloading', percent: 95, text: 'Downloading the firmware' });
      const f = await fetch(url, { headers: this.headers() });
      if (!f.ok) throw new Error(`Download failed (${f.status}).`);
      const hex = parseHex(await f.text());
      if (!hex) throw new Error("The downloaded file isn't a valid firmware file (checksum failed). Nothing was flashed.");
      this.firmware = { source: 'cloud', name: resp.file ?? `betaflight_${release}_${target}.hex`, target, release, hex };
      this.progress({ stage: 'downloading', percent: 100, text: `Firmware ready: ${Math.round(hex.bytesTotal / 1024)} KB` });
      return this.firmware;
    } finally {
      this.busy = false;
    }
  }

  async loadFile(file: string): Promise<Firmware> {
    if (!/\.hex$/i.test(file)) throw new Error('Pick a .hex firmware file.');
    const hex = parseHex(await readFile(file, 'utf8'));
    if (!hex) throw new Error("That file isn't a valid .hex firmware (checksum failed or it's incomplete).");
    const name = path.basename(file);
    const target = name.match(/_([A-Z0-9]+(?:_[A-Z0-9]+)*)\.hex$/i)?.[1]?.toUpperCase();
    this.firmware = { source: 'file', name, target, hex };
    return this.firmware;
  }

  /** Problems to show before flashing. `stop` ones block; the rest need a tick. */
  checks(): Array<{ level: 'stop' | 'warn'; text: string }> {
    const out: Array<{ level: 'stop' | 'warn'; text: string }> = [];
    const c = this.d.conn();
    const fw = this.firmware;
    if (this.d.practice()) out.push({ level: 'stop', text: "Practice mode can't flash. Stop practice and connect the real quad." });
    if (!fw) out.push({ level: 'stop', text: 'Load firmware first.' });
    if (c.mode === 'esc') out.push({ level: 'stop', text: 'Switch back to Betaflight mode first.' });
    if (c.mode === 'betaflight' && c.unsaved) out.push({ level: 'stop', text: 'You have unsaved changes. Save or undo them first, so the backup matches your quad.' });
    const board = c.identity?.version?.boardName;
    if (fw && board && fw.target && fw.target !== board) out.push({ level: 'stop', text: `This firmware is for ${fw.target}, but your board is ${board}. Flashing the wrong board's firmware can leave it unable to start.` });
    if (fw && !fw.target) out.push({ level: 'warn', text: "The app can't tell which board this file is for. Only flash it if you're sure it's for your board." });
    if (c.mode !== 'betaflight') out.push({ level: 'warn', text: 'The quad is not connected in Betaflight mode, so no backup can be taken. Your settings will be lost unless you have a backup.' });
    if (fw?.release && !/^4\.5\./.test(fw.release)) out.push({ level: 'warn', text: 'The app is built for Betaflight 4.5. Other versions open read-only.' });
    return out;
  }

  stop() {
    this.abort.aborted = true;
  }

  async flash(opts: { wholeChip: boolean; acceptWarnings: boolean }): Promise<{ ok: true; backup?: string; bytes: number }> {
    if (this.busy) throw new Error('Busy with another firmware job.');
    const checks = this.checks();
    const stop = checks.find((c) => c.level === 'stop');
    if (stop) throw new Error(stop.text);
    if (checks.length && !opts.acceptWarnings) throw new Error('Read and tick the warnings first.');
    const fw = this.firmware!;
    this.busy = true;
    this.abort = { aborted: false };
    try {
      const c = this.d.conn();
      if (c.mode === 'betaflight') {
        this.progress({ stage: 'backup', percent: 0, text: 'Backing up your settings (diff all)' });
        const b = await c.rebootToBootloader();
        this.lastBackup = { text: b.backup, path: b.backupPath, at: new Date().toISOString() };
        await this.d.journal('backup', 'Backup before flashing firmware', path.basename(b.backupPath));
        this.progress({ stage: 'bootloader', percent: 0, text: 'Restarting the board into its bootloader' });
      }
      let dev;
      for (let i = 0; i < 40 && !dev; i++) {
        if (this.abort.aborted) throw new Error('Stopped before anything was written.');
        dev = await findDfu().catch(() => undefined);
        if (!dev) await this.d.sleep(500);
      }
      if (!dev) {
        throw new Error(
          "The board didn't show up in bootloader mode within 20 seconds. Nothing was written. If Windows shows \"STM32 BOOTLOADER\" in Device Manager with a warning, install the WinUSB driver with ImpulseRC Driver Fixer, then try again. Unplugging and plugging USB back in restarts the board normally.",
        );
      }
      const usb = await openDfu(dev);
      try {
        const r = await new DfuFlasher(usb, { wholeChip: opts.wholeChip, onProgress: (p) => this.progress(p), signal: this.abort }).flash(fw.hex);
        await this.d.journal('change', `Flashed firmware ${fw.name} (${Math.round(r.bytes / 1024)} KB, checked)`);
        return { ok: true, backup: this.lastBackup ? path.basename(this.lastBackup.path) : undefined, bytes: r.bytes };
      } finally {
        await usb.close();
      }
    } catch (e) {
      const msg = e instanceof DfuError || e instanceof Error ? e.message : String(e);
      await this.d.journal('problem', `Firmware flash did not finish: ${msg}`);
      throw new Error(msg);
    } finally {
      this.busy = false;
    }
  }

  /** Put the pre-flash backup back on the reconnected FC (not saved yet). */
  async restore() {
    if (!this.lastBackup) throw new Error('No backup from a flash in this session.');
    const c = this.d.conn();
    if (c.mode !== 'betaflight') throw new Error('Connect in Betaflight mode first (battery in, then USB).');
    const r = await c.restoreBackup(this.lastBackup.text);
    await this.d.journal('change', `Restored settings from ${path.basename(this.lastBackup.path)} after flashing (${r.applied} lines, ${r.errors.length} problems), not saved yet`);
    return r;
  }
}
