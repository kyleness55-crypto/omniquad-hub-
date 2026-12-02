// Builds the Android app's web part into www-android/ (Capacitor copies it into the APK).
// The screens are the same app.js as Windows; the "main" half is bundled with phone shims.
import { build } from 'esbuild';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';

const out = 'www-android';
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
rmSync(out, { recursive: true, force: true });
mkdirSync(`${out}/vendor`, { recursive: true });

// Screens: compiled exactly as for Windows.
execSync('npx tsc -p tsconfig.renderer.json --outDir ' + out, { stdio: 'inherit' });

const shim = (f) => new URL(`../src/android/shims/${f}`, import.meta.url).pathname;
await build({
  entryPoints: ['src/android/entry.ts'],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['chrome100'],
  outfile: `${out}/main-android.js`,
  inject: ['src/android/inject.ts'],
  define: { global: 'globalThis', __dirname: '"/app/dist/main"', __APP_VERSION__: JSON.stringify(pkg.version) },
  alias: {
    electron: shim('electron.ts'),
    'electron-updater': shim('electron-updater.ts'),
    serialport: shim('serialport.ts'),
    usb: shim('usb.ts'),
    'node:fs/promises': shim('fs-promises.ts'),
    'fs/promises': shim('fs-promises.ts'),
    'node:fs': shim('fs.ts'),
    fs: shim('fs.ts'),
    'node:path': 'path-browserify',
    path: 'path-browserify',
    'node:os': shim('os.ts'),
    os: shim('os.ts'),
    'node:crypto': shim('crypto.ts'),
    crypto: shim('crypto.ts'),
    'node:buffer': 'buffer',
  },
  logLevel: 'warning',
  sourcemap: false,
  minify: true,
  legalComments: 'none',
});

// Page: same as Windows, plus the phone styles and start-up script. "main" now runs in the page,
// so it may fetch from the internet (parts catalog, presets, firmware lists).
let html = readFileSync('src/renderer/index.html', 'utf8');
html = html
  .replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; img-src 'self' data: blob: https:; media-src 'self' blob:; connect-src 'self' https: capacitor: http://localhost">\n  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`)
  .replace('<link rel="stylesheet" href="styles.css">', '<link rel="stylesheet" href="styles.css">\n  <link rel="stylesheet" href="android.css">')
  // USB, ESC and radio modes need a cable or the radio's SD card: Bluetooth and Practice on the phone.
  .replace(/\s*<option value="betaflight">Betaflight<\/option>/, '')
  .replace(/\s*<option value="esc">ESC<\/option>/, '')
  .replace(/\s*<option value="radio">Radio \(EdgeTX\)<\/option>/, '')
  .replace('<option value="betaflight-ble">', '<option value="betaflight-ble" selected>')
  .replace(/<script src="vendor\/three.min.js"><\/script>\s*<script src="app.js"><\/script>/, '<script src="main-android.js"></script>');
if (!html.includes('main-android.js') || html.includes('value="esc"')) throw new Error('index.html changed: update build-android.mjs');
writeFileSync(`${out}/index.html`, html);
cpSync('src/renderer/styles.css', `${out}/styles.css`);
cpSync('src/android/android.css', `${out}/android.css`);
cpSync('node_modules/three/build/three.min.js', `${out}/vendor/three.min.js`);
cpSync('node_modules/three/LICENSE', `${out}/vendor/three-LICENSE.txt`);
cpSync('catalog', `${out}/catalog`, { recursive: true });
console.log(`Android web app built in ${out}/ (version ${pkg.version})`);
