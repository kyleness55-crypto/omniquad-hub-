import { CliSession } from './cli';
import { checkIdentity, IdentityReport, USB_ONLY_VOLTS, parseStatus } from './identity';
import { MSP, decodeMspV1, encodeMspV1, MspFrame, parseBatteryState, BatteryState, batteryStillSettling, parseRc, activeBoxIds, parseRawImu, parseAttitude, parseAltitude, parseRawGps, parseMotors, parseMotorTelemetry, encodeSetMotor, Imu, GpsData, MotorTelemetry } from './msp';
import { MOTOR_STOP, clampMotorValues } from './motortest';
import { EscBus, EscFlashProgress, SILABS_MCUS, carryOverSettings, checkImage, flashSilabs } from './escflash';
import { FOURWAY, FOURWAY_ACK_OK, decodeFourWay, encodeFourWay, FourWayReply } from './fourway';
import { BLUEJAY_LAYOUT_SIZE, EscInfo, EscWritePlan, SILABS_EEPROM_OFFSET, SILABS_PAGE_SIZE, parseEscSettings, parseInitFlash } from './esc';
import { pickFcPort, PortInfo } from './ports';
import { checkAuxAgainstCurrent, checkCommand, PolicyContext, PolicyResult } from './policy';
import { isProtectedAux, isProtectedSetting, protectedAuxText, protectedSettings } from './quadprofile';
import { Receiver, Transport } from './transport';
import { BLE_PATH } from './ble';
import { backupFileName, backupHeader } from './backup';
import { editsToLines, valuesFromDumps } from './tuning';
import { DiffEntry, parseDiff } from './diff';
import { SettingMeta, checkEdit, parseFeatures, parseGet, settingValues } from './tabs';
import { auxLine, parseAux } from './portsmodes';

/** Lines in a backup that restore never sends: they wipe, flash, reboot, or set the board identity. */
const RESTORE_SKIP = new Set(['save', 'exit', 'defaults', 'bl', 'dfu', 'msc', 'flash_erase', 'flash_write', 'reboot', 'board_name', 'manufacturer_id', 'mcu_id', 'signature', 'serialpassthrough', 'escprog', 'dshotprog']);

/** How long to wait for the battery reading to settle after a reboot: up to SETTLE_TRIES x SETTLE_STEP_MS. */
const SETTLE_TRIES = 12;
const SETTLE_STEP_MS = 500;

function statusStillSettling(statusText: string): boolean {
  const s = parseStatus(statusText);
  if (s.batteryState === undefined) return false;
  return /^INIT/i.test(s.batteryState) || (s.cellCount === 0 && (s.voltage ?? 0) >= USB_ONLY_VOLTS);
}

export type Mode = 'betaflight' | 'esc';

export interface ConnectionDeps {
  listPorts(): Promise<PortInfo[]>;
  openPort(path: string): Promise<Transport>;
  sleep(ms: number): Promise<void>;
  now(): Date;
  saveBackup(fileName: string, contents: string): Promise<string>;
  /** Names of PID-profile settings (from the firmware settings table). */
  profileSettings: ReadonlySet<string>;
  /** Called with pieces of the real FC's config as they are read, for practice mode. */
  onSnapshot?(part: Record<string, unknown>): void;
  /** How long to wait for the FC to come back after a reboot. */
  rebootTimeoutMs?: number;
}

export type ConnectResult =
  | { ok: true; mode: 'betaflight'; identity: IdentityReport; backupPath?: string }
  | { ok: true; mode: 'esc'; escCount: number; battery: BatteryState }
  | { ok: false; reason: 'no-port' | 'ambiguous' | 'busy' | 'no-answer' | 'stopped' | 'no-battery' | 'unsaved' | 'replug'; message: string; candidates?: PortInfo[]; identity?: IdentityReport };

export class UnsavedChangesError extends Error {}

/**
 * One connection to the FC, in either Betaflight (CLI) mode or ESC (4-way passthrough) mode.
 * Only one mode can be active: entering passthrough locks the FC there until it reboots.
 */
export type LivePart = 'rc' | 'modes' | 'imu' | 'attitude' | 'altitude' | 'gps' | 'motors' | 'battery';
export interface LiveSample {
  channels: number[];
  activeModes: number[];
  imu?: Imu;
  attitude?: { roll: number; pitch: number; yaw: number };
  altitude?: { altitudeM: number; varioCms: number };
  gps?: GpsData;
  motors?: number[];
  telemetry?: MotorTelemetry[];
  battery?: BatteryState;
}

export class ConnectionManager {
  mode: Mode | 'disconnected' = 'disconnected';
  identity?: IdentityReport;
  /** What `get` told us about each setting (allowed values, ranges), per connection. */
  private metaCache: Record<string, SettingMeta> = {};
  private configCache?: { entries: DiffEntry[]; features: { enabled: string[]; available: string[] } };
  /** Set when a `set` (or other change) has been sent but not saved. */
  unsaved = false;
  private transport?: Transport;
  private cli?: CliSession;
  private portPath?: string;
  /** Live view: the FC is in MSP (not CLI) so sticks and switches can be read. */
  live = false;
  private boxIds?: number[];
  /** How many ESCs passthrough found (ESC mode only). */
  escCount = 0;
  /** `version` output from the last Betaflight connect (board, firmware, build options). */
  versionText?: string;

  constructor(private deps: ConnectionDeps) {}

  /** Connect in the given mode. Picks the FC port automatically unless `path` is given. */
  async connect(mode: Mode, path?: string): Promise<ConnectResult> {
    if (this.mode !== 'disconnected') await this.disconnect();
    const opened = await this.open(path);
    if (!opened.ok) return opened;
    return mode === 'betaflight' ? this.startBetaflight() : this.startEsc();
  }

