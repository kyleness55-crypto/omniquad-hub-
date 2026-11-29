# OmniQuad Hub

One Windows app for a Betaflight quad: setup, tuning, blackbox logs and ESCs, with Claude built in to explain things in plain words.

It mirrors Betaflight Configurator and ESC Configurator (same tabs, setting names and protocols) and adds guard rails on top.

## Status

**Phase 1: Connect** (this version)

- One **Connect** button with a **Betaflight / ESC** mode choice
- Finds the flight controller's USB port by itself (STM32 virtual COM port, VID 0483 / PID 5740)
- Plain-words message when the port is busy (Configurator, ESC Configurator, browser tab, SpeedyBee app)
- Identity check on connect: board, firmware, battery cells and voltage, active profile
  - Stops on the "battery plugged in after USB reads 1S" trap
  - Read only on firmware other than Betaflight 4.5.x
- Automatic `diff all` backup on every connect, in `Documents\OmniQuad Hub\backups`
- Switching modes reboots the FC and reconnects automatically (ESC passthrough locks the FC until it reboots)
- CLI tab with the safety rules applied
- One-click updates from GitHub Releases (never while the drone is connected)

Next: phase 2 (dashboard and backups), phase 3 (PID tuning), phase 4 (log analysis), phase 5 (ESC read and startup songs), then practice mode.

## Safety rules (enforced in `src/core/policy.ts`)

- Locked: `motor_output_limit`, `motor_output_reordering`, `auto_profile_cell_count`, AUX3 camera-control modes
- PID-profile settings can only change while profile 0 (6S) is active
- `save`, `msc` and motor spin need a confirm click
- `defaults`, bootloader, ESC programming and flash erase are blocked

## Developing

```
npm install
npm test          # unit tests with a simulated flight controller
npm start         # run the app (Windows, with the drone plugged in)
npm run dist      # build the installer locally
```

Release: bump `version` in package.json, then push to the `release` branch (or push a tag `vX.Y.Z`, or press Run workflow on the Release action). GitHub Actions builds the installer and publishes it; installed copies offer the update on their next start.

`docs/reference` holds the Betaflight 4.5.5 settings table (parsed from the firmware source) and protocol notes. Regenerate `src/core/settings-table.json` with `npm run settings-table`.

## Licence

GPL-3.0-or-later, the same as Betaflight and ESC Configurator.
