/**
 * Start-up for the Android app. The Windows app has two halves: "main" (connection, files,
 * backups) and the screens. Here both run in the phone's WebView: the main code is the same,
 * with Electron, files and Bluetooth swapped for phone versions (see shims/).
 */
import { loadVfs, seedFile } from './shims/vfs';
import { setRendererLoader } from './shims/electron';
import { installBluetooth } from './ble-polyfill';

function addScript(src: string): Promise<void> {
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => res();
    s.onerror = () => rej(new Error(`Could not load ${src}`));
    document.body.appendChild(s);
  });
}

/** The parts catalog ships inside the app; put it where the main code looks for it. */
async function seedCatalog() {
  const manifest = await (await fetch('catalog/manifest.json')).text();
  seedFile('/app/catalog/manifest.json', new TextEncoder().encode(manifest));
  const files = Object.values((JSON.parse(manifest) as { files: Record<string, { file: string }> }).files).map((f) => f.file);
  await Promise.all(files.map(async (f) => seedFile(`/app/catalog/${f}`, new Uint8Array(await (await fetch(`catalog/${f}`)).arrayBuffer()))));
}

/** Phone layout: the tab menu becomes a drawer opened from a button in the top bar. */
function phoneChrome() {
  document.body.classList.add('android');
  const bar = document.querySelector('.topbar');
  const nav = document.getElementById('tabs');
  if (!bar || !nav) return;
  const btn = document.createElement('button');
  btn.className = 'menu-btn';
  btn.setAttribute('aria-label', 'Menu');
  btn.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M3 6h18M3 12h18M3 18h18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  bar.prepend(btn);
  const scrim = document.createElement('div');
  scrim.className = 'menu-scrim';
  document.body.appendChild(scrim);
  const set = (open: boolean) => document.body.classList.toggle('menu-open', open);
  btn.onclick = () => set(!document.body.classList.contains('menu-open'));
  scrim.onclick = () => set(false);
  // Picking a tab closes the drawer (group headers only open or close their group).
  nav.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('[data-tab]')) set(false); });
}

async function start() {
  try {
    await loadVfs();
    await seedCatalog().catch((e) => console.warn('Catalog not loaded', e));
    installBluetooth();
    setRendererLoader(() => {
      require('../main/preload');
      phoneChrome();
      addScript('vendor/three.min.js')
        .catch(() => undefined)
        .then(() => addScript('app.js'))
        .catch((e) => showFatal(e));
    });
    require('../main/main');
  } catch (e) {
    showFatal(e);
  }
}

function showFatal(e: unknown) {
  const d = document.createElement('pre');
  d.className = 'fatal';
  d.textContent = `OmniQuad Hub could not start.\n\n${String((e as Error)?.stack ?? e)}`;
  document.body.prepend(d);
}

void start();