  /**
   * Switch between modes. The FC has to reboot in between, so this disconnects and reconnects.
   * Refuses while there are unsaved changes unless `discardUnsaved` is true.
   */
  async switchMode(to: Mode, opts: { discardUnsaved?: boolean } = {}): Promise<ConnectResult> {
    if (this.mode === to) {
      return to === 'betaflight' && this.identity
        ? { ok: true, mode: 'betaflight', identity: this.identity }
        : this.connect(to);
    }
    if (this.mode === 'betaflight' && this.unsaved && !opts.discardUnsaved) {
      return { ok: false, reason: 'unsaved', message: 'You have unsaved changes. Save them or discard them before switching to ESC mode.' };
    }
    await this.rebootOut();
    const opened = await this.waitForFc();
    if (!opened.ok) return opened;
    if (to === 'esc') return this.startEsc();
    const res = await this.startBetaflight();
    if (!res.ok && res.reason === 'no-answer') {
      return { ok: false, reason: 'replug', message: "The FC didn't answer after leaving ESC mode. Unplug USB and plug it back in (leave the battery in), then connect again." };
    }
    return res;
  }

  /** Check, then send one CLI command. `confirmed` must be true for commands that need the user's OK. */
  async runCommand(line: string, opts: { confirmed?: boolean } = {}): Promise<{ policy: PolicyResult; output?: string }> {
    if (this.live) await this.stopLive();
    if (this.mode !== 'betaflight' || !this.cli) throw new Error('Not connected in Betaflight mode');
    const ctx: PolicyContext = {
      activeProfile: this.identity?.profile ?? -1,
      profileSettings: this.deps.profileSettings,
      readOnly: this.identity?.readOnly ?? true,
    };
    const policy = checkCommand(line, ctx);
    if (policy.verdict === 'deny') return { policy };
    if (policy.verdict === 'confirm' && !opts.confirmed) return { policy };
    const cmd = line.trim().split(/\s+/)[0].toLowerCase();
    if (cmd === 'defaults') {
      // Factory reset: always take a full backup first.
      const all = await this.cli.run('diff all', 10000);
      const d = this.deps.now();
      await this.deps.saveBackup(backupFileName(d).replace(/\.txt$/, '_before-defaults.txt'), backupHeader(d, `Before "${line.trim()}". ${this.identity?.summary ?? ''}`) + all + '\n');
      if (/\bnosave\b/i.test(line)) {
        const output = await this.cli.run(line, 15000);
        this.unsaved = true;
        this.configCache = undefined;
        return { policy, output };
      }
    }
    if (cmd === 'save' || cmd === 'exit' || cmd === 'msc' || cmd === 'defaults') {
      await this.cli.run(line, 1000).catch(() => undefined); // FC reboots, no prompt comes back
      this.unsaved = false;
      await this.closeTransport();
      this.mode = 'disconnected';
      return { policy, output: '' };
    }
    const output = await this.cli.run(line);
    if (cmd === 'set' && /=/.test(line)) this.unsaved = true;
    if (!['get', 'dump', 'diff', 'status', 'version', 'help', 'tasks', 'sd_info', 'feature'].includes(cmd) || (cmd === 'feature' && line.trim().split(/\s+/).length > 1)) this.configCache = undefined;
    if (cmd === 'profile') {
      const m = line.match(/^profile\s+(\d+)/i);
      if (m && this.identity) this.identity.profile = Number(m[1]);
    }
    return { policy, output };
  }

  /** Read every setting the PID Tuning tab shows (current PID profile and rate profile). */
  async readTuning(): Promise<{ values: Record<string, string>; activeProfile: number }> {
    if (this.live) await this.stopLive();
    if (this.mode !== 'betaflight' || !this.cli) throw new Error('Connect in Betaflight mode first.');
    const master = await this.cli.run('dump master', 15000);
    const profile = await this.cli.run('dump profile', 10000);
    const rates = await this.cli.run('dump rates', 10000);
    this.snap({ dumpMaster: master, dumpProfile: profile, dumpRates: rates });
    return { values: valuesFromDumps(master, profile, rates), activeProfile: this.identity?.profile ?? -1 };
  }

