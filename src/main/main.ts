import { parseBlackboxFile } from '../core/blackbox';
import { suggestTune, wizardDefaults, WizardInput, feelNudge, FeelGoal, FEEL_GOALS } from '../core/wizard';
import { analyzeLog, viewerData, LogReport } from '../core/analysis';
import { compareFlights } from '../core/logcompare';
import { STANDARD_58_BANDS, channelsFrom, checkChannel, planChannels } from '../core/vtxplan';
import { bindingUid, checkFirmwareUpload, compareVersions } from '../core/elrs';
import { ElrsWifi } from './elrs-wifi';
import { BF45_DEFAULT_RATES, RATE_AXES, RateSet, convertToActual, maxRateWords, rateCurve, rateSummary, ratesFromDiff, ratesFromValues, ratesToValues } from '../core/rates';
import { builtinSongPresets, ESC_CONFIGURATOR_MELODIES_URL, EscInfo, mismatchedSettings, parseMelodyList, SongPreset, planEscRestore, planEscWrite, rtttlToMelody } from '../core/esc';
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { autoUpdater } from 'electron-updater';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ConnectionManager, ConnectionDeps, LivePart, Mode } from '../core/connection';
import { USB_ONLY_VOLTS } from '../core/identity';
import { PracticeFc, PracticeSnapshot } from '../core/practice';
import { noteForCommand } from '../core/journal';
import { attentionItems } from '../core/library';
import { buildTotals, checkFit } from '../core/parts';
import { buildModel, chooseParts, SLOTS } from '../core/build3d';
import { PROFILE_SETTINGS, SETTINGS } from '../core/settings';
import { ALL_TAB_SETTINGS, FEATURE_LABELS, TAB_SPECS, parseFeatures, settingValues } from '../core/tabs';
import { BoardId, MAX_IMAGE_BYTES, IMAGE_TYPES, connectionsSvg, fcDiagramSvg, fcPadGroups, freeUartsFor, liveChecks, LiveInputs, padChoices, pinoutFromConfig, plannedDevices, plannedSetup, COMMON_PARTS, kindForPart, wiringConnections } from '../core/wiring';
import { BAUDS, MODE_NAMES, PORT_GROUPS, checkAuxEdits, checkPorts, decodeOsdPos, encodeOsdPos, parseAux, parseSerial, serialLine, AuxRange, SerialPortCfg } from '../core/portsmodes';
import { PID_COLUMNS, PID_TABLE, SECTIONS, TUNING_SETTINGS, isLocked, optionsFor, propFilterSuggestion } from '../core/tuning';
import { listPorts, openPort } from './serial';
import { BLE_DEVICES, BLE_PATH, BleBridge, looksLikeFcBle } from '../core/ble';
import { Store } from './store';
import { ClaudePanel, AskInput } from './claude-panel';
import { EscFirmwareService } from './esc-flash';
import { BEEPER_LABELS, OSD_STATS, OSD_WARNINGS, ResourceLine, TIMER_PRECISIONS, TIMER_SOURCES, beeperLines, beeperStates, checkResourceEdits, parseResource } from '../core/extras';
import { ADJ_FUNCTIONS, AdjRange, LED_FUNCTIONS, LED_OVERLAYS, Led, VtxRange, checkAdjEdits, checkLedEdits, checkVtxEdits, checkVtxPowerEdits, parseAdjRange, parseColor, parseLed, parseVtxRange, parseVtxTable } from '../core/extratabs';
import { MOTOR_TEST_WATCHDOG_MS, limitToMax, motorTestProblems, parseOrder, remapMotorOrder } from '../core/motortest';
import { FirmwareService } from './firmware-flash';
import { buildBugReport, bugReportFileName } from '../core/bugreport';
import { PRESETS_BASE, Preset, PresetIndexEntry, checkPresetLines, defaultChoices, ownPresetText, parsePreset, presetLines } from '../core/presets';
import { readFile, readdir, stat } from 'node:fs/promises';
import { RadioService } from './radio';
import { COMPAT, COMPAT_LABELS, TAB_COMPAT } from '../core/compat';
import { ModelEdit, checkEdits, crossCheck, describeEdit, parseModel, applyModelEdits, remapNotes, modelView, RADIOS, BfAux, BfVtx } from '../core/edgetx';
import { parseDiff } from '../core/diff';
import os from 'node:os';
import { CatalogService, CatalogMode } from './catalog-service';
import { CATEGORY_LABELS, PART_FIELDS, PartForm, formFromPart, partFromForm, shareIssueUrl } from '../core/catalog';
import { QuadProfile, SUGGESTED_LOCKS, isProtectedAux, setQuadProfile } from '../core/quadprofile';

// ---- recent errors, for bug reports ----
const recentErrors: Array<{ at: string; where: string; message: string }> = [];
function recordError(where: string, e: unknown) {
  recentErrors.push({ at: new Date().toISOString(), where, message: String((e as Error)?.stack ?? (e as Error)?.message ?? e).slice(0, 2000) });
  if (recentErrors.length > 100) recentErrors.shift();
}
{
  const origHandle = ipcMain.handle.bind(ipcMain);
  ipcMain.handle = ((channel: string, fn: (...args: any[]) => unknown) =>
    origHandle(channel, async (...args: any[]) => {
      try {
        return await fn(...args);
      } catch (e) {
        recordError(channel, e);
        throw e;
      }
    })) as typeof ipcMain.handle;
}
process.on('uncaughtException', (e) => recordError('uncaught', e));
process.on('unhandledRejection', (e) => recordError('unhandled', e));

const store = new Store(path.join(app.getPath('documents'), 'OmniQuad Hub'), path.join(app.getAppPath(), 'catalog'));
const backupsDir = () => store.backupsDir;
// In practice mode nothing about the pretend quad goes into the journal (log analysis still does).
const journal = async (kind: Parameters<Store['addJournal']>[0]['kind'], text: string, file?: string) => {
  if (practice && kind !== 'log') return;
  await store.addJournal({ kind, text, file }).catch(() => undefined);
};

/** Bluetooth: the screen holds the GATT link; this bridge is what the connection code talks to. */
let ble: BleBridge | undefined;
let bleWriteSeq = 0;
const bleAcks = new Map<number, (err?: string) => void>();
function newBleBridge(): BleBridge {
  ble?.dropped();
  ble = new BleBridge(
    (bytes) =>
      new Promise<void>((resolve, reject) => {
        if (!win) return reject(new Error('No window.'));
        const id = ++bleWriteSeq;
        const t = setTimeout(() => { bleAcks.delete(id); reject(new Error('Bluetooth write timed out.')); }, 3000);
        bleAcks.set(id, (err) => { clearTimeout(t); if (err) reject(new Error(err)); else resolve(); });
        win.webContents.send('ble:write', id, Array.from(bytes));
      }),
    async () => { win?.webContents.send('ble:close'); },
  );
  return ble;
}
ipcMain.on('ble:data', (_e, bytes: number[]) => ble?.push(Uint8Array.from(bytes)));
ipcMain.on('ble:ack', (_e, id: number, err?: string) => bleAcks.get(id)?.(err));
ipcMain.on('ble:dropped', () => { bleUp = false; ble?.dropped(); });
/** The screen has a working GATT link (set on attach, cleared when the FC's Bluetooth drops, e.g. on reboot). */
let bleUp = false;
ipcMain.on('ble:up', () => { bleUp = true; });
ipcMain.on('ble:down', () => { bleUp = false; });
async function openBle(): Promise<BleBridge> {
  const until = Date.now() + 12000;
  while (!bleUp && Date.now() < until) await new Promise((r) => setTimeout(r, 250));
  if (!bleUp) throw new Error('Bluetooth link is not ready');
  return newBleBridge();
}
ipcMain.handle('ble:devices', () => BLE_DEVICES);

const realConn = new ConnectionManager({
  onSnapshot: (part) => store.mergeSnapshot(part as Partial<PracticeSnapshot>),
  listPorts,
  openPort: async (p) => (p === BLE_PATH ? openBle() : openPort(p)),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  now: () => new Date(),
  saveBackup: async (name, contents) => {
    await mkdir(backupsDir(), { recursive: true });
    const file = path.join(backupsDir(), name);
    await writeFile(file, contents, 'utf8');
    return file;
  },
  profileSettings: PROFILE_SETTINGS,
});

/** Practice mode: a pretend FC from the snapshot. `conn` points at it while practising. */
let practice: { fc: PracticeFc; source: string; complete: boolean; quad?: string } | undefined;
let conn: ConnectionManager = realConn;

function practiceConn(fc: PracticeFc): ConnectionManager {
  const deps: ConnectionDeps = {
    listPorts: async () => fc.listPorts(),
    openPort: async () => fc.transport(),
    sleep: async (ms) => {
      fc.tick();
      await new Promise((r) => setTimeout(r, Math.min(ms, 30)));
    },
    now: () => new Date(),
    saveBackup: async () => '',
    profileSettings: PROFILE_SETTINGS,
    rebootTimeoutMs: 2000,
  };
  return new ConnectionManager(deps);
}

