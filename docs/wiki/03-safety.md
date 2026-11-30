# Safety rules

OmniQuad Hub is built so a beginner can't easily make a bad mistake. The checks are in code (`src/core/policy.ts`), so they apply to you, to presets and to anything Claude suggests.

## Nothing is saved until you say so
- Editing a tab and pressing **Apply** sends changes to the flight controller's memory only.
- **Save** (or **Save to FC**) writes them for good and restarts the flight controller. It always asks you to confirm.
- Disconnecting without saving throws the changes away.

## Your own locks (My quad profile)
On the **Home** tab, open the **My quad** card to choose what the app must never touch on your quad:
- **Locked settings**, for example `motor_output_limit` or `motor_output_reordering`.
- **Locked switches**, for example the AUX channel your camera control uses.
- **Motor direction** on the ESC tab and in ESC restores.

Locked items are never changed by the app, a preset, a restore or Claude. Where a locked item shows (🔒), an **Unlock** button lifts that one lock after a warning; lock it again on Home > My quad. A new install starts with nothing locked; your profile is saved in `Documents\OmniQuad Hub\my-quad.json` and applies only to your copy of the app.

## Unlocked, with a warning
These are allowed, but only after you tick a box and confirm, because a mistake makes the quad fly wrong:
- **Radio tab:** changing the stick channels CH1-4 (for radios with another channel order).
- **ESC restore:** taking motor direction from the backup (untick "Keep the motor direction"). Not possible while your profile locks motor direction.
- **Presets:** applying switch, port and wiring lines (`aux`, `serial`, `resource`...). Your locked switches stay protected.
- **CLI `defaults`:** asks first and saves a full backup before the reset.

## Safety features for everyone
These stay on whatever your profile says:
- Save, flashing, and ESC or radio writes always ask first, take a backup and read back.
- CLI commands that bypass the flashers (`bl`, `dfu`, `escprog`, `dshotprog`, `flash_erase`, `flash_write`, `serialpassthrough`, `gpspassthrough`) are refused. Use the **Firmware Flasher** and **ESC firmware** screens instead.
- The firmware flasher never removes read protection, and ESCs are flashed one at a time with the layout and chip checked.
- Commands that change things (`set`, `aux`, `save`, `msc` and so on) ask you to confirm first. Read-only commands (`get`, `diff`, `status`, `version` and others) just run.

## Motor test
Motors only spin when all of these are true:
- You ticked **Props are off** and clicked **Start motor test**.
- A battery is plugged in.
- The live view is running.

On top of that:
- Motors are capped at **35%** (1350) by default. You can pick 50, 75 or 100 % before starting, with an extra warning.
- A **watchdog** stops them if the app stops sending for 0.6 s.
- They stop when you leave the Motors tab, switch to another window, or stop the live view.

## Backups before every risky step
| Action | Backup taken first |
|---|---|
| Every connect | `diff all` of the flight controller |
| Firmware flash | `diff all`, settings restored after flashing |
| Restore a backup | `diff all` named `..._before-restore` |
| CLI `defaults` | `diff all` named `..._before-defaults` |
| ESC write or flash | ESC settings file in `esc-backups` |
| Radio model write | Model file copy in `radio-backups` |

[Back to the guide](README.md)
