# OmniQuad Hub

**One Windows app for your FPV quad.** Betaflight setup and tuning, blackbox log analysis, ESC settings and firmware, and your EdgeTX radio, all in one place. Claude is built in to explain things in plain words.

It works like Betaflight Configurator, Blackbox Explorer and ESC Configurator, using the same tabs, setting names and protocols, so nothing feels unfamiliar. On top of that it adds backups, safety checks and plain-language help.

[**Download the latest installer**](https://github.com/kyleness55-crypto/omniquad-hub-/releases/latest) · [**User guide**](docs/wiki/README.md) · Windows 10/11 · updates itself

![Setup tab](docs/screenshots/setup.png)

---

## Contents

- [What it does](#what-it-does)
- [Screenshots](#screenshots)
- [User guide](docs/wiki/README.md) (every tab, step by step)
- [Getting started](#getting-started)
- [Compatibility](docs/wiki/20-compatibility.md)
- [Safety first](#safety-first)
- [Where your files live](#where-your-files-live)
- [Developing](#developing)
- [Licence](#licence)

## What it does

### Flight controller (Betaflight 4.5)
- **One Connect button.** Finds the flight controller's USB port by itself and gives a clear message when another app is using it.
- **Checks the quad on connect:** board, firmware, battery cell count and active PID profile. It catches the "battery plugged in after USB reads 1S" trap.
- **The usual Configurator tabs:** Setup (live 3D model, accelerometer calibration), Ports, Configuration, Power & Battery, Failsafe, GPS, PID Tuning (sliders and numbers, all profiles), Receiver, Modes, Adjustments, Motors, OSD, Video Transmitter, LED Strip, Sensors, Blackbox and CLI.
- **Motor test** with safety locks: a props-off check, a battery check, a 35% cap and a watchdog.
- **Firmware Flasher:** cloud build or local `.hex`, a board check, a backup before flashing, and your settings restored afterwards.
- **Presets** from the official Betaflight presets repository, plus your own.
- **Starting tune wizard** and a **"Change the feel"** card: small, explained steps from your current tune.

### Blackbox logs
- **Plain-words report** for each flight: Ideal (setpoint) vs Recorded (gyro), step response, overshoot and delay.
- **Noise spectrum** and **noise vs throttle** charts, like Blackbox Explorer, to help with filter tuning.
- **Log viewer** you can scrub through, with **goggle DVR video synced** to the log.

### ESCs (BLHeli_S / Bluejay)
- Read and write ESC settings, **startup songs** (editor, presets, preview), and **restore from a backup**.
- **Bluejay firmware flasher:** one ESC at a time, with layout checks, settings carried over, and protection against bricking an ESC.

### Radio (EdgeTX + ExpressLRS)
- Connects to EdgeTX radios over **USB Storage**: RadioMaster TX12, Zorro, Boxer, Pocket, MT12, GX12, TX16S, Jumper T-Pro, T-Lite, T20 and more.
- Edit **channel mapping**, rates/expo, timers and model name, with a review screen, a backup and a read-back check.
- **Cross-check against Betaflight:** see what each switch position turns on (ARM, VTX power, flight modes) and get a warning before a remap breaks something.
- Live stick and switch view (USB Joystick), plus step-by-step ELRS packet rate and power setup.

### Your library
- **Automatic backup** (`diff all`) on every connect, a **compare** view of what changed in plain words, and a **one-click restore** that keeps your locked settings.
- **My quad profile:** your board, the settings and switches you want locked, PID profile names and notes for Claude. A new install starts with nothing locked, so the app works for any quad.
- **Parts catalog:** a shared list of frames, motors, props, batteries and more that updates in the background. Add your own parts by hand or let Claude read a link or pasted listing, then **Share** them back for everyone.
- **Journal** of every change, **Build & Parts** list, and a **3D Build** view with weight, thrust-to-weight and flight-time estimates.
- **Practice mode:** a pretend quad built from your real settings, so you can explore without plugging anything in.

### Claude panel (optional, off by default)
- Turn it on from the **Home** tab. Nothing is sent to Claude while it's off.
- Ask "what does this do?" or "is this OK for my quad?" about whatever is on screen. It can also search the web, for example to find parts.
- Uses **your own Anthropic API key** (stored encrypted on your PC) with a **monthly spending cap**.
- **Claude only suggests.** Suggested CLI lines go into a review box, and the app's safety rules still check them.

## Screenshots

| Log viewer with DVR sync | Noise spectrum |
|---|---|
| ![Log viewer](docs/screenshots/log-viewer.png) | ![Noise spectrum](docs/screenshots/noise-spectrum.png) |

| Radio tab, cross-checked with Betaflight | Setup with live 3D model |
|---|---|
| ![Radio tab](docs/screenshots/radio.png) | ![Setup](docs/screenshots/setup.png) |

| My quad profile | Parts catalog |
|---|---|
| ![My quad](docs/screenshots/myquad.png) | ![Parts catalog](docs/screenshots/catalog.png) |

## Getting started

1. Download **OmniQuad-Hub-Setup-x.y.z.exe** from [Releases](https://github.com/kyleness55-crypto/omniquad-hub-/releases/latest) and run it.
2. **Props off.** Plug the **battery in first, then USB**.
3. Pick **Betaflight** in the Mode dropdown and click **Connect**. A backup is saved straight away.
4. For ESCs pick **ESC**. For your radio pick **Radio (EdgeTX)** and set the radio to USB Storage.
5. Optional: turn on the Claude panel from the **Home** tab and add your Anthropic API key in its **Settings**. The app works fully without it.

The full [user guide](docs/wiki/README.md) walks through every tab, tuning, logs, ESCs, the radio and troubleshooting.

When a new version is out, a bar at the top offers to install it. Updates never install while the quad is connected.

## Safety first

The app is built so a beginner can't easily make a bad mistake:

- **Nothing is saved to the flight controller** until you press Save and confirm.
- **Your own locks:** settings and switch channels you lock in the **My quad** card (Home tab) are never changed by the app, presets, restores or Claude. A new install starts with nothing locked.
- `defaults` in the CLI asks first and saves a full backup before the reset. Commands that bypass the flashers (`bl`, `dfu`, `escprog`, `flash_erase`, passthrough) are blocked in the CLI: flashing only happens through the flasher screens, after a backup and a confirm.
- Things that can make a quad fly wrong are unlocked only behind a tick and a warning: radio stick channels CH1-4, taking motor direction from an ESC backup, and preset switch/port/wiring lines.
- ESC and radio writes always take a **backup first**, show what will change, and **read back** to check.
- The motor test only spins motors with props off, below 35% and with a watchdog that stops them.

## Where your files live

Everything is in `Documents\OmniQuad Hub`:

| Folder / file | What's in it |
|---|---|
| `backups\` | A `diff all` from every connect, plus one before each flash or restore |
| `logs\` | Imported blackbox logs |
| `esc-backups\` | ESC settings before every write or flash |
| `radio-backups\` | EdgeTX model files before every write |
| `journal.jsonl` | Every change, in plain words |
| `my-quad.json` | Your My quad profile: board, locked settings and switches, PID profile names, parts on the quad |
| `user-parts.json`, `catalog\` | Parts you added, and the downloaded copy of the shared parts catalog |
| `presets\`, `practice\`, `claude\` | Your own presets, practice-mode snapshot, Claude key (encrypted) and spending |

## Developing

Electron + TypeScript. The core logic (protocols, parsers, analysis, safety rules) lives in `src/core` and is unit tested without hardware, using a simulated flight controller.

```
npm install
npm test          # unit tests (simulated FC, ESCs and radio files)
npm start         # run the app
npm run dist      # build the Windows installer locally
```

| Path | Contents |
|---|---|
| `src/core` | MSP / CLI / 4-way protocols, blackbox decoder, log analysis, ESC and EdgeTX parsers, safety policy |
| `src/main` | Electron main process: serial port, USB DFU, file store, flashers, Claude panel |
| `src/renderer` | The user interface |
| `catalog` | The shared parts catalog: one JSON file per part type plus `manifest.json` (run `node scripts/catalog-manifest.mjs` after editing) |
| `test` | Vitest tests and fixtures |
| `docs/reference` | Betaflight 4.5.5 settings table and protocol notes |

**Releasing:** bump `version` in `package.json` and push to the `release` branch. GitHub Actions builds the installer and publishes it to Releases, and installed copies offer the update on their next start.

## Licence

GPL-3.0-or-later, the same as Betaflight Configurator and ESC Configurator, which parts of this app are ported from.