  /**
   * Apply edits from the PID Tuning tab (not saved). Every line still goes through the policy check.
   * Stops at the first line the FC rejects.
   */
  async applyTuning(current: Record<string, string>, edited: Record<string, string>): Promise<{ applied: string[]; errors: string[] }> {
    if (this.live) await this.stopLive();
    if (this.mode !== 'betaflight' || !this.cli) throw new Error('Connect in Betaflight mode first.');
    const check = editsToLines(current, edited, this.identity?.profile ?? -1);
    if (check.errors.length) return { applied: [], errors: check.errors };
    const applied: string[] = [];
    const lines = check.needsSliderApply ? [...check.lines, 'simplified_tuning apply'] : check.lines;
    for (const line of lines) {
      const r = await this.runCommand(line, { confirmed: line === 'simplified_tuning apply' });
      if (r.policy.verdict === 'deny') return { applied, errors: [r.policy.reason] };
      if (r.output === undefined) return { applied, errors: [`"${line}" needs a confirm.`] };
      if (r.output && /(###ERROR|Invalid|not found|out of range)/i.test(r.output)) return { applied, errors: [`The FC rejected "${line}": ${r.output.trim()}`] };
      applied.push(line);
    }
    if (check.needsSliderApply) this.unsaved = true;
    return { applied, errors: [] };
  }

  /** Full current config (master + active PID profile + rate profile) and features. Cached until something changes. */
  async readConfig(fresh = false): Promise<{ entries: DiffEntry[]; values: Record<string, string>; features: { enabled: string[]; available: string[] }; activeProfile: number }> {
    if (this.live) await this.stopLive();
    if (this.mode !== 'betaflight' || !this.cli) throw new Error('Connect in Betaflight mode first.');
    if (fresh || !this.configCache) {
      const master = await this.cli.run('dump master', 15000);
      const profile = await this.cli.run('dump profile', 10000);
      const rates = await this.cli.run('dump rates', 10000);
      const featureText = await this.cli.run('feature');
      const features = parseFeatures(featureText);
      this.snap({ dumpMaster: master, dumpProfile: profile, dumpRates: rates, feature: featureText });
      const entries = [master, profile, rates].flatMap((d) => parseDiff(d).entries);
      this.configCache = { entries, features };
    }
    const { entries, features } = this.configCache;
    return { entries, values: settingValues(entries), features, activeProfile: this.identity?.profile ?? -1 };
  }

  /** Allowed values / ranges for settings, straight from the FC (`get`). */
  async settingMeta(names: string[]): Promise<Record<string, SettingMeta>> {
    if (this.live) await this.stopLive();
    if (this.mode !== 'betaflight' || !this.cli) throw new Error('Connect in Betaflight mode first.');
    for (const n of names) {
      if (this.metaCache[n]) continue;
      const out = await this.cli.run(`get ${n}`);
      Object.assign(this.metaCache, parseGet(out));
      this.snap({ gets: { [n]: out } });
      if (!this.metaCache[n]) this.metaCache[n] = { locked: false, value: undefined };
    }
    return Object.fromEntries(names.map((n) => [n, this.metaCache[n]]));
  }

  /** Apply edited settings from a settings tab (not saved). All checks happen before anything is sent. */
  async applySettings(edits: Record<string, string>): Promise<{ applied: string[]; errors: string[] }> {
    const cfg = await this.readConfig();
    const meta = await this.settingMeta(Object.keys(edits));
    const lines: string[] = [];
    const errors: string[] = [];
    for (const [name, value] of Object.entries(edits)) {
      if (cfg.values[name] === String(value).trim()) continue;
      const r = checkEdit(name, String(value), meta[name], this.identity?.profile ?? -1);
      if (r.error) errors.push(r.error);
      else if (r.line) lines.push(r.line);
    }
    if (errors.length) return { applied: [], errors };
    return this.sendLines(lines, false);
  }

  /** Full `diff all` backup before a risky change (resource remap, motor order). Returns the file name. */
  async backupBefore(label: string): Promise<string> {
    if (this.mode !== 'betaflight' || !this.cli) throw new Error('Connect in Betaflight mode first.');
    const all = await this.cli.run('diff all', 10000);
    const d = this.deps.now();
    const name = backupFileName(d).replace(/\.txt$/, `_before-${label}.txt`);
    await this.deps.saveBackup(name, backupHeader(d, `Before ${label}. ${this.identity?.summary ?? ''}`) + all + '\n');
    return name;
  }

  /** Apply serial / aux / feature lines the user confirmed in the app. */
  async applyConfigLines(lines: string[]): Promise<{ applied: string[]; errors: string[] }> {
    const cfg = await this.readConfig();
    const aux3 = new Set(cfg.entries.map((e) => parseAux(e.line)).filter((a): a is NonNullable<typeof a> => !!a && a.end > a.start && isProtectedAux(a.channel)).map((a) => a.slot));
    for (const l of lines) {
      if (!/^(serial|aux|feature|map|adjrange|led|color|mode_color|vtxtable|vtx|beeper|beacon|resource)\s/.test(l)) return { applied: [], errors: [`"${l}" isn't a change these tabs can make.`] };
      const a = checkAuxAgainstCurrent(l, aux3);
      if (a.verdict === 'deny') return { applied: [], errors: [a.reason] };
    }
    return this.sendLines(lines, true);
  }

  /**
   * Apply a preset's lines (not saved). The user confirmed the whole preset in the app, so lines that
   * need a confirm go through; lines the policy refuses are skipped and reported. Switch, port and
   * wiring lines are skipped unless the user ticked "also apply switch, port and wiring lines";
   * locked switch channels (My quad profile) stay protected either way.
   */
  async applyPresetLines(lines: string[], opts: { allowWiring?: boolean } = {}): Promise<{ applied: string[]; skipped: Array<{ line: string; reason: string }>; errors: string[] }> {
    if (this.mode !== 'betaflight' || !this.cli) throw new Error('Connect in Betaflight mode first.');
    const applied: string[] = [];
    const skipped: Array<{ line: string; reason: string }> = [];
    const errors: string[] = [];
    let lockedSlots: Set<number> | undefined;
    for (const line of lines) {
      if (/^(save|exit|defaults|batch|reboot|bl|dfu|msc)\b/i.test(line.trim())) {
        skipped.push({ line, reason: 'Presets never save, reboot or reset. Use Save yourself when you like the result.' });
        continue;
      }
      if (/^(aux|serial|resource|timer|dma|mmix|smix)\b/i.test(line.trim())) {
        if (!opts.allowWiring) {
          skipped.push({ line, reason: 'Switch, port and wiring lines are skipped unless you tick "Also apply switch, port and wiring lines". Or use the Modes or Ports tab.' });
          continue;
        }
        if (lockedSlots === undefined) {
          const cfg = await this.readConfig();
          lockedSlots = new Set(cfg.entries.map((e) => parseAux(e.line)).filter((a): a is NonNullable<typeof a> => !!a && a.end > a.start && isProtectedAux(a.channel)).map((a) => a.slot));
        }
        const a = checkAuxAgainstCurrent(line, lockedSlots);
        if (a.verdict === 'deny') {
          skipped.push({ line, reason: a.reason });
          continue;
        }
      }
      const r = await this.runCommand(line, { confirmed: true });
      if (r.policy.verdict === 'deny') {
        skipped.push({ line, reason: r.policy.reason });
        continue;
      }
      if (r.output && /(###ERROR|Invalid|not found|out of range|Parse error)/i.test(r.output)) {
        errors.push(`The FC rejected "${line}": ${r.output.trim()}`);
        continue;
      }
      applied.push(line);
    }
    if (applied.length) {
      this.unsaved = true;
      this.configCache = undefined;
    }
    return { applied, skipped, errors };
  }

  private async sendLines(lines: string[], confirmed: boolean): Promise<{ applied: string[]; errors: string[] }> {
    const applied: string[] = [];
    for (const line of lines) {
      const r = await this.runCommand(line, { confirmed });
      if (r.policy.verdict === 'deny') return { applied, errors: [r.policy.reason] };
      if (r.output === undefined) return { applied, errors: [`"${line}" needs a confirm.`] };
      if (/(###ERROR|Invalid|not found|out of range|Parse error)/i.test(r.output)) return { applied, errors: [`The FC rejected "${line}": ${r.output.trim()}`] };
      applied.push(line);
      this.unsaved = true;
    }
    if (applied.length) this.configCache = undefined;
    return { applied, errors: [] };
  }

  /**
   * Firmware flashing, step 1: save a fresh diff-all backup, then send `bl` so the FC restarts
   * into its USB bootloader (DFU). Only from the Firmware tab, never from the CLI box.
   */
  async rebootToBootloader(): Promise<{ backupPath: string; backup: string }> {
    if (this.live) await this.stopLive();
    if (this.mode !== 'betaflight' || !this.cli) throw new Error('Connect in Betaflight mode first, so your settings can be backed up.');
    if (this.unsaved) throw new UnsavedChangesError('You have changes that are not saved. Save them or undo them first, so the backup matches your quad.');
    const diff = await this.cli.run('diff all', 10000);
    if (!/^(set|feature|profile|batch)\b/m.test(diff)) throw new Error("The backup came back empty, so flashing was stopped.");
    const d = this.deps.now();
    const name = backupFileName(d).replace(/\.txt$/, '_before-flash.txt');
    const backupPath = await this.deps.saveBackup(name, backupHeader(d, `Before flashing firmware. ${this.identity?.summary ?? ''}`) + diff + '\n');
    await this.cli.run('bl', 800).catch(() => undefined); // the FC drops off USB at once, no prompt comes back
    this.unsaved = false;
    await this.closeTransport();
    this.mode = 'disconnected';
    return { backupPath, backup: diff };
  }

  /**
   * Firmware flashing, last step: put the settings from a backup back, line by line, without saving.
   * These are the quad's own earlier values, so locked settings are allowed through here (unchanged);
   * commands that wipe, flash or reboot are skipped. the user saves afterwards with the usual confirm.
   */
  async restoreBackup(diffText: string): Promise<{ applied: number; skipped: string[]; errors: string[] }> {
    if (this.live) await this.stopLive();
    if (this.mode !== 'betaflight' || !this.cli) throw new Error('Not connected in Betaflight mode');
    if (this.identity?.readOnly) throw new Error('This firmware version is not supported, so the app is read-only. Settings were not restored.');
    const skipped: string[] = [];
    const errors: string[] = [];
    let applied = 0;
    for (const raw of diffText.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const cmd = line.split(/\s+/)[0].toLowerCase();
      if (RESTORE_SKIP.has(cmd)) {
        skipped.push(line);
        continue;
      }
      const out = await this.cli.run(line, 3000).catch((e) => `###ERROR ${(e as Error).message}`);
      if (/(###ERROR|Invalid|not found|out of range|Parse error)/i.test(out)) errors.push(`${line}: ${out.trim().split('\n')[0]}`);
      else applied++;
    }
    this.unsaved = true;
    this.configCache = undefined;
    this.metaCache = {};
    const prof = diffText.match(/^profile\s+(\d+)\s*$/m);
    if (prof && this.identity) this.identity.profile = Number(prof[1]);
    return { applied, skipped, errors };
  }

  /**
   * Backups tab "Restore to quad": like Configurator's restore, the FC goes back to defaults in memory
   * (`defaults nosave`), then the backup's lines are sent. Nothing is saved: the user saves afterwards, or
   * disconnects/reboots to throw it all away. Settings and switch channels locked in the My quad profile are
   * kept exactly as they are now, whatever the backup says. A `diff all` of the quad as it is now is
   * saved first.
   */
  async restoreFullBackup(diffText: string): Promise<{ applied: number; skipped: string[]; errors: string[]; kept: string[]; backupPath: string }> {
    if (this.live) await this.stopLive();
    if (this.mode !== 'betaflight' || !this.cli) throw new Error('Connect in Betaflight mode first.');
    if (this.identity?.readOnly) throw new Error('This firmware version is not supported, so the app is read-only.');
    if (this.unsaved) throw new UnsavedChangesError('You have changes that are not saved. Save them or undo them first.');
    const board = this.identity?.version?.boardName;
    const fileBoard = diffText.match(/^board_name\s+(\S+)/m)?.[1];
    if (board && fileBoard && board !== fileBoard) throw new Error(`That backup is from a ${fileBoard}, but this FC is a ${board}. Nothing was changed.`);
    const fcVer = this.identity?.version?.version?.match(/^(\d+\.\d+)/)?.[1];
    const fileVer = diffText.match(/^#\s*Betaflight\s*\/.*?(\d+\.\d+)\.\d+/m)?.[1];
    if (fcVer && fileVer && fcVer !== fileVer) throw new Error(`That backup is from Betaflight ${fileVer}, but the FC runs ${fcVer}. Settings names change between versions, so nothing was changed.`);
    if (!/^(set|feature|profile)\b/m.test(diffText)) throw new Error("That file doesn't look like a Betaflight backup.");

    // Now: backup, plus the values the rules lock.
    const now = await this.cli.run('diff all', 10000);
    const d = this.deps.now();
    const backupPath = await this.deps.saveBackup(backupFileName(d).replace(/\.txt$/, '_before-restore.txt'), backupHeader(d, `Before restoring a backup. ${this.identity?.summary ?? ''}`) + now + '\n');
    const cfg = await this.readConfig(true);
    const lockedNow = protectedSettings().filter((n) => cfg.values[n] !== undefined).map((n) => `set ${n} = ${cfg.values[n]}`);
    const aux3Now = cfg.entries.map((e) => parseAux(e.line)).filter((a): a is NonNullable<ReturnType<typeof parseAux>> => !!a && isProtectedAux(a.channel) && a.end > a.start);
    const aux3Slots = new Set(aux3Now.map((a) => a.slot));
    const kept: string[] = [];

    await this.cli.run('defaults nosave', 15000);
    this.unsaved = true;
    const skipped: string[] = [];
    const errors: string[] = [];
    let applied = 0;
    for (const raw of diffText.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const cmd = line.split(/\s+/)[0].toLowerCase();
      if (RESTORE_SKIP.has(cmd)) {
        skipped.push(line);
        continue;
      }
      const set = line.match(/^set\s+(\S+)\s*=/);
      if (set && isProtectedSetting(set[1])) continue; // put back below
      const aux = parseAux(line);
      if (aux && (isProtectedAux(aux.channel) || aux3Slots.has(aux.slot))) {
        if (aux.end > aux.start && !aux3Slots.has(aux.slot)) kept.push(`Skipped "${line}": it uses a locked switch (${protectedAuxText()}).`);
        else if (aux.end > aux.start && !isProtectedAux(aux.channel)) kept.push(`Skipped "${line}": that mode slot holds your locked ${protectedAuxText()} modes now.`);
        continue;
      }
      const out = await this.cli.run(line, 3000).catch((e) => `###ERROR ${(e as Error).message}`);
      if (/(###ERROR|Invalid|not found|out of range|Parse error)/i.test(out)) errors.push(`${line}: ${out.trim().split('\n')[0]}`);
      else applied++;
    }
    // Locked settings and locked-switch modes exactly as they were. The profile line first: the locked ones are global.
    for (const line of [...lockedNow, ...aux3Now.map((a) => auxLine(a))]) {
      const out = await this.cli.run(line, 3000).catch((e) => `###ERROR ${(e as Error).message}`);
      if (/(###ERROR|Invalid|not found|out of range|Parse error)/i.test(out)) errors.push(`${line}: ${out.trim().split('\n')[0]}`);
    }
    if (lockedNow.length) kept.push(`Kept as they are now: ${protectedSettings().filter((n) => cfg.values[n] !== undefined).join(', ')}${aux3Now.length ? `, and your ${protectedAuxText()} modes` : ''}.`);
    const prof = [...diffText.matchAll(/^profile\s+(\d+)\s*$/gm)].pop();
    if (prof) await this.cli.run(`profile ${cfg.activeProfile >= 0 ? cfg.activeProfile : prof[1]}`, 3000).catch(() => '');
    this.configCache = undefined;
    this.metaCache = {};
    return { applied, skipped, errors, kept, backupPath };
  }

  async disconnect(): Promise<void> {
    await this.motorTestStop().catch(() => undefined);
    if (this.mode === 'betaflight' && this.cli?.inCli) {
      await this.cli.exit().catch(() => undefined);
    } else if (this.mode === 'esc' && this.transport) {
      await this.transport.write(encodeFourWay(FOURWAY.InterfaceExit)).catch(() => undefined);
    }
    this.unsaved = false;
    await this.closeTransport();
    this.mode = 'disconnected';
  }

  // ---- internals ----

  private snap(part: Record<string, unknown>) {
    try {
      this.deps.onSnapshot?.(part);
    } catch {
      // never let practice-mode bookkeeping break a real connection
    }
  }

  private async open(path?: string): Promise<{ ok: true } | Extract<ConnectResult, { ok: false }>> {
    let target = path;
    if (!target) {
      const pick = pickFcPort(await this.deps.listPorts());
      if (pick.kind === 'none') return { ok: false, reason: 'no-port', message: pick.message };
      if (pick.kind === 'ambiguous') return { ok: false, reason: 'ambiguous', message: pick.message, candidates: pick.candidates };
      target = pick.port.path;
    }
    try {
      this.transport = await this.deps.openPort(target);
      this.portPath = target;
      return { ok: true };
    } catch (e) {
      const msg = String((e as Error).message ?? e);
      if (/access denied|busy|in use|permission/i.test(msg)) {
        return {
          ok: false,
          reason: 'busy',
          message: `${target} is being used by another program. Close Betaflight Configurator / Betaflight App, ESC Configurator, Blackbox Explorer or any browser tab using the drone, and disconnect the SpeedyBee app on Bluetooth, then try again.`,
        };
      }
      return { ok: false, reason: 'no-answer', message: `Couldn't open ${target}: ${msg}` };
    }
  }

  private async startBetaflight(): Promise<ConnectResult> {
    this.metaCache = {};
    this.configCache = undefined;
    const t = this.transport!;
    this.cli = new CliSession(t);
    try {
      await this.cli.enter();
    } catch {
      await this.closeTransport();
      return { ok: false, reason: 'no-answer', message: "The FC didn't answer. Unplug USB and plug it back in, then connect again." };
    }
    const version = await this.cli.run('version');
    this.versionText = version;
    // Right after a reboot the FC reports the battery as INIT (0S, voltage still climbing) for a second or two.
    let status = await this.cli.run('status');
    for (let i = 0; i < SETTLE_TRIES && statusStillSettling(status); i++) {
      await this.deps.sleep(SETTLE_STEP_MS);
      status = await this.cli.run('status');
    }
    const profile = await this.cli.run('profile');
    const identity = checkIdentity(version, status, profile);
    this.identity = identity;
    this.mode = 'betaflight';
    this.unsaved = false;
    if (identity.problems.some((p) => p.level === 'stop')) {
      return { ok: false, reason: 'stopped', message: identity.problems.filter((p) => p.level === 'stop').map((p) => p.message).join(' '), identity };
    }
    let backupPath: string | undefined;
    try {
      const diff = await this.cli.run('diff all', 10000);
      const d = this.deps.now();
      this.snap({ at: d.toISOString(), version, status, profile, diff });
      backupPath = await this.deps.saveBackup(backupFileName(d), backupHeader(d, identity.summary) + diff + '\n');
    } catch {
      identity.problems.push({ level: 'warn', message: "Couldn't save the automatic backup (diff all)." });
    }
    return { ok: true, mode: 'betaflight', identity, backupPath };
  }

  private async startEsc(): Promise<ConnectResult> {
    const t = this.transport!;
    const rx = new Receiver(t);
    try {
      // Right after a reboot the battery reads INIT with a low, still-climbing voltage: wait for it to settle.
      let battery = parseBatteryState((await this.msp(rx, MSP.BATTERY_STATE)).payload);
      for (let i = 0; i < SETTLE_TRIES && batteryStillSettling(battery, USB_ONLY_VOLTS); i++) {
        await this.deps.sleep(SETTLE_STEP_MS);
        battery = parseBatteryState((await this.msp(rx, MSP.BATTERY_STATE)).payload);
      }
      if (battery.voltage < USB_ONLY_VOLTS) {
        await this.closeTransport();
        return { ok: false, reason: 'no-battery', message: 'ESC mode needs the battery plugged in (the ESCs need power). Take the props off, plug the battery in, then try again.' };
      }
      const reply = await this.msp(rx, MSP.SET_PASSTHROUGH);
      const escCount = reply.payload[0] ?? 0;
      this.mode = 'esc';
      this.escCount = escCount;
      return { ok: true, mode: 'esc', escCount, battery };
    } catch {
      await this.closeTransport();
      return { ok: false, reason: 'no-answer', message: "The FC didn't answer in ESC mode. Unplug USB and plug it back in, then try again." };
    } finally {
      rx.dispose();
    }
  }

  /**
   * Read every ESC's settings, like esc-configurator's "Read settings". Read-only: nothing is written.
   * Each ESC answers on its own; one that fails is reported with its error and the rest still read.
   */
  async readEscs(): Promise<Array<{ index: number; info?: EscInfo; error?: string }>> {
    if (this.mode !== 'esc' || !this.transport) throw new Error('Switch to ESC mode first.');
    const out: Array<{ index: number; info?: EscInfo; error?: string }> = [];
    const rx = new Receiver(this.transport);
    try {
      for (let i = 0; i < this.escCount; i++) {
        try {
          const init = await this.fourWay(rx, FOURWAY.DeviceInitFlash, [i], 0, 5);
          const chip = parseInitFlash(init.params);
          if (!chip.silabs) {
            out.push({ index: i, error: 'This ESC is not BLHeli_S/Bluejay (ARM chip). The app reads Bluejay ESCs only for now.' });
            continue;
          }
          const block = await this.fourWay(rx, FOURWAY.DeviceRead, [BLUEJAY_LAYOUT_SIZE], SILABS_EEPROM_OFFSET);
          out.push({ index: i, info: parseEscSettings(i, block.params) });
        } catch (e) {
          out.push({ index: i, error: `ESC ${i + 1} didn't answer: ${(e as Error).message}` });
        }
      }
    } finally {
      rx.dispose();
    }
    return out;
  }

  /**
   * Write planned settings blocks, like esc-configurator's writeSettings for SiLabs:
   * init, check the ESC still holds what we read, erase the settings page, write, read back and compare.
   * If the read-back doesn't match, the old block is written back.
   */
  async writeEscs(plans: EscWritePlan[]): Promise<Array<{ index: number; ok: boolean; error?: string; info?: EscInfo }>> {
    if (this.mode !== 'esc' || !this.transport) throw new Error('Switch to ESC mode first.');
    const out: Array<{ index: number; ok: boolean; error?: string; info?: EscInfo }> = [];
    const rx = new Receiver(this.transport);
    const same = (a: ArrayLike<number>, b: ArrayLike<number>) => a.length === b.length && Array.from(a).every((x, i) => x === b[i]);
    const page = SILABS_EEPROM_OFFSET / SILABS_PAGE_SIZE;
    try {
      for (const plan of plans) {
        const i = plan.index;
        if (plan.errors.length) {
          out.push({ index: i, ok: false, error: plan.errors.join(' ') });
          continue;
        }
        if (plan.newBytes.length !== BLUEJAY_LAYOUT_SIZE || same(plan.newBytes, plan.oldBytes)) {
          out.push({ index: i, ok: true });
          continue;
        }
        try {
          const chip = parseInitFlash((await this.fourWay(rx, FOURWAY.DeviceInitFlash, [i], 0, 5)).params);
          if (!chip.silabs) throw new Error('not a BLHeli_S/Bluejay chip');
          const now = (await this.fourWay(rx, FOURWAY.DeviceRead, [BLUEJAY_LAYOUT_SIZE], SILABS_EEPROM_OFFSET)).params;
          if (!same(now, plan.oldBytes)) {
            out.push({ index: i, ok: false, error: `ESC ${i + 1} changed since it was read. Nothing written: press Read again first.` });
            continue;
          }
          await this.fourWay(rx, FOURWAY.DevicePageErase, [page], 0);
          await this.fourWay(rx, FOURWAY.DeviceWrite, plan.newBytes, SILABS_EEPROM_OFFSET);
          const back = (await this.fourWay(rx, FOURWAY.DeviceRead, [BLUEJAY_LAYOUT_SIZE], SILABS_EEPROM_OFFSET)).params;
          if (!same(back, plan.newBytes)) {
            await this.fourWay(rx, FOURWAY.DevicePageErase, [page], 0);
            await this.fourWay(rx, FOURWAY.DeviceWrite, plan.oldBytes, SILABS_EEPROM_OFFSET);
            const restored = (await this.fourWay(rx, FOURWAY.DeviceRead, [BLUEJAY_LAYOUT_SIZE], SILABS_EEPROM_OFFSET)).params;
            out.push({
              index: i,
              ok: false,
              error: same(restored, plan.oldBytes)
                ? `ESC ${i + 1} didn't keep the new settings, so the old ones were put back.`
                : `ESC ${i + 1} didn't keep the new settings and the old ones couldn't be put back. Don't fly: restore it from the ESC backup.`,
            });
            continue;
          }
          out.push({ index: i, ok: true, info: parseEscSettings(i, back) });
        } catch (e) {
          out.push({ index: i, ok: false, error: `ESC ${i + 1}: ${(e as Error).message}. Read again to check it, and restore from the ESC backup if needed.` });
        }
      }
    } finally {
      rx.dispose();
    }
    return out;
  }

  /**
   * Flash Bluejay onto one ESC (esc-configurator's flash flow, see escflash.ts).
   * Checks the file matches this ESC's layout and chip before touching anything, then flashes with
   * brick protection and puts the ESC's settings and song back. Returns the ESC as read afterwards.
   */
  async flashEsc(index: number, image: Uint8Array, onProgress?: (p: EscFlashProgress) => void): Promise<{ info?: EscInfo; carried: string[]; reset: string[]; oldBlock: number[] }> {
    if (this.mode !== 'esc' || !this.transport) throw new Error('Switch to ESC mode first.');
    if (index < 0 || index >= this.escCount) throw new Error(`There is no ESC ${index + 1}.`);
    const rx = new Receiver(this.transport);
    try {
      const chip = parseInitFlash((await this.fourWay(rx, FOURWAY.DeviceInitFlash, [index], 0, 5)).params);
      const mcu = SILABS_MCUS[chip.signature];
      if (!chip.silabs || !mcu) throw new Error(`ESC ${index + 1} has chip 0x${chip.signature.toString(16)}, which the app can't flash (only EFM8 BB1/BB2).`);
      if (image.length !== mcu.flashSize) throw new Error('The firmware image is the wrong size for this chip.');
      const current = (await this.fourWay(rx, FOURWAY.DeviceRead, [BLUEJAY_LAYOUT_SIZE], mcu.eepromOffset)).params;
      const check = checkImage(current, image, mcu);
      if (!check.ok) throw new Error(`Nothing was written. ${check.problems.join(' ')}`);
      const { block, carried, reset } = carryOverSettings(current, image.subarray(mcu.eepromOffset, mcu.eepromOffset + BLUEJAY_LAYOUT_SIZE));
      const bus: EscBus = {
        erasePage: async (page) => {
          await this.fourWay(rx, FOURWAY.DevicePageErase, [page], 0);
        },
        write: async (address, data) => {
          await this.fourWay(rx, FOURWAY.DeviceWrite, Array.from(data), address);
        },
        read: async (address, length) => (await this.fourWay(rx, FOURWAY.DeviceRead, [length & 0xff], address)).params,
      };
      await flashSilabs(bus, mcu, image, block, current, onProgress);
      const after = (await this.fourWay(rx, FOURWAY.DeviceRead, [BLUEJAY_LAYOUT_SIZE], mcu.eepromOffset)).params;
      return { info: parseEscSettings(index, after), carried, reset, oldBlock: Array.from(current) };
    } finally {
      rx.dispose();
    }
  }

  /** One 4-way request with retries, like esc-configurator's sendMessagePromised. */
  private async fourWay(rx: Receiver, cmd: number, params: number[], address = 0, retries = 10): Promise<FourWayReply> {
    let lastErr: Error = new Error('no reply');
    for (let attempt = 0; attempt <= retries; attempt++) {
      rx.clear();
      await this.transport!.write(encodeFourWay(cmd, Uint8Array.from(params), address));
      let reply: FourWayReply | undefined;
      try {
        await rx.waitFor(() => {
          try {
            const r = decodeFourWay(rx.bytes());
            if (r.reply && r.reply.cmd === cmd) reply = r.reply;
          } catch {
            rx.clear(); // garbled reply: drop it and let the retry ask again
          }
          return !!reply;
        }, 1000, `4-way reply ${cmd}`);
      } catch (e) {
        lastErr = e as Error;
        continue;
      }
      if (reply!.ack === FOURWAY_ACK_OK) return reply!;
      lastErr = new Error(`ESC refused command 0x${cmd.toString(16)} (ack ${reply!.ack})`);
      await this.deps.sleep(100);
    }
    throw lastErr;
  }

  /**
   * Live view (Receiver bars, Modes switches) needs MSP, and leaving the CLI reboots the FC.
   * So only when nothing is unsaved. Any CLI call afterwards re-enters the CLI without a reboot.
   */
  async startLive(): Promise<void> {
    if (this.live) return;
    if (this.mode !== 'betaflight' || !this.cli) throw new Error('Connect in Betaflight mode first.');
    if (this.unsaved) throw new UnsavedChangesError('You have changes that are not saved yet. Save or discard them first: the live view restarts the FC.');
    await this.cli.exit().catch(() => undefined);
    await this.closeTransport();
    const back = await this.waitForFc();
    if (!back.ok) {
      this.mode = 'disconnected';
      throw new Error(back.message);
    }
    this.boxIds = undefined;
    this.live = true;
  }

  /** One reading for the live screens. `parts` picks what to read (rc + modes by default). */
  async liveSample(parts: LivePart[] = ['rc', 'modes']): Promise<LiveSample> {
    if (!this.live || !this.transport) throw new Error('The live view is off.');
    const rx = new Receiver(this.transport);
    const out: LiveSample = { channels: [], activeModes: [] };
    try {
      if (parts.includes('rc')) out.channels = parseRc((await this.msp(rx, MSP.RC)).payload);
      if (parts.includes('modes')) {
        if (!this.boxIds) this.boxIds = Array.from((await this.msp(rx, MSP.BOXIDS)).payload);
        out.activeModes = activeBoxIds((await this.msp(rx, MSP.STATUS)).payload, this.boxIds);
      }
      if (parts.includes('imu')) out.imu = parseRawImu((await this.msp(rx, MSP.RAW_IMU)).payload);
      if (parts.includes('attitude')) out.attitude = parseAttitude((await this.msp(rx, MSP.ATTITUDE)).payload);
      if (parts.includes('altitude')) out.altitude = parseAltitude((await this.msp(rx, MSP.ALTITUDE)).payload);
      if (parts.includes('gps')) out.gps = parseRawGps((await this.msp(rx, MSP.RAW_GPS)).payload);
      if (parts.includes('motors')) {
        out.motors = parseMotors((await this.msp(rx, MSP.MOTOR)).payload);
        out.telemetry = await this.msp(rx, MSP.MOTOR_TELEMETRY).then((f) => parseMotorTelemetry(f.payload)).catch(() => undefined);
      }
      if (parts.includes('battery')) out.battery = parseBatteryState((await this.msp(rx, MSP.BATTERY_STATE)).payload);
      return out;
    } finally {
      rx.dispose();
    }
  }

  /** Accelerometer calibration (Configurator's "Calibrate Accelerometer"): the quad must sit level and still. */
  async calibrateAcc(): Promise<void> {
    if (!this.live || !this.transport) throw new Error('Start the live view first.');
    const rx = new Receiver(this.transport);
    try {
      await this.msp(rx, MSP.ACC_CALIBRATION);
    } finally {
      rx.dispose();
    }
    await this.deps.sleep(2000); // the FC averages for about 2 s, then saves by itself
  }

  motorTestOn = false;
  /** Highest value setMotors sends in this motor test (picked when it starts). */
  motorTestMax = 1350;

  /** Start motor test: live view on and battery plugged in. Values are sent with setMotors. */
  async motorTestStart(max = 1350): Promise<BatteryState> {
    this.motorTestMax = Math.max(1000, Math.min(2000, Math.round(max)));
    if (!this.live || !this.transport) throw new Error('Start the live view first.');
    const rx = new Receiver(this.transport);
    try {
      const b = parseBatteryState((await this.msp(rx, MSP.BATTERY_STATE)).payload);
      this.motorTestOn = true;
      return b;
    } finally {
      rx.dispose();
    }
  }

  async setMotors(values: number[], motorCount = 4): Promise<void> {
    if (!this.motorTestOn || !this.live || !this.transport) throw new Error('Motor test is off.');
    const rx = new Receiver(this.transport);
    try {
      await this.msp(rx, MSP.SET_MOTOR, encodeSetMotor(clampMotorValues(values, motorCount, this.motorTestMax)));
    } finally {
      rx.dispose();
    }
  }

  /** All motors to stop. Safe to call any time. */
  async motorTestStop(): Promise<void> {
    if (!this.motorTestOn) return;
    this.motorTestOn = false;
    if (!this.live || !this.transport) return;
    const rx = new Receiver(this.transport);
    try {
      for (let i = 0; i < 3; i++) {
        const ok = await this.msp(rx, MSP.SET_MOTOR, encodeSetMotor(new Array(8).fill(MOTOR_STOP))).then(() => true, () => false);
        if (ok) break;
      }
    } finally {
      rx.dispose();
    }
  }

  /** Back to the CLI ("#"), no reboot. */
  async stopLive(): Promise<void> {
    await this.motorTestStop().catch(() => undefined);
    if (!this.live || !this.transport) return;
    this.live = false;
    this.cli = new CliSession(this.transport);
    await this.cli.enter();
  }

  private async msp(rx: Receiver, cmd: number, payload?: Uint8Array): Promise<MspFrame> {
    rx.clear();
    await this.transport!.write(encodeMspV1(cmd, payload));
    let frame: MspFrame | undefined;
    await rx.waitFor(() => {
      const r = decodeMspV1(rx.bytes());
      if (r.frame && r.frame.cmd === cmd) frame = r.frame;
      return !!frame;
    }, 2000 * (this.transport!.slowFactor ?? 1), `MSP reply ${cmd}`);
    if (frame!.error) throw new Error(`FC refused MSP command ${cmd}`);
    return frame!;
  }

  /** Leave the current mode in a way that makes the FC reboot (CLI) or release the ESCs (4-way). */
  private async rebootOut(): Promise<void> {
    if (this.mode === 'betaflight' && this.cli?.inCli) {
      await this.cli.exit().catch(() => undefined);
    } else if (this.mode === 'esc' && this.transport) {
      // Like esc-configurator: InterfaceExit gets no reply, so send it and give the FC a moment.
      await this.transport.write(encodeFourWay(FOURWAY.InterfaceExit)).catch(() => undefined);
      await this.deps.sleep(200);
    }
    this.unsaved = false;
    await this.closeTransport();
    this.mode = 'disconnected';
  }

  /** After a reboot the USB port disappears and comes back, maybe under a new COM number. */
  private async waitForFc(): Promise<{ ok: true } | Extract<ConnectResult, { ok: false }>> {
    // Bluetooth: reopen the same link (the screen reconnects it); USB may come back on a new COM number.
    const ble = this.portPath === BLE_PATH;
    const deadline = Date.now() + (this.deps.rebootTimeoutMs ?? 10000) * (ble ? 2 : 1);
    await this.deps.sleep(1500);
    let last: { ok: true } | Extract<ConnectResult, { ok: false }> = { ok: false, reason: 'no-port', message: '' };
    while (Date.now() < deadline) {
      last = await this.open(ble ? BLE_PATH : undefined);
      if (last.ok) return last;
      await this.deps.sleep(500);
    }
    return last.ok
      ? last
      : { ok: false, reason: 'replug', message: ble ? "The FC's Bluetooth didn't come back after the FC restarted. Check the battery is still in, then connect again." : "The FC didn't come back after rebooting. Unplug USB and plug it back in, then connect again." };
  }

  private async closeTransport(): Promise<void> {
    this.live = false;
    this.cli?.dispose();
    this.cli = undefined;
    if (this.transport?.isOpen()) await this.transport.close().catch(() => undefined);
    this.transport = undefined;
  }

  get port(): string | undefined {
    return this.portPath;
  }
}
