import { app, BrowserWindow, ipcMain, shell } from 'electron';
import { autoUpdater } from 'electron-updater';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ConnectionManager, Mode } from '../core/connection';
import { PROFILE_SETTINGS } from '../core/settings';
import { listPorts, openPort } from './serial';

const backupsDir = () => path.join(app.getPath('documents'), 'OmniQuad Hub', 'backups');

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
ipcMain.handle('conn:connect', async (_e, mode: Mode) => ({ result: await conn.connect(mode), state: state() }));
ipcMain.handle('conn:switch', async (_e, mode: Mode, discardUnsaved: boolean) => ({ result: await conn.switchMode(mode, { discardUnsaved }), state: state() }));
ipcMain.handle('conn:disconnect', async () => {
  await conn.disconnect();
  return state();
});
ipcMain.handle('conn:run', async (_e, line: string, confirmed: boolean) => ({ ...(await conn.runCommand(line, { confirmed })), state: state() }));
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