ipcMain.handle('practice:start', async (_e, quad?: string) => {
  if (!practice && realConn.mode !== 'disconnected') return { ok: false, message: 'Disconnect your quad first. Practice mode never talks to the real quad.' };
  let snap = await store.practiceSnapshot();
  let quadName: string | undefined;
  if (quad) {
    const q = await store.savedQuad(quad);
    if (!q) return { ok: false, message: 'That saved quad could not be read.' };
    if (!q.snapshot?.diff && !q.snapshot?.dumpMaster) return { ok: false, message: `${q.name} was saved before the app had seen its settings. Connect it once, then save it again.` };
    snap = q.snapshot;
    quadName = q.name;
    // Practise with that quad's own locks; My quad's come back when practice stops.
    setQuadProfile(q.profile);
  }
  if (!snap) {
    const b = await store.latestBackup().catch(() => undefined);
    snap = b ? { diff: b.text, at: b.at, version: b.text.match(/^# Betaflight.*$/m)?.[0] } : {};
  }
  const fc = new PracticeFc(snap);
  practice = { fc, source: quadName ? `${quadName} (saved quad)` : fc.source, complete: fc.complete, quad };
  conn = practiceConn(fc);
  const result = await conn.connect('betaflight');
  return { ok: true, result, state: state() };
});
ipcMain.handle('practice:stop', async () => {
  if (practice) await conn.disconnect().catch(() => undefined);
  if (practice?.quad) setQuadProfile(await store.quadProfile());
  practice = undefined;
  conn = realConn;
  return state();
});
ipcMain.handle('practice:switches', (_e, aux: number[]) => {
  if (practice) practice.fc.auxValue = aux.slice(0, 4).map((v) => Math.max(900, Math.min(2100, Number(v) || 1000)));
  return practice?.fc.auxValue;
});

let win: BrowserWindow | undefined;

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 600,
    title: 'OmniQuad Hub',
    backgroundColor: '#1e1e1e',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.setMenuBarVisibility(false);
  // Web Bluetooth: Electron has no device chooser, so pick the first flight controller found (10 s scan).
  let bleScan: { cb: (id: string) => void; timer: ReturnType<typeof setTimeout> } | undefined;
  win.webContents.on('select-bluetooth-device', (event, devices, callback) => {
    event.preventDefault();
    const hit = devices.find((d) => looksLikeFcBle(d.deviceName));
    if (bleScan && bleScan.cb !== callback) { clearTimeout(bleScan.timer); bleScan = undefined; }
    if (hit) {
      if (bleScan) clearTimeout(bleScan.timer);
      bleScan = undefined;
      callback(hit.deviceId);
      return;
    }
    if (!bleScan) bleScan = { cb: callback, timer: setTimeout(() => { bleScan = undefined; callback(''); }, 10000) };
  });
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
}

const state = () => ({ mode: conn.mode, port: practice ? 'Practice' : conn.port, unsaved: conn.unsaved, identity: conn.identity, version: app.getVersion(), practice: practice ? { source: practice.source, complete: practice.complete, switches: practice.fc.auxValue, quad: practice.quad } : undefined });

ipcMain.handle('conn:state', () => state());
type AnyResult = Awaited<ReturnType<ConnectionManager['connect']>>;
async function noteResult(r: AnyResult) {
  if (r.ok && r.mode === 'betaflight') {
    await journal('connect', r.identity.summary);
    if (r.backupPath) await journal('backup', `Backup saved (diff all)`, path.basename(r.backupPath));
  } else if (r.ok && r.mode === 'esc') {
    await journal('esc', `ESC mode: found ${r.escCount} ESCs, battery ${r.battery.voltage.toFixed(2)} V`);
  } else if (!r.ok) {
    await journal('problem', r.message);
  }
}

ipcMain.handle('conn:connect', async (_e, mode: Mode, viaBluetooth?: boolean) => {
  const result = await conn.connect(mode, viaBluetooth && !practice ? BLE_PATH : undefined);
  await noteResult(result);
  return { result, state: state() };
});
ipcMain.handle('conn:switch', async (_e, mode: Mode, discardUnsaved: boolean) => {
  const result = await conn.switchMode(mode, { discardUnsaved });
  await noteResult(result);
  return { result, state: state() };
});
ipcMain.handle('conn:disconnect', async () => {
  const hadUnsaved = conn.unsaved;
  await conn.disconnect();
  await journal('disconnect', hadUnsaved ? 'Disconnected. Unsaved changes were thrown away (FC rebooted).' : 'Disconnected');
  return state();
});
ipcMain.handle('conn:run', async (_e, line: string, confirmed: boolean) => {
  const profile = conn.identity?.profile;
  const r = await conn.runCommand(line, { confirmed });
  if (r.policy.verdict !== 'deny' && r.output !== undefined) {
    const note = noteForCommand(line, profile);
    if (note) await journal(/^save\b/.test(line.trim()) ? 'save' : 'change', note);
  }
  // The practice quad "reboots" instantly after save/exit: reconnect so practice carries on.
  if (practice && conn.mode === 'disconnected') {
    await conn.connect('betaflight');
    return { ...r, output: r.output || 'Saved inside practice. The pretend quad rebooted and is connected again.', state: state() };
  }
  return { ...r, state: state() };
});

// ---- PID Tuning tab ----
ipcMain.handle('tune:layout', () => ({
  columns: PID_COLUMNS,
  table: PID_TABLE,
  sections: SECTIONS,
  meta: Object.fromEntries(
    TUNING_SETTINGS.map((n) => [n, { min: SETTINGS[n]?.min, max: SETTINGS[n]?.max, options: optionsFor(n), locked: isLocked(n), scope: SETTINGS[n]?.scope }]),
  ),
}));
ipcMain.handle('tune:read', () => conn.readTuning());
ipcMain.handle('tune:apply', async (_e, current: Record<string, string>, edited: Record<string, string>) => {
  const profile = conn.identity?.profile;
  const r = await conn.applyTuning(current, edited);
  for (const line of r.applied) {
    const note = noteForCommand(line, profile);
    if (note) await journal('change', note);
    else if (line === 'simplified_tuning apply') await journal('change', 'Recalculated PIDs and filters from the sliders, not saved yet');
  }
  return { ...r, state: state() };
});

// ---- standard Betaflight tabs ----
async function noteApplied(applied: string[]) {
  const profile = conn.identity?.profile;
  for (const line of applied) await journal('change', noteForCommand(line, profile) ?? `Ran "${line}", not saved yet`);
}
ipcMain.handle('cfg:layout', () => ({ tabs: TAB_SPECS, featureLabels: FEATURE_LABELS, modeNames: MODE_NAMES, portGroups: PORT_GROUPS, bauds: BAUDS, adjFunctions: ADJ_FUNCTIONS, ledFunctions: LED_FUNCTIONS, ledOverlays: LED_OVERLAYS, osdWarnings: OSD_WARNINGS, osdStats: OSD_STATS, timerSources: TIMER_SOURCES, timerPrecisions: TIMER_PRECISIONS, beeperLabels: BEEPER_LABELS }));
ipcMain.handle('cfg:read', async (_e, fresh: boolean) => {
  const c = await conn.readConfig(!!fresh);
  const ports = c.entries.map((e) => (e.key.startsWith('serial ') ? parseSerial(e.line) : undefined)).filter((p): p is SerialPortCfg => !!p);
  const aux = c.entries.map((e) => (e.key.startsWith('aux ') ? parseAux(e.line) : undefined)).filter((a): a is AuxRange => !!a);
  const map = c.entries.find((e) => e.key === 'map')?.value;
  const osd = Object.entries(c.values)
    .filter(([k]) => /^osd_.+_pos$/.test(k))
    .map(([k, v]) => ({ name: k, raw: Number(v), ...decodeOsdPos(Number(v)) }));
  const lines = (cmd: string) => c.entries.filter((e) => e.key.split(' ')[0] === cmd).map((e) => e.line);
  const extra = {
    vtxTable: parseVtxTable(lines('vtxtable')),
    vtxRanges: lines('vtx').map(parseVtxRange).filter((v): v is VtxRange => !!v),
    adj: lines('adjrange').map(parseAdjRange).filter((a): a is AdjRange => !!a),
    leds: lines('led').map(parseLed).filter((l): l is Led => !!l),
    beepers: beeperStates(c.entries, 'beeper'),
    beacons: beeperStates(c.entries, 'beacon'),
    resources: lines('resource').map(parseResource).filter((r): r is ResourceLine => !!r),
    colors: lines('color').map(parseColor).filter((x): x is NonNullable<ReturnType<typeof parseColor>> => !!x),
  };
  return { values: c.values, features: c.features, activeProfile: c.activeProfile, ports, aux, map, osd, extra, status: conn.identity?.status };
});
ipcMain.handle('cfg:meta', (_e, names: string[]) => conn.settingMeta(names.filter((n) => ALL_TAB_SETTINGS.includes(n) || /^osd_.+_pos$/.test(n))));
ipcMain.handle('cfg:applySettings', async (_e, edits: Record<string, string>) => {
  const r = await conn.applySettings(edits);
  await noteApplied(r.applied);
  return { ...r, state: state() };
});
ipcMain.handle('cfg:applyPorts', async (_e, ports: SerialPortCfg[]) => {
  const cur = (await conn.readConfig()).entries.filter((e) => e.key.startsWith('serial ')).map((e) => e.line.trim());
  const errs = checkPorts(ports);
  if (errs.length) return { applied: [], errors: errs, state: state() };
  const lines = ports.map(serialLine).filter((l) => !cur.includes(l));
  const r = await conn.applyConfigLines(lines);
  await noteApplied(r.applied);
  return { ...r, state: state() };
});
ipcMain.handle('cfg:applyModes', async (_e, edited: AuxRange[]) => {
  const cur = (await conn.readConfig()).entries.map((e) => parseAux(e.line)).filter((a): a is AuxRange => !!a);
  const chk = checkAuxEdits(cur, edited);
  if (chk.errors.length) return { applied: [], errors: chk.errors, state: state() };
  const r = await conn.applyConfigLines(chk.lines);
  await noteApplied(r.applied);
  return { ...r, state: state() };
});
ipcMain.handle('cfg:applyAdjustments', async (_e, edited: AdjRange[]) => {
  const cur = (await conn.readConfig()).entries.map((e) => (e.key.startsWith('adjrange ') ? parseAdjRange(e.line) : undefined)).filter((a): a is AdjRange => !!a);
  const chk = checkAdjEdits(cur, Array.isArray(edited) ? edited : []);
  if (chk.errors.length) return { applied: [], errors: chk.errors, state: state() };
  const r = await conn.applyConfigLines(chk.lines);
  await noteApplied(r.applied);
  return { ...r, state: state() };
});
ipcMain.handle('cfg:applyLeds', async (_e, edited: Led[]) => {
  const cur = (await conn.readConfig()).entries.map((e) => (e.key.startsWith('led ') ? parseLed(e.line) : undefined)).filter((a): a is Led => !!a);
  const chk = checkLedEdits(cur, Array.isArray(edited) ? edited : []);
  if (chk.errors.length) return { applied: [], errors: chk.errors, state: state() };
  const r = await conn.applyConfigLines(chk.lines);
  await noteApplied(r.applied);
  return { ...r, state: state() };
});
ipcMain.handle('cfg:applyVtx', async (_e, edited: VtxRange[], power?: { values: number[]; labels: string[] }) => {
  const c = await conn.readConfig();
  const lines = (cmd: string) => c.entries.filter((e) => e.key.split(' ')[0] === cmd).map((e) => e.line);
  const t = parseVtxTable(lines('vtxtable'));
  const cur = lines('vtx').map(parseVtxRange).filter((v): v is VtxRange => !!v);
  const out: string[] = [];
  const errors: string[] = [];
  if (power && Array.isArray(power.values) && Array.isArray(power.labels)) {
    const p = checkVtxPowerEdits(t, power.values.map(Number), power.labels.map(String));
    out.push(...p.lines);
    errors.push(...p.errors);
    // Rules are checked against the new number of levels.
    if (!p.errors.length) {
      t.powerValues = power.values.map(Number);
      t.powerLabels = power.labels.map(String);
    }
  }
  const chk = checkVtxEdits(cur, Array.isArray(edited) ? edited : [], t, isProtectedAux);
  out.push(...chk.lines);
  errors.push(...chk.errors);
  if (errors.length) return { applied: [], errors, state: state() };
  const r = await conn.applyConfigLines(out);
  await noteApplied(r.applied);
  return { ...r, state: state() };
});
ipcMain.handle('cfg:applyBeeper', async (_e, changes: { beeper?: Record<string, boolean>; beacon?: Record<string, boolean> }) => {
  const c = await conn.readConfig();
  const a = beeperLines('beeper', beeperStates(c.entries, 'beeper'), changes?.beeper ?? {});
  const b = beeperLines('beacon', beeperStates(c.entries, 'beacon'), changes?.beacon ?? {});
  const errors = [...a.errors, ...b.errors];
  if (errors.length) return { applied: [], errors, state: state() };
  const r = await conn.applyConfigLines([...a.lines, ...b.lines]);
  await noteApplied(r.applied);
  return { ...r, state: state() };
});
ipcMain.handle('cfg:applyResources', async (_e, edited: ResourceLine[]) => {
  const c = await conn.readConfig();
  const cur = c.entries.filter((e) => e.key.startsWith('resource ')).map((e) => parseResource(e.line)).filter((r): r is ResourceLine => !!r);
  const chk = checkResourceEdits(cur, Array.isArray(edited) ? edited : []);
  if (chk.errors.length) return { applied: [], errors: chk.errors, state: state() };
  if (!chk.lines.length) return { applied: [], errors: [], state: state() };
  const backup = await conn.backupBefore('resource-change');
  const r = await conn.applyConfigLines(chk.lines);
  await noteApplied(r.applied);
  return { ...r, backup, state: state() };
});
ipcMain.handle('cfg:vtxInfo', async () => (await conn.runCommand('vtx_info')).output ?? '');
ipcMain.handle('cfg:applyFeatures', async (_e, changes: Record<string, boolean>) => {
  const lines = Object.entries(changes).filter(([n]) => /^[A-Z0-9_]+$/.test(n)).map(([n, on]) => `feature ${on ? '' : '-'}${n}`);
  const r = await conn.applyConfigLines(lines);
  await noteApplied(r.applied);
  return { ...r, state: state() };
});
ipcMain.handle('cfg:applyMap', async (_e, map: string) => {
  if (!/^[AETR1-4]{8}$/.test(map) || new Set(map).size !== 8) return { applied: [], errors: ['Channel map must be 8 letters like AETR1234.'], state: state() };
  const r = await conn.applyConfigLines([`map ${map}`]);
  await noteApplied(r.applied);
  return { ...r, state: state() };
});
ipcMain.handle('cfg:applyOsd', async (_e, items: Array<{ name: string; x: number; y: number; visible: boolean }>) => {
  const vals = (await conn.readConfig()).values;
  const edits: Record<string, string> = {};
  for (const it of items) {
    if (!/^osd_[a-z0-9_]+_pos$/.test(it.name) || vals[it.name] === undefined) continue;
    const x = Math.max(0, Math.min(59, Math.round(Number(it.x))));
    const y = Math.max(0, Math.min(19, Math.round(Number(it.y))));
    const v = encodeOsdPos(x, y, !!it.visible, Number(vals[it.name]));
    if (String(v) !== vals[it.name]) edits[it.name] = String(v);
  }
  const r = await conn.applySettings(edits);
  await noteApplied(r.applied);
  return { ...r, state: state() };
});
ipcMain.handle('live:start', async () => {
  try {
    await conn.startLive();
    return { ok: true, state: state() };
  } catch (e) {
    return { ok: false, message: (e as Error).message, state: state() };
  }
});
const LIVE_PARTS: LivePart[] = ['rc', 'modes', 'imu', 'attitude', 'altitude', 'gps', 'motors', 'battery'];
ipcMain.handle('live:sample', (_e, parts?: string[]) => conn.liveSample(Array.isArray(parts) ? (parts.filter((p) => (LIVE_PARTS as string[]).includes(p)) as LivePart[]) : undefined));
ipcMain.handle('live:stop', async () => {
  stopMotorWatchdog();
  await conn.stopLive();
});
ipcMain.handle('live:calibrateAcc', async () => {
  await conn.calibrateAcc();
  await journal('change', 'Accelerometer calibrated (the FC saves it by itself)');
  return true;
});

// ---- Motor test (safety locks: props-off tick, battery in, capped throttle, watchdog) ----
let motorLastSent = 0;
let motorWatchdog: NodeJS.Timeout | undefined;
function stopMotorWatchdog() {
  if (motorWatchdog) clearInterval(motorWatchdog);
  motorWatchdog = undefined;
}
async function motorStop() {
  stopMotorWatchdog();
  await conn.motorTestStop().catch(() => undefined);
}
ipcMain.handle('motor:start', async (_e, propsOff: boolean, limitPct?: number) => {
  const max = limitToMax(Number(limitPct ?? 35));
  const b = await conn.motorTestStart(max);
  const problems = motorTestProblems({ propsOff: !!propsOff, voltage: b.voltage, cellCount: b.cellCount, usbOnlyVolts: USB_ONLY_VOLTS, practice: !!practice });
  if (problems.length) {
    await conn.motorTestStop();
    return { ok: false, problems, battery: b };
  }
  motorLastSent = Date.now();
  stopMotorWatchdog();
  motorWatchdog = setInterval(() => {
    if (Date.now() - motorLastSent > MOTOR_TEST_WATCHDOG_MS) void motorStop();
  }, 150);
  await journal('change', `Motor test started (props off ticked, limit ${(max - 1000) / 10} %)`);
  return { ok: true, problems: [], battery: b, max };
});
ipcMain.handle('motor:set', async (_e, values: number[]) => {
  if (!conn.motorTestOn) return false;
  motorLastSent = Date.now();
  await conn.setMotors(Array.isArray(values) ? values.map(Number) : []);
  return true;
});
ipcMain.handle('motor:stop', () => motorStop());
/** Motor order wizard result: backup, then set motor_output_reordering (not saved until Save). */
ipcMain.handle('motor:applyOrder', async (_e, seen: number[]) => {
  await motorStop();
  const c = await conn.readConfig();
  const r = remapMotorOrder(parseOrder(c.values.motor_output_reordering), Array.isArray(seen) ? seen.map(Number) : []);
  if (!r.order) return { applied: [], errors: [r.error ?? 'Wizard result looks wrong.'], state: state() };
  const value = r.order.join(',');
  if (value === c.values.motor_output_reordering) return { applied: [], errors: [], same: true, state: state() };
  const backup = await conn.backupBefore('motor-order');
  const a = await conn.applySettings({ motor_output_reordering: value });
  await noteApplied(a.applied);
  return { ...a, backup, value, state: state() };
});
ipcMain.handle('esc:checkMelody', (_e, rtttl: string) => {
  const r = rtttlToMelody(String(rtttl ?? ''));
  return { ok: r.ok, used: r.used, noteCount: r.noteCount, errors: r.errors };
});
/** Ready-made songs: ESC Configurator's list (refreshed at most daily, cached for offline), then our own few. */
let songCache: { at: number; list: SongPreset[]; note: string } | undefined;
ipcMain.handle('esc:presets', async () => {
  const own = builtinSongPresets();
  if (songCache && Date.now() - songCache.at < 24 * 3600 * 1000) return { presets: [...songCache.list, ...own], note: songCache.note };
  const file = path.join(app.getPath('documents'), 'OmniQuad Hub', 'esc-songs.json');
  try {
    const r = await fetch(ESC_CONFIGURATOR_MELODIES_URL, { signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const text = await r.text();
    const list = parseMelodyList(text);
    await mkdir(path.dirname(file), { recursive: true }).catch(() => undefined);
    await writeFile(file, text, 'utf8').catch(() => undefined);
    songCache = { at: Date.now(), list, note: `ESC Configurator's song list (${list.length} songs), checked today.` };
  } catch (e) {
    try {
      const list = parseMelodyList(await readFile(file, 'utf8'));
      songCache = { at: Date.now(), list, note: `ESC Configurator's song list (${list.length} songs) from the copy saved last time; couldn't check online (${(e as Error).message}).` };
    } catch {
      return { presets: own, note: `Couldn't reach ESC Configurator's song list (${(e as Error).message}), so only the app's own songs are shown. Try again when online.` };
    }
  }
  return { presets: [...songCache.list, ...own], note: songCache.note };
});
let lastEscs: EscInfo[] = [];
type EscEdit = { index: number; settings: Record<string, number>; song?: string };
const planAll = (edits: EscEdit[]) =>
  edits.map((e) => {
    const info = lastEscs.find((x) => x.index === e.index);
    return info ? planEscWrite(info, e.settings ?? {}, e.song) : { index: e.index, oldBytes: [], newBytes: [], changes: [], errors: [`ESC ${e.index + 1} hasn't been read yet.`] };
  });
ipcMain.handle('esc:plan', (_e, edits: EscEdit[]) => {
  const plans = planAll(edits);
  return { changes: plans.flatMap((p) => p.changes), errors: plans.flatMap((p) => p.errors) };
});
ipcMain.handle('esc:write', async (_e, edits: EscEdit[]) => {
  const plans = planAll(edits);
  const errors = plans.flatMap((p) => p.errors);
  if (errors.length) return { ok: false, errors, results: [] };
  const todo = plans.filter((p) => p.changes.length);
  if (!todo.length) return { ok: true, errors: [], results: [], message: 'Nothing to change.' };
  // Backup of every ESC as read, before touching anything.
  const backup = practice ? 'practice' : await store.saveEscBackup(new Date(), lastEscs.map((x) => ({ index: x.index, raw: x.raw, firmware: x.firmware, version: x.version, layout: x.layout })));
  const results = await conn.writeEscs(todo);
  for (const r of results) {
    if (r.info) lastEscs = lastEscs.map((x) => (x.index === r.index ? r.info! : x));
  }
  const changed = todo.filter((p) => results.find((r) => r.index === p.index)?.ok).flatMap((p) => p.changes);
  await journal('esc', `ESC settings written: ${changed.join('; ') || 'none'}${results.some((r) => !r.ok) ? ' (some failed)' : ''}`, path.basename(backup));
  return { ok: results.every((r) => r.ok), errors: results.filter((r) => !r.ok).map((r) => r.error ?? `ESC ${r.index + 1} failed`), results, backup, escs: lastEscs, mismatches: mismatchedSettings(lastEscs) };
});
ipcMain.handle('esc:backups', () => store.listEscBackups());
const restorePlans = async (name: string, keepDirection = true) => {
  const b = await store.readEscBackup(String(name));
  return lastEscs.map((info) => {
    const saved = b.escs.find((x) => x.index === info.index);
    return saved ? planEscRestore(info, saved, { keepDirection }) : { index: info.index, oldBytes: info.raw, newBytes: info.raw, changes: [], errors: [`ESC ${info.index + 1} isn't in that backup.`] };
  });
};
ipcMain.handle('esc:restorePlan', async (_e, name: string, keepDirection = true) => {
  if (!lastEscs.length) throw new Error('Read the ESCs first.');
  const plans = await restorePlans(name, keepDirection !== false);
  return { changes: plans.flatMap((p) => p.changes), errors: plans.flatMap((p) => p.errors) };
});
ipcMain.handle('esc:restore', async (_e, name: string, keepDirection = true) => {
  if (!lastEscs.length) throw new Error('Read the ESCs first.');
  const plans = await restorePlans(name, keepDirection !== false);
  const errors = plans.flatMap((p) => p.errors);
  if (errors.length) return { ok: false, errors, results: [] };
  const todo = plans.filter((p) => p.changes.length);
  if (!todo.length) return { ok: true, errors: [], results: [], message: 'The ESCs already match that backup.', escs: lastEscs, mismatches: mismatchedSettings(lastEscs) };
  const backup = practice ? 'practice' : await store.saveEscBackup(new Date(), lastEscs.map((x) => ({ index: x.index, raw: x.raw, firmware: x.firmware, version: x.version, layout: x.layout })));
  const results = await conn.writeEscs(todo);
  for (const r of results) if (r.info) lastEscs = lastEscs.map((x) => (x.index === r.index ? r.info! : x));
  await journal('esc', `ESC settings restored from ${name}${results.some((r) => !r.ok) ? ' (some failed)' : ''}`, path.basename(backup));
  return { ok: results.every((r) => r.ok), errors: results.filter((r) => !r.ok).map((r) => r.error ?? `ESC ${r.index + 1} failed`), results, backup, escs: lastEscs, mismatches: mismatchedSettings(lastEscs) };
});
ipcMain.handle('esc:read', async () => {
  const escs = await conn.readEscs();
  lastEscs = escs.flatMap((e) => (e.info ? [e.info] : []));
  if (!practice && lastEscs.length) store.mergeSnapshot({ escRaw: lastEscs.map((x) => x.raw) });
  const infos = escs.flatMap((e) => (e.info ? [e.info] : []));
  const fw = infos[0] ? `${infos[0].firmware} ${infos[0].version ?? ''}`.trim() : 'unknown firmware';
  await journal('esc', `Read ${infos.length} of ${escs.length} ESCs (${fw})`);
  return { escs, mismatches: mismatchedSettings(infos) };
});
// ---- ESC firmware (Bluejay flasher) ----
const escFw = new EscFirmwareService(app.getVersion());
const escFwInfo = () => (escFw.firmware ? { name: escFw.firmware.name, source: escFw.firmware.source } : undefined);
ipcMain.handle('escfw:releases', () => escFw.releases());
ipcMain.handle('escfw:download', async (_e, tag: string, pwm: number) => {
  const layout = lastEscs[0]?.layout;
  if (!layout) throw new Error('Read the ESCs first, so the app knows their layout.');
  await escFw.download(String(tag), layout, Number(pwm) || 24);
  return escFwInfo();
});
ipcMain.handle('escfw:loadFile', async () => {
  if (!win) return undefined;
  const pick = await dialog.showOpenDialog(win, { title: 'Pick a Bluejay .hex file', filters: [{ name: 'ESC firmware', extensions: ['hex'] }], properties: ['openFile'] });
  if (pick.canceled || !pick.filePaths[0]) return undefined;
  await escFw.loadFile(pick.filePaths[0]);
  return escFwInfo();
});
ipcMain.handle('escfw:flash', async (_e, indexes: number[]) => {
  if (practice) throw new Error("Practice mode can't flash ESCs. Stop practice and connect the real quad.");
  if (!escFw.firmware) throw new Error('Load ESC firmware first.');
  if (escFw.busy) throw new Error('Already flashing.');
  const list = (Array.isArray(indexes) ? indexes : []).map(Number).filter((i) => lastEscs.some((x) => x.index === i));
  if (!list.length) throw new Error('Read the ESCs first, then pick which ones to flash.');
  escFw.busy = true;
  try {
    const backup = await store.saveEscBackup(new Date(), lastEscs.map((x) => ({ index: x.index, raw: x.raw, firmware: x.firmware, version: x.version, layout: x.layout })));
    const results: Array<{ index: number; ok: boolean; error?: string; carried?: string[]; reset?: string[] }> = [];
    for (const i of list) {
      try {
        const r = await conn.flashEsc(i, escFw.firmware.image, (p) => win?.webContents.send('escfw:progress', { esc: i, ...p }));
        if (r.info) lastEscs = lastEscs.map((x) => (x.index === i ? r.info! : x));
        results.push({ index: i, ok: true, carried: r.carried, reset: r.reset });
      } catch (e) {
        results.push({ index: i, ok: false, error: `ESC ${i + 1}: ${(e as Error).message}` });
        break; // stop at the first problem, so only one ESC can be left half-flashed
      }
    }
    const done = results.filter((r) => r.ok).map((r) => r.index + 1);
    await journal('esc', `ESC firmware ${escFw.firmware.name} flashed to ESC ${done.join(', ') || 'none'}${results.some((r) => !r.ok) ? ' (stopped on a problem)' : ''}`, path.basename(backup));
    return { ok: results.every((r) => r.ok) && results.length === list.length, results, backup, escs: lastEscs, mismatches: mismatchedSettings(lastEscs) };
  } finally {
    escFw.busy = false;
  }
});
ipcMain.handle('cfg:sdInfo', async () => (await conn.runCommand('sd_info')).output ?? '');

// ---- library: backups, logs, journal, parts ----
ipcMain.handle('lib:backups', () => store.listBackups());
ipcMain.handle('lib:readBackup', (_e, name: string) => store.readBackup(name));
ipcMain.handle('lib:restoreBackup', async (_e, name: string) => {
  try {
    const text = await store.readBackup(String(name));
    const r = await conn.restoreFullBackup(text);
    await journal('change', `Restored backup ${name} (${r.applied} lines, not saved yet)${r.errors.length ? `, ${r.errors.length} lines refused` : ''}`, path.basename(r.backupPath || ''));
    return { ok: !r.errors.length, ...r, state: state() };
  } catch (e) {
    return { ok: false, applied: 0, skipped: [], errors: [], kept: [], message: (e as Error).message, state: state() };
  }
});
// ---- radio (EdgeTX over USB Storage) ----
const radio = new RadioService(path.join(app.getPath('documents'), 'OmniQuad Hub', 'radio-backups'));
const radioState = () => (radio.conn ? { connected: true, root: radio.conn.root, radio: radio.conn.radio, models: radio.conn.models } : { connected: false });
ipcMain.handle('app:compat', () => ({ groups: COMPAT, labels: COMPAT_LABELS, tabs: TAB_COMPAT }));
ipcMain.handle('radio:state', () => radioState());
ipcMain.handle('radio:list', () => RADIOS);
ipcMain.handle('radio:connect', async (_e, pickFolder: boolean) => {
  try {
    let root: string | undefined;
    if (pickFolder) {
      const pick = await dialog.showOpenDialog(win!, { title: "Pick the radio's SD card drive", properties: ['openDirectory'] });
      if (pick.canceled || !pick.filePaths[0]) return { ok: false, message: '', state: radioState() };
      root = pick.filePaths[0];
    }
    const c = await radio.connect(root);
    await store.addJournal({ kind: 'connect', text: `Radio connected: ${c.radio.boardName}${c.radio.semver ? ` (EdgeTX ${c.radio.semver})` : ''}, ${c.models.length} models` }).catch(() => undefined);
    return { ok: true, state: radioState() };
  } catch (e) {
    return { ok: false, message: (e as Error).message, state: radioState() };
  }
});
ipcMain.handle('radio:disconnect', () => {
  radio.disconnect();
  return radioState();
});
ipcMain.handle('radio:model', async (_e, file: string, links: { aux: BfAux[]; vtx: BfVtx[] }) => {
  const { text, model } = await radio.readModel(String(file));
  return { text, view: modelView(model, radio.conn?.radio, links?.aux ?? [], links?.vtx ?? [], MODE_NAMES) };
});
/** Betaflight modes for the cross-check: from the connected quad, else the newest backup. */
ipcMain.handle('radio:fcLinks', async () => {
  let entries: Array<{ key: string; line: string }> | undefined;
  let source = 'none';
  if (conn.mode === 'betaflight') {
    try {
      entries = (await conn.readConfig()).entries;
      source = practice ? 'practice quad' : 'your quad (live)';
    } catch {
      /* fall back */
    }
  }
  if (!entries) {
    const b = await store.latestBackup().catch(() => undefined);
    if (b) {
      entries = parseDiff(b.text).entries;
      source = `your last backup (${b.name})`;
    }
  }
  const aux: BfAux[] = (entries ?? []).map((e) => (e.key.startsWith('aux ') ? parseAux(e.line) : undefined)).filter((a): a is AuxRange => !!a).map((a) => ({ modeId: a.modeId, channel: a.channel, start: a.start, end: a.end }));
  const vtx: BfVtx[] = (entries ?? []).map((e) => (e.key.split(' ')[0] === 'vtx' ? parseVtxRange(e.line) : undefined)).filter((v): v is VtxRange => !!v).map((v) => ({ auxChannel: v.auxChannel, start: v.start, end: v.end, power: v.power }));
  return { source, aux, vtx, modeNames: MODE_NAMES };
});
ipcMain.handle('radio:preview', async (_e, file: string, edits: ModelEdit[], links: { aux: BfAux[]; vtx: BfVtx[] }, unlockSticks?: boolean) => {
  const { text, model } = await radio.readModel(String(file));
  const chk = checkEdits(model, edits, { unlockSticks: unlockSticks === true });
  const lines = edits.map((x) => describeEdit(x, model, radio.conn?.radio));
  if (chk.errors.length) return { ...chk, lines, notes: [], problems: [] };
  const after = parseModel(applyModelEdits(text, edits));
  const r = radio.conn?.radio;
  const before = crossCheck(model, r, links.aux, links.vtx, MODE_NAMES);
  const now = crossCheck(after, r, links.aux, links.vtx, MODE_NAMES);
  return { ...chk, lines, notes: remapNotes(before, now), problems: now.problems };
});
ipcMain.handle('radio:write', async (_e, file: string, edits: ModelEdit[], expected: string, unlockSticks?: boolean) => {
  const r = await radio.writeModel(String(file), edits, String(expected), { unlockSticks: unlockSticks === true });
  const lines = edits.map((x) => describeEdit(x, parseModel(String(expected)), radio.conn?.radio));
  await store.addJournal({ kind: 'change', text: `Radio model ${file}: ${lines.join('; ')} (backup ${path.basename(r.backup)})` }).catch(() => undefined);
  return { backup: path.basename(r.backup), text: r.text };
});
ipcMain.handle('radio:backups', () => radio.listBackups());
ipcMain.handle('radio:restore', async (_e, file: string, backup: string) => {
  const before = await radio.restoreModel(String(file), String(backup));
  await store.addJournal({ kind: 'change', text: `Radio model ${file}: put back ${backup} (current file saved as ${path.basename(before)})` }).catch(() => undefined);
  return { before: path.basename(before) };
});
ipcMain.handle('radio:openBackups', async () => {
  const dir = path.join(app.getPath('documents'), 'OmniQuad Hub', 'radio-backups');
  await mkdir(dir, { recursive: true });
  await shell.openPath(dir);
});
// ---- ExpressLRS tab: binding phrase check, receiver over WiFi, firmware update ----
const elrs = new ElrsWifi(`OmniQuad-Hub/${app.getVersion()}`);
ipcMain.handle('elrs:uid', (_e, phrase: string) => bindingUid(String(phrase ?? '')));
ipcMain.handle('elrs:probe', async (_e, host: string) => {
  const device = await elrs.probe(String(host ?? ''));
  const latest = await elrs.latestRelease();
  const file = elrs.fileInfo();
  return {
    device,
    latest,
    behind: latest.version && device.version ? compareVersions(device.version, latest.version) < 0 : undefined,
    fileCheck: file ? checkFirmwareUpload(file, device) : undefined,
  };
});
ipcMain.handle('elrs:pickFile', async () => {
  if (!win) return undefined;
  const pick = await dialog.showOpenDialog(win, { title: 'Pick ExpressLRS firmware (.bin or .bin.gz)', filters: [{ name: 'ExpressLRS firmware', extensions: ['bin', 'gz'] }], properties: ['openFile'] });
  if (pick.canceled || !pick.filePaths[0]) return elrs.fileInfo();
  return elrs.loadFile(pick.filePaths[0]);
});
ipcMain.handle('elrs:clearFile', () => elrs.clearFile());
ipcMain.handle('elrs:flash', async (_e, host: string) => {
  const r = await elrs.flash(String(host ?? ''));
  await journal(r.status === 'ok' ? 'change' : 'problem', `ExpressLRS firmware ${elrs.fileInfo()?.name ?? ''} to ${r.device.productName ?? r.device.target} (was ${r.device.version}): ${r.status}`);
  if (r.status === 'ok') elrs.clearFile();
  return r;
});
ipcMain.handle('radio:openElrs', () => shell.openExternal('http://10.0.0.1/'));

ipcMain.handle('lib:compare', (_e, older: string, newer: string) => store.compareBackups(older, newer));
ipcMain.handle('lib:logs', () => store.listLogs());
ipcMain.handle('tune:propFilter', async (_e, blades?: number) => {
  const prop = (await store.parts()).parts.find((p) => p.owned && p.category === 'prop');
  const fromParts = typeof prop?.specs?.blades === 'number' ? (prop.specs.blades as number) : undefined;
  const b = Number(blades ?? fromParts ?? 2);
  return { prop: prop ? `${prop.brand} ${prop.model}` : undefined, fromParts, suggestion: propFilterSuggestion(b) };
});
// ---- Rates graph: curves for the current rates and something to compare them with ----
function ratesView(set: RateSet, label: string) {
  return {
    label,
    type: set.type,
    values: ratesToValues(set),
    axes: RATE_AXES.map((axis) => {
      const sum = rateSummary(set, axis);
      return { axis, curve: rateCurve(set, axis, 51).map((p) => Math.round(p.dps)), ...sum, words: maxRateWords(sum.maxDps) };
    }),
  };
}
ipcMain.handle('rates:sources', async () => {
  const out: Array<{ id: string; label: string }> = [{ id: 'defaults', label: 'Betaflight 4.5 defaults' }];
  for (const q of await store.savedQuads().catch(() => [])) if (q.hasSnapshot) out.push({ id: `quad:${q.slug}`, label: `Saved quad: ${q.name}` });
  for (const b of (await store.listBackups().catch(() => [])).slice(0, 40)) out.push({ id: `backup:${b.name}`, label: `Backup: ${b.name}` });
  return out;
});
ipcMain.handle('rates:info', async (_e, current: Record<string, string>, compareId?: string) => {
  const cur = ratesFromValues(current ?? {});
  let cmp: RateSet | undefined;
  let cmpLabel = '';
  let cmpNote: string | undefined;
  const id = String(compareId ?? '');
  if (id === 'defaults') {
    cmp = BF45_DEFAULT_RATES;
    cmpLabel = 'Betaflight 4.5 defaults';
  } else if (id.startsWith('backup:')) {
    const name = id.slice(7);
    const r = ratesFromDiff(await store.readBackup(name));
    if (r) { cmp = r.set; cmpLabel = name; if (r.rateprofile) cmpNote = `Rate profile ${r.rateprofile} from this backup.`; }
    else cmpNote = 'That backup has no rates in it.';
  } else if (id.startsWith('quad:')) {
    const q = await store.savedQuad(id.slice(5));
    const r = q?.snapshot?.diff ? ratesFromDiff(q.snapshot.diff) : undefined;
    if (r && q) { cmp = r.set; cmpLabel = q.name; }
    else cmpNote = 'That saved quad has no settings snapshot yet.';
  }
  return {
    current: ratesView(cur, 'Your quad now'),
    compare: cmp ? ratesView(cmp, cmpLabel) : undefined,
    compareNote: cmpNote,
    asActual: cur.type === 'ACTUAL' ? undefined : ratesView(convertToActual(cur), 'Same feel as ACTUAL rates'),
  };
});
ipcMain.handle('vtx:plan', (_e, bands: Array<{ letter: string; number?: number; freqs: number[] }> | undefined, opt: { pilots: number; taken?: number[]; preferIsm?: boolean; mine?: number }) => {
  const usable = Array.isArray(bands) && bands.some((b) => b.freqs?.some((f) => f > 0));
  const channels = channelsFrom(usable ? bands! : STANDARD_58_BANDS);
  const plan = planChannels(channels, opt ?? { pilots: 2 });
  return { ...plan, standard: !usable, mine: opt?.mine ? checkChannel(opt.mine, opt.taken ?? []) : undefined };
});
ipcMain.handle('wizard:defaults', async () => wizardDefaults((await store.parts()).parts));
ipcMain.handle('feel:goals', () => FEEL_GOALS);
ipcMain.handle('feel:nudge', (_e, goal: FeelGoal, current: Record<string, string>) => feelNudge(goal, current));
ipcMain.handle('wizard:suggest', (_e, input: WizardInput) => suggestTune(input));
const reportCache = new Map<string, LogReport[]>();
async function logReports(name: string): Promise<LogReport[]> {
  const hit = reportCache.get(name);
  if (hit) return hit;
  const buf = await store.readLog(name);
  const logs = parseBlackboxFile(new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength));
  if (!logs.length) throw new Error("This file doesn't contain a Betaflight blackbox log.");
  const reports = logs.filter((l) => l.frames.length > 1000).map((l) => analyzeLog(l, logs.length > 1 ? `${name} (part ${l.index + 1})` : name));
  if (!reports.length) throw new Error('The log is too short to analyze (under a second of flight).');
  reportCache.set(name, reports);
  await journal('log', `Analyzed ${name}: ${reports.map((r) => `${r.flyingS}s flying`).join(', ')}`, name);
  return reports;
}
ipcMain.handle('logs:analyze', (_e, name: string) => logReports(String(name)));
ipcMain.handle('logs:compare', async (_e, names: string[]) => {
  const picked: LogReport[] = [];
  const skipped: string[] = [];
  for (const name of (Array.isArray(names) ? names : []).slice(0, 6)) {
    try {
      const reps = await logReports(String(name));
      // the longest flight in each file
      picked.push(reps.reduce((a, x) => (x.flyingS > a.flyingS ? x : a)));
    } catch (e) {
      skipped.push(`${name}: ${String((e as Error)?.message ?? e)}`);
    }
  }
  return { ...compareFlights(picked), skipped };
});
ipcMain.handle('logs:viewer', async (_e, name: string, part: number) => {
  const buf = await store.readLog(String(name));
  const logs = parseBlackboxFile(new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength)).filter((l) => l.frames.length > 1000);
  const log = logs[Number(part) || 0];
  if (!log) throw new Error('That flight is not in the log.');
  return viewerData(log);
});
ipcMain.handle('lib:journal', () => store.journal());
// ---- Presets tab ----
const presetsRoot = () => path.join(app.getPath('documents'), 'OmniQuad Hub');
const SAFE_PRESET_PATH = /^presets\/[\w.\/-]+\.txt$/;
async function fetchText(url: string): Promise<string> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Couldn't download the preset (${r.status}).`);
  return r.text();
}
ipcMain.handle('presets:index', async () => {
  const cacheFile = path.join(presetsRoot(), 'presets-cache', 'index.json');
  try {
    const st = await stat(cacheFile);
    if (Date.now() - st.mtimeMs < 24 * 3600 * 1000) return { presets: JSON.parse(await readFile(cacheFile, 'utf8')).presets as PresetIndexEntry[], cached: true };
  } catch {
    // no cache yet
  }
  try {
    const text = await fetchText(PRESETS_BASE + 'index.json');
    await mkdir(path.dirname(cacheFile), { recursive: true });
    await writeFile(cacheFile, text, 'utf8');
    return { presets: JSON.parse(text).presets as PresetIndexEntry[], cached: false };
  } catch (e) {
    try {
      return { presets: JSON.parse(await readFile(cacheFile, 'utf8')).presets as PresetIndexEntry[], cached: true, offline: true };
    } catch {
      throw new Error(`Couldn't reach the Betaflight presets list. Check the internet connection. (${(e as Error).message})`);
    }
  }
});
ipcMain.handle('presets:load', async (_e, fullPath: string) => {
  if (!SAFE_PRESET_PATH.test(fullPath) || fullPath.includes('..')) throw new Error('Bad preset path.');
  const text = await fetchText(PRESETS_BASE + fullPath);
  const preset = parsePreset(text);
  const includeTexts: Record<string, string> = {};
  const todo = [...preset.includes];
  while (todo.length && Object.keys(includeTexts).length < 8) {
    const inc = todo.shift()!;
    if (!SAFE_PRESET_PATH.test(inc) || inc.includes('..') || includeTexts[inc]) continue;
    includeTexts[inc] = await fetchText(PRESETS_BASE + inc);
    todo.push(...parsePreset(includeTexts[inc]).includes);
  }
  lastPreset = { preset, includeTexts };
  return { preset, path: fullPath, chosen: [...defaultChoices(preset)] };
});
let lastPreset: { preset: Preset; includeTexts: Record<string, string> } | undefined;
ipcMain.handle('presets:loadMine', async (_e, name: string) => {
  if (!/^[\w .-]+\.txt$/.test(name)) throw new Error('Bad preset name.');
  const preset = parsePreset(await readFile(path.join(minePresetsDir(), name), 'utf8'));
  lastPreset = { preset, includeTexts: {} };
  return { preset, path: name, chosen: [...defaultChoices(preset)] };
});
ipcMain.handle('presets:preview', (_e, chosen: number[]) => {
  if (!lastPreset) return { lines: [], checks: [] };
  const lines = presetLines(lastPreset.preset, new Set(chosen), lastPreset.includeTexts);
  return { lines, checks: checkPresetLines(lines, { activeProfile: conn.identity?.profile ?? 0, profileSettings: PROFILE_SETTINGS, readOnly: false }) };
});
ipcMain.handle('presets:check', (_e, lines: string[]) =>
  checkPresetLines(lines, { activeProfile: conn.identity?.profile ?? -1, profileSettings: PROFILE_SETTINGS, readOnly: conn.identity?.readOnly ?? true }),
);
ipcMain.handle('presets:apply', async (_e, title: string, lines: string[], allowWiring?: boolean) => {
  const r = await conn.applyPresetLines(lines, { allowWiring: allowWiring === true });
  if (r.applied.length) await journal('change', `Applied preset "${title}" (${r.applied.length} lines, not saved yet${r.skipped.length ? `, ${r.skipped.length} skipped` : ''})`);
  return { ...r, state: state() };
});
const minePresetsDir = () => path.join(presetsRoot(), 'presets');
ipcMain.handle('presets:mine', async () => {
  try {
    const names = (await readdir(minePresetsDir())).filter((n) => n.endsWith('.txt'));
    return Promise.all(names.map(async (name) => ({ name, preset: parsePreset(await readFile(path.join(minePresetsDir(), name), 'utf8')) })));
  } catch {
    return [];
  }
});
ipcMain.handle('presets:saveMine', async (_e, title: string, description: string, lines: string[]) => {
  const safe = (title.trim() || 'My preset').replace(/[^\w .-]+/g, '').slice(0, 60) || 'My preset';
  await mkdir(minePresetsDir(), { recursive: true });
  const file = path.join(minePresetsDir(), `${safe}.txt`);
  await writeFile(file, ownPresetText(title, description, lines, (await store.quadProfile()).name), 'utf8');
  return { name: path.basename(file) };
});
// ---- Claude panel (the user's own API key; Claude only suggests, never changes settings) ----
const claude = new ClaudePanel(store, (ch, payload) => win?.webContents.send(ch, payload));
ipcMain.handle('claude:status', () => claude.status());
ipcMain.handle('claude:setEnabled', (_e, on: boolean) => claude.setEnabled(on === true));
ipcMain.handle('claude:setKey', (_e, key: string) => claude.setKey(String(key ?? '')));
ipcMain.handle('claude:clearKey', () => claude.clearKey());
ipcMain.handle('claude:setCap', (_e, usd: number) => claude.setCap(Number(usd)));
ipcMain.handle('claude:reset', () => claude.reset());
ipcMain.handle('claude:stop', () => claude.stop());
ipcMain.handle('claude:ask', (_e, input: AskInput) =>
  claude.ask({ question: String(input?.question ?? '').slice(0, 4000), tab: String(input?.tab ?? '').slice(0, 60), screen: String(input?.screen ?? '') }),
);
ipcMain.handle('claude:addPart', async (_e, id: string) => {
  const part = await claude.addPart(String(id));
  journal('log', `Added ${part.brand} ${part.model} to my parts list (from the Claude panel)`);
  return part;
});
// ---- Firmware tab (Betaflight flasher) ----
const fw = new FirmwareService({
  conn: () => conn,
  practice: () => !!practice,
  send: (ch, payload) => win?.webContents.send(ch, payload),
  journal: (kind, text, file) => journal(kind, text, file),
  appVersion: app.getVersion(),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
});
ipcMain.handle('fw:status', () => fw.status());
ipcMain.handle('fw:targets', () => fw.targets());
ipcMain.handle('fw:releases', (_e, target: string) => fw.releases(String(target)));
ipcMain.handle('fw:options', (_e, target: string, release: string) => fw.options(String(target), String(release)));
ipcMain.handle('fw:cloudBuild', async (_e, target: string, release: string, chosen: string[]) => {
  const f = await fw.cloudBuild(String(target), String(release), Array.isArray(chosen) ? chosen.map(String) : []);
  return { name: f.name, bytes: f.hex.bytesTotal, checks: fw.checks() };
});
ipcMain.handle('fw:loadFile', async () => {
  if (!win) return undefined;
  const pick = await dialog.showOpenDialog(win, { title: 'Pick a Betaflight .hex file', filters: [{ name: 'Firmware', extensions: ['hex'] }], properties: ['openFile'] });
  if (pick.canceled || !pick.filePaths[0]) return undefined;
  const f = await fw.loadFile(pick.filePaths[0]);
  return { name: f.name, bytes: f.hex.bytesTotal, checks: fw.checks() };
});
ipcMain.handle('fw:checks', () => fw.checks());
ipcMain.handle('fw:flash', async (_e, opts: { wholeChip?: boolean; acceptWarnings?: boolean }) => {
  const r = await fw.flash({ wholeChip: !!opts?.wholeChip, acceptWarnings: !!opts?.acceptWarnings });
  return { ...r, state: state() };
});
ipcMain.handle('fw:stop', () => fw.stop());
ipcMain.handle('fw:restore', async () => ({ ...(await fw.restore()), state: state() }));
ipcMain.handle('bug:report', async (_e, description: string) => {
  const at = new Date();
  const text = buildBugReport({
    at,
    description: String(description ?? ''),
    appVersion: app.getVersion(),
    platform: `${process.platform} ${os.release()}`,
    state: { ...state(), identity: conn.identity ? { summary: conn.identity.summary, problems: conn.identity.problems } : undefined },
    journal: await store.journal(),
    errors: recentErrors,
    latestBackup: await store.latestBackup().catch(() => undefined),
  });
  const dir = path.join(app.getPath('documents'), 'OmniQuad Hub', 'bug-reports');
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, bugReportFileName(at));
  await writeFile(file, text, 'utf8');
  shell.showItemInFolder(file);
  return { file, errors: recentErrors.length };
});
ipcMain.handle('lib:addNote', async (_e, text: string) => {
  const t = String(text ?? '').trim().slice(0, 2000);
  if (t) await store.addJournal({ kind: 'note', text: t });
});
ipcMain.handle('lib:import', async () => {
  if (!win) return [];
  const pick = await dialog.showOpenDialog(win, {
    title: 'Import backups or blackbox logs',
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'Backups and logs', extensions: ['txt', 'diff', 'cli', 'bbl', 'bfl', 'BBL', 'BFL'] },
      { name: 'All files', extensions: ['*'] },
    ],
  });
  if (pick.canceled) return [];
  return store.importFiles(pick.filePaths);
});
ipcMain.handle('lib:parts', async () => {
  const lib = await store.parts();
  const owned = lib.parts.filter((p) => p.owned);
  const onQuad = owned.filter((p) => p.category !== 'frame');
  const frames = lib.parts.filter((p) => p.category === 'frame');
  return {
    lib,
    totals: buildTotals(owned),
    fits: Object.fromEntries(frames.map((f) => [f.id, checkFit(f, onQuad)])),
  };
});
ipcMain.handle('build:model', async (_e, ids: string[] | undefined) => {
  const lib = await store.parts();
  const chosen = chooseParts(lib.parts, ids);
  return { model: buildModel(chosen), chosen: chosen.map((p) => p.id), slots: SLOTS, parts: lib.parts.filter((p) => (SLOTS as string[]).includes(p.category)) };
});
ipcMain.handle('lib:openLink', async (_e, url: string) => {
  if (await store.isKnownLink(url)) await shell.openExternal(url);
});
ipcMain.handle('lib:home', async () => {
  const [backups, logs, lib, entries] = await Promise.all([store.listBackups(), store.listLogs(), store.parts(), store.journal()]);
  const owned = lib.parts.filter((p) => p.owned);
  return {
    lastBackup: backups[0],
    backupCount: backups.length,
    logCount: logs.length,
    recent: entries.slice(0, 6),
    totals: buildTotals(owned),
    attention: attentionItems({ now: new Date(), lastBackupAt: backups[0] ? new Date(backups[0].at) : undefined, ownedParts: owned, logsWaiting: logs.length }),
  };
});
ipcMain.handle('app:openBackups', async () => {
  await mkdir(backupsDir(), { recursive: true });
  return shell.openPath(backupsDir());
});

