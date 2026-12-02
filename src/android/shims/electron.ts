/**
 * The parts of Electron the app uses, rebuilt for the Android app. The "main process" code runs
 * inside the same WebView as the screens, so IPC is a plain in-page message bus.
 */
import { Buffer } from 'buffer';
import * as v from './vfs';

declare const __APP_VERSION__: string;
type Fn = (...args: any[]) => any;

const handlers = new Map<string, Fn>();
const mainListeners = new Map<string, Set<Fn>>();
const rendererListeners = new Map<string, Set<Fn>>();
const add = (m: Map<string, Set<Fn>>, ch: string, fn: Fn) => { if (!m.has(ch)) m.set(ch, new Set()); m.get(ch)!.add(fn); };
// Electron copies everything that crosses IPC; do the same so neither side can change the other's objects.
const copy = <T>(x: T): T => (x === undefined ? x : structuredClone(x));
const event = { sender: { send: (ch: string, ...a: unknown[]) => webContents.send(ch, ...a) } };

export const ipcMain = {
  handle(ch: string, fn: Fn) { handlers.set(ch, fn); },
  removeHandler(ch: string) { handlers.delete(ch); },
  on(ch: string, fn: Fn) { add(mainListeners, ch, fn); return ipcMain; },
};

export const ipcRenderer = {
  async invoke(ch: string, ...args: unknown[]) {
    const h = handlers.get(ch);
    if (!h) throw new Error(`Error invoking remote method '${ch}': Error: No handler registered for '${ch}'`);
    try {
      return copy(await h(event, ...copy(args)));
    } catch (e) {
      throw new Error(`Error invoking remote method '${ch}': ${String(e instanceof Error ? e : new Error(String(e)))}`);
    }
  },
  send(ch: string, ...args: unknown[]) {
    const a = copy(args);
    queueMicrotask(() => mainListeners.get(ch)?.forEach((fn) => fn(event, ...a)));
  },
  on(ch: string, fn: Fn) { add(rendererListeners, ch, fn); return ipcRenderer; },
};

export const contextBridge = {
  exposeInMainWorld(key: string, api: unknown) { (window as any)[key] = api; },
};

const webContents = {
  send(ch: string, ...args: unknown[]) {
    const a = copy(args);
    queueMicrotask(() => rendererListeners.get(ch)?.forEach((fn) => fn({}, ...a)));
  },
  on() { return webContents; },
};

let loadRenderer: () => void = () => undefined;
/** The Android start-up code says how to show the screens once "main" opens its window. */
export function setRendererLoader(fn: () => void) { loadRenderer = fn; }

export class BrowserWindow {
  webContents = webContents;
  constructor(_opts?: unknown) {}
  setMenuBarVisibility() {}
  loadFile() { loadRenderer(); return Promise.resolve(); }
  isDestroyed() { return false; }
}

export const app = {
  getPath: (_name: string) => '/Documents',
  getAppPath: () => '/app',
  getVersion: () => __APP_VERSION__,
  isPackaged: true, // so main checks for updates at start (see electron-updater.ts)
  whenReady: () => Promise.resolve(),
  on() { return app; },
  quit() {},
};

/** Files picked on the phone are copied into the app's own storage and passed on by path. */
export const dialog = {
  showOpenDialog(_win: unknown, opts: { properties?: string[]; filters?: Array<{ extensions: string[] }> }) {
    const props = opts?.properties ?? [];
    if (props.includes('openDirectory')) return Promise.resolve({ canceled: true, filePaths: [] as string[] });
    return new Promise<{ canceled: boolean; filePaths: string[] }>((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.multiple = props.includes('multiSelections');
      input.style.display = 'none';
      let done = false;
      const finish = (r: { canceled: boolean; filePaths: string[] }) => { if (!done) { done = true; input.remove(); resolve(r); } };
      input.onchange = async () => {
        const out: string[] = [];
        for (const f of Array.from(input.files ?? [])) {
          const p = `/picked/${Date.now()}-${f.name.replace(/[\\/]/g, '_')}`;
          v.makeDir('/picked', true);
          v.putFile(p, new Uint8Array(await f.arrayBuffer()));
          out.push(p);
        }
        finish({ canceled: out.length === 0, filePaths: out });
      };
      input.addEventListener('cancel', () => finish({ canceled: true, filePaths: [] }));
      document.body.appendChild(input);
      input.click();
    });
  },
  showMessageBox: () => Promise.resolve({ response: 0 }),
};

export const shell = {
  openExternal: (url: string) => { window.open(url, '_blank'); return Promise.resolve(); },
  openPath: (_p: string) => Promise.resolve('On Android the files are kept inside the app.'),
  showItemInFolder: () => undefined,
};

/** No Windows-style key locker on the phone (the Claude panel stays off here for now). */
export const safeStorage = {
  isEncryptionAvailable: () => false,
  encryptString: (_s: string) => { throw new Error('Not available on Android yet.'); },
  decryptString: (_b: Buffer) => { throw new Error('Not available on Android yet.'); },
};

export default { ipcMain, ipcRenderer, contextBridge, BrowserWindow, app, dialog, shell, safeStorage };
