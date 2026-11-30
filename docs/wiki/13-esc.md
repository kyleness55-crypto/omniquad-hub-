# ESC tab

Connect in **ESC** mode, with props off and a battery in. The flight controller passes the app through to the ESCs (4-way interface). Works with BLHeli_S and Bluejay ESCs.

## Settings
Each ESC is shown with its firmware, layout and settings: motor direction, timing, demag, startup power, PWM frequency, temperature protection and beacon. Settings that differ between ESCs are highlighted. Edit, then **Write**: the app backs up first, writes, reads back and confirms.

Motor direction is locked by the app. Change it only if you really mean to, and test with the motor test afterwards.

## Startup songs
Bluejay plays a tune when the battery goes in.
- Edit per motor, or the same for all, using RTTTL text or the note editor. Choose from presets and **Preview** on the PC first.
- **Start from** shows the same ready-made list as ESC Configurator. The app reads that list from ESC Configurator's public source (checked at most once a day, with a saved copy for offline use). It falls back to a few of the app's own songs if the list can't be reached. Songs in several parts put part 1 on ESC 1, part 2 on ESC 2 and so on. A song marked *needs fixing* has a typo in that list: pick it, then fix the line the checker points at.
- Write like any other setting.

## Restore from a backup
Every write and flash saves the ESC's settings to `Documents\OmniQuad Hub\esc-backups`. **Restore from backup** puts a saved file back. It only accepts a backup from the same ESC layout and firmware, keeps the current motor direction and song area, and shows each change before writing.

## Bluejay firmware flasher
1. Pick a **Bluejay release** (from GitHub) or a local `.hex`.
2. Choose the **PWM frequency**: 24 kHz is the usual choice; 48 or 96 kHz are smoother but warmer.
3. The app checks the file matches each ESC's layout and chip, and refuses a mismatch. This is the same brick protection ESC Configurator uses.
4. It backs up settings, flashes **one ESC at a time**, carries settings and song over, and stops at the first problem.

Don't unplug the battery while flashing. If an ESC fails, the others are left as they were.

[Back to the guide](README.md)
