# OmniQuad Hub on Android

The Android app is the same app as on Windows, packaged with [Capacitor](https://capacitorjs.com).

## How it is put together

- **Screens:** `src/renderer` unchanged (`app.js`), plus `src/android/android.css` for phone layout
  (the tab menu becomes a drawer).
- **"Main" code:** `src/main` and `src/core` unchanged, bundled by esbuild (`scripts/build-android.mjs`)
  with phone versions of the Node/Electron pieces in `src/android/shims`:
  - `electron.ts` – IPC becomes an in-page message bus; file picker; links.
  - `vfs.ts`, `fs*.ts` – files live in the app's own storage (IndexedDB), same paths as on Windows.
  - `crypto.ts`, `os.ts`, `process.ts` – small stand-ins.
  - `serialport.ts`, `usb.ts`, `electron-updater.ts` – not available yet on Android.
- **Bluetooth:** `src/android/ble-polyfill.ts` gives the screens `navigator.bluetooth` using
  `@capacitor-community/bluetooth-le`, so the Windows Bluetooth code works as is.

## First version covers

Bluetooth connection (SpeedyBee, HM-10, Nordic UART), Practice mode, all settings tabs, PID
tuning, presets, CLI, backups, sensors, motor test, logs, parts and wiring.
Left out for now: USB (OTG) connection, firmware and ESC flashing, ESC tab, radio tab, 3D build,
and the Claude panel.

## Building

- `npm run android:web` builds `www-android/` and copies it into `android/`.
- `npm run android:apk` also builds the APK (needs the Android SDK and Java 21).
- GitHub Actions (`.github/workflows/android.yml`) builds the APK:
  - push to `release`: the APK is added to the release `v<version>`;
  - push to a `claude/*` branch: the APK goes on the `android-preview` pre-release.
- When the four `ANDROID_KEY*` secrets are set (they are from 0.24.2), every APK is signed with the private
  release key; its backup is kept outside GitHub.
- Without them, builds are signed with `android/app/omniquad-test.keystore` (public test key) so new
  builds install over old ones. For a private release key add the repository secrets
  `ANDROID_KEYSTORE_B64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.
