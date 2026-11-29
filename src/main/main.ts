import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { autoUpdater } from 'electron-updater';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ConnectionManager, Mode } from '../core/connection';
import { noteForCommand } from '../core/journal';
import { attentionItems } from '../core/library';
import { buildTotals, checkFit } from '../core/parts';
import { PROFILE_SETTINGS, SETTINGS } from '../core/settings';
import { PID_COLUMNS, PID_TABLE, SECTIONS, TUNING_SETTINGS, isLocked, optionsFor } from '../core/tuning';
import { listPorts, openPort } from './serial';
import { Store } from './store';

const store = new Store(path.join(app.getPath('documents'), 'OmniQuad Hub'), path.join(app.getAppPath(), 'data', 'parts.json'));
const backupsDir = () => store.backupsDir;
const journal = (kind: Parameters<Store['addJournal']>[0]['kind'], text: string, file?: string) => store.addJournal({ kind, text, file }).catch(() => undefined);

const conn = new ConnectionManager({
  listPorts,
  openPort,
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
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
}

const state = () => ({ mode: conn.mode, port: conn.port, unsaved: conn.unsaved, identity: conn.identity, version: app.getVersion() });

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

ipcMain.handle('conn:connect', async (_e, mode: Mode) => {
  const result = await conn.connect(mode);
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

// ---- library: backups, logs, journal, parts ----
ipcMain.handle('lib:backups', () => store.listBackups());
ipcMain.handle('lib:readBackup', (_e, name: string) => store.readBackup(name));
ipcMain.handle('lib:compare', (_e, older: string, newer: string) => store.compareBackups(older, newer));
ipcMain.handle('lib:logs', () => store.listLogs());
ipcMain.handle('lib:journal', () => store.journal());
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

// ---- updates: check at start, install only on Kyle's click and never while connected ----
autoUpdater.autoDownload = false;
autoUpdater.on('update-available', (info) => win?.webContents.send('update:available', { version: info.version, notes: info.releaseNotes }));
autoUpdater.on('update-downloaded', () => autoUpdater.quitAndInstall());
autoUpdater.on('error', (err) => win?.webContents.send('update:error', String(err?.message ?? err)));
ipcMain.handle('update:install', async () => {
  if (conn.mode !== 'disconnected') return { ok: false, message: 'Disconnect the drone before updating.' };
  await autoUpdater.downloadUpdate();
  return { ok: true };
});

app.whenReady().then(() => {
  createWindow();
  if (app.isPackaged) autoUpdater.checkForUpdates().catch(() => undefined);
});

app.on('window-all-closed', async () => {
  await conn.disconnect().catch(() => undefined);
  app.quit();
});