// ---- updates: check at start, install only on the user's click and never while connected ----
autoUpdater.autoDownload = false;
autoUpdater.on('update-available', (info) => win?.webContents.send('update:available', { version: info.version, notes: info.releaseNotes }));
autoUpdater.on('update-downloaded', () => autoUpdater.quitAndInstall());
autoUpdater.on('error', (err) => win?.webContents.send('update:error', String(err?.message ?? err)));
autoUpdater.on('download-progress', (p) => win?.webContents.send('update:progress', { percent: p.percent, transferred: p.transferred, total: p.total }));
ipcMain.handle('update:install', async () => {
  if (conn.mode !== 'disconnected') return { ok: false, message: 'Disconnect the drone before updating.' };
  try {
    await autoUpdater.downloadUpdate();
    return { ok: true };
  } catch (e) {
    return { ok: false, message: `The update didn't download: ${(e as Error).message}. You can download the installer from GitHub instead.` };
  }
});

// ---- My quad profile and the parts catalog ----
const catalogSvc = new CatalogService(store, () => win?.webContents.send('catalog:updated'));
ipcMain.handle('profile:get', async () => ({ profile: await store.quadProfile(), suggested: SUGGESTED_LOCKS, board: conn.identity?.version?.boardName }));
ipcMain.handle('profile:save', async (_e, p: QuadProfile) => {
  const saved = await store.saveQuadProfile(p);
  setQuadProfile(saved);
  await journal('change', `My quad profile saved (${saved.protectedSettings.length} locked settings, ${saved.protectedAux.length} locked switches).`);
  return saved;
});
// ---- Wiring tab ----
/** Pinout from the connected quad (or practice quad), else from the last snapshot of the real one. */
async function wiringPinout(): Promise<{ rows: ReturnType<typeof pinoutFromConfig>; source: string; groups?: ReturnType<typeof fcPadGroups>; board?: string }> {
  if (conn.mode === 'betaflight') {
    const c = await conn.readConfig();
    return { rows: pinoutFromConfig(c.entries, c.features.enabled, c.values), groups: fcPadGroups(c.entries, c.features.enabled, c.values), board: conn.identity?.version?.boardName, source: practice ? `practice quad (${practice.source})` : 'your quad, connected now' };
  }
  const snap = await store.practiceSnapshot();
  const text = snap?.dumpMaster ?? snap?.diff;
  if (!text) return { rows: [], source: '' };
  const entries = parseDiff(text).entries;
  const features = snap?.feature ? parseFeatures(snap.feature).enabled : entries.filter((e) => e.key.startsWith('feature ') && !e.value.startsWith('-')).map((e) => e.key.slice(8));
  const board = text.match(/^# Betaflight \/ \S+ \((\S+)\)/m)?.[1] ?? text.match(/^board_name\s+(\S+)/m)?.[1];
  return { rows: pinoutFromConfig(entries, features, settingValues(entries)), groups: fcPadGroups(entries, features, settingValues(entries)), board, source: `the last time the app saw your quad${snap?.at ? ` (${snap.at.slice(0, 10)})` : ''}` };
}
ipcMain.handle('wiring:get', async () => {
  const wiring = await store.wiring();
  const p: Awaited<ReturnType<typeof wiringPinout>> = await wiringPinout().catch(() => ({ rows: [], source: '' }));
  const parts = (await store.parts().catch(() => ({ parts: [] as Array<{ id: string; category: string; brand: string; model: string; owned?: boolean; specs: Record<string, unknown> }> }))).parts;
  const devices = [...(p.rows.length ? wiringConnections(p.rows, parts) : []), ...plannedDevices(wiring.planned ?? [], p.groups ?? [], parts)];
  const common = Object.entries(COMMON_PARTS).map(([kind, c]) => ({
    kind, label: c.label, blurb: c.blurb, uart: c.uart, existing: c.existing, free: c.uart === 'none' ? [] : freeUartsFor(p.groups ?? [], c.uart),
    // Library parts of this kind, the ones on your quad first.
    choices: c.category ? parts.filter((x) => x.category === c.category && kindForPart(x) === kind).sort((a, b) => Number(!!b.owned) - Number(!!a.owned)).map((x) => ({ id: (x as { id: string }).id, name: `${x.brand} ${x.model}`.trim(), owned: !!x.owned })) : [],
  }));
  const setup = (wiring.planned ?? []).map((x) => plannedSetup(x));
  const battery = parts.find((x) => x.owned && x.category === 'battery');
  const motorCount = p.rows.filter((r) => r.board === 'fc' && /^M\d$/.test(r.pad)).length;
  return {
    devices,
    common,
    setup,
    fcDiagram: p.groups ? fcDiagramSvg(p.groups, p.board ? `Flight controller (${p.board})` : 'Flight controller') : '',
    fcGroups: p.groups ?? [],
    diagram: devices.length ? connectionsSvg(devices, { motorCount, batteryPart: battery ? `${battery.brand} ${battery.model}` : undefined }) : '',
    wiring,
    images: { fc: await store.wiringImage(wiring.fc.image), esc: await store.wiringImage(wiring.esc.image) },
    pinout: p.rows,
    source: p.source,
    pads: { fc: padChoices(p.rows, 'fc'), esc: padChoices(p.rows, 'esc') },
  };
});
ipcMain.handle('wiring:save', (_e, w: unknown) => store.saveWiring(w));
ipcMain.handle('wiring:image', async (_e, board: BoardId, dataUrl: string | null) => {
  await store.setWiringImage(board, dataUrl);
  return true;
});
/** Downloads a picture from a link the user pasted (maker's site etc.). Pictures only, https only, size capped. */
ipcMain.handle('wiring:imageFromUrl', async (_e, board: BoardId, url: string) => {
  let u: URL;
  try {
    u = new URL(String(url).trim());
  } catch {
    throw new Error('That is not a web address.');
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('Use a web address (https://...).');
  const r = await fetch(u, { signal: AbortSignal.timeout(20000), headers: { Accept: 'image/png,image/jpeg,image/webp,image/*;q=0.8' } });
  if (!r.ok) throw new Error(`The site said no (${r.status}). Try right-click > Copy image, then Paste.`);
  const type = (r.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  if (!IMAGE_TYPES[type]) throw new Error(type.startsWith('text/html') ? 'That link is a web page, not a picture. Right-click the picture and use "Copy image address", or copy the image and Paste.' : 'That link is not a PNG, JPG or WebP picture.');
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > MAX_IMAGE_BYTES) throw new Error('That picture is over 12 MB.');
  await store.setWiringImage(board, `data:${type};base64,${buf.toString('base64')}`);
  return true;
});

/** Reads what the connected quad actually sees: receiver signal, VTX, GPS, ESC/motors, battery voltage. Read-only. */
ipcMain.handle('wiring:liveCheck', async () => {
  if (conn.mode !== 'betaflight') throw new Error('Connect the quad first (battery in, props off).');
  const p = await wiringPinout();
  const devices = p.rows.length ? wiringConnections(p.rows, (await store.parts()).parts) : [];
  const status = (await conn.runCommand('status')).output ?? '';
  const vtxInfo = devices.some((d) => d.id === 'vtx') ? (await conn.runCommand('vtx_info')).output ?? '' : undefined;
  const inputs: LiveInputs = { armingFlags: (status.match(/Arming disable flags:(.*)$/m)?.[1] ?? '').trim().split(/\s+/).filter(Boolean), vtxInfo, channels: [] };
  await conn.startLive();
  try {
    const s1 = await conn.liveSample(['rc']).catch(() => undefined);
    inputs.channels = s1?.channels ?? [];
    if (devices.some((d) => d.id === 'gps')) inputs.gps = (await conn.liveSample(['gps']).catch(() => undefined))?.gps;
    const m = await conn.liveSample(['motors']).catch(() => undefined);
    inputs.telemetry = m?.telemetry;
    inputs.battery = (await conn.liveSample(['battery']).catch(() => undefined))?.battery;
  } finally {
    await conn.stopLive().catch(() => undefined);
  }
  return { checks: liveChecks(devices, inputs), at: new Date().toISOString() };
});

// ---- Saved quads ----
ipcMain.handle('quads:list', () => store.savedQuads());
ipcMain.handle('quads:save', async (_e, name: string) => {
  const slug = await store.saveQuadAs(name, new Date());
  await journal('change', `Saved this quad as "${String(name).trim()}".`);
  return { slug, list: await store.savedQuads() };
});
ipcMain.handle('quads:load', async (_e, slug: string) => {
  if (practice) throw new Error('Stop practice first.');
  if (realConn.mode !== 'disconnected') throw new Error('Disconnect your quad first.');
  const cur = await store.quadProfile();
  await store.saveQuadAs(cur.name, new Date()); // keep the current quad before switching
  const p = await store.loadSavedQuad(slug);
  setQuadProfile(p);
  await journal('change', `Switched to saved quad "${p.name}" (saved "${cur.name}" first).`);
  return { profile: p, list: await store.savedQuads(), keptAs: cur.name };
});
ipcMain.handle('quads:delete', async (_e, slug: string) => {
  await store.deleteSavedQuad(slug);
  return store.savedQuads();
});
ipcMain.handle('catalog:status', () => catalogSvc.status());
ipcMain.handle('catalog:check', async () => {
  const r = await catalogSvc.check();
  return { ...r, status: await catalogSvc.status() };
});
ipcMain.handle('catalog:setMode', (_e, mode: CatalogMode) => catalogSvc.setMode(mode));
ipcMain.handle('parts:fields', () => ({ fields: PART_FIELDS, labels: CATEGORY_LABELS }));
const today = () => new Date().toISOString().slice(0, 10);
ipcMain.handle('parts:checkForm', async (_e, form: PartForm) => {
  const lib = await store.parts();
  return partFromForm(form, lib.parts.map((p) => p.id), today());
});
ipcMain.handle('parts:saveForm', async (_e, form: PartForm, replaceId?: string, onQuad?: boolean) => {
  const lib = await store.parts();
  const mine = await store.userParts();
  // Editing one of your own parts keeps its id; editing a catalog part saves your own copy over it.
  const ids = lib.parts.map((p) => p.id).filter((id) => id !== replaceId);
  const r = partFromForm(form, ids, today());
  if (!r.part) return r;
  if (replaceId && (mine.some((p) => p.id === replaceId) || lib.parts.some((p) => p.id === replaceId))) r.part.id = replaceId;
  await store.addUserPart(r.part);
  if (onQuad) {
    const prof = await store.quadProfile();
    if (!prof.parts.includes(r.part.id)) setQuadProfile(await store.saveQuadProfile({ ...prof, parts: [...prof.parts, r.part.id] }));
  }
  await journal('note', `Part saved: ${r.part.brand} ${r.part.model}.`);
  return r;
});
ipcMain.handle('parts:form', async (_e, id: string) => {
  const p = (await store.parts()).parts.find((x) => x.id === id);
  return p ? formFromPart(p) : undefined;
});
ipcMain.handle('parts:remove', async (_e, id: string) => {
  await store.removeUserPart(id);
  const prof = await store.quadProfile();
  if (prof.parts.includes(id) && !(await store.parts()).parts.some((p) => p.id === id)) setQuadProfile(await store.saveQuadProfile({ ...prof, parts: prof.parts.filter((x) => x !== id) }));
});
ipcMain.handle('parts:setOnQuad', async (_e, id: string, on: boolean) => {
  const prof = await store.quadProfile();
  const parts = on ? [...new Set([...prof.parts, id])] : prof.parts.filter((x) => x !== id);
  setQuadProfile(await store.saveQuadProfile({ ...prof, parts }));
});
ipcMain.handle('parts:share', async (_e, id: string) => {
  const p = (await store.parts()).parts.find((x) => x.id === id);
  if (p) await shell.openExternal(shareIssueUrl(p));
});
ipcMain.handle('parts:extract', (_e, input: { url?: string; text?: string }) => claude.extractPart(input));

app.whenReady().then(async () => {
  setQuadProfile(await store.quadProfile().catch(() => store.quadProfile()));
  createWindow();
  // Parts catalog check in the background, a few seconds after start so it never slows startup.
  setTimeout(() => catalogSvc.autoCheck().catch(() => undefined), 8000);
  if (app.isPackaged) autoUpdater.checkForUpdates().catch(() => undefined);
});

app.on('window-all-closed', async () => {
  await conn.disconnect().catch(() => undefined);
  app.quit();
});
