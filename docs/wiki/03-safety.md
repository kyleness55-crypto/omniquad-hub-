# Safety rules

OmniQuad Hub is built so a beginner can't easily make a bad mistake. The checks are in code (`src/core/policy.ts`), so they apply to you, to presets and to anything Claude suggests.

## Nothing is saved until you say so
- Editing a tab and pressing **Apply** sends changes to the flight controller's memory only.
- **Save** (or **Save to FC**) writes them for good and restarts the flight controller. It always asks you to confirm.
- Disconnecting without saving throws the changes away.

## Protected settings
These are never changed by the app, a preset, a restore or Claude:
- `motor_output_limit`
- `motor_output_reordering`
- `auto_profile_cell_count`
- The camera-control modes on **AUX3**

Motor direction is also left alone.

## Blocked in the CLI
`defaults`, `bl`, `dfu`, `escprog`, `dshotprog`, `flash_erase`, `flash_write`, `serialpassthrough` and `gpspassthrough` are refused in the CLI tab. Flashing firmware only happens through the **Firmware Flasher** and **ESC firmware** screens, which back up first and ask you to confirm.

Commands that change things (`set`, `aux`, `save`, `msc` and so on) ask you to confirm first. Read-only commands (`get`, `diff`, `status`, `version` and others) just run.

## Motor test
Motors only spin when all of these are true:
- You ticked **Props are off** and clicked **Start motor test**.
- A battery is plugged in.
- The live view is running.

On top of that:
- Motors are capped at **35%** (1350).
- A **watchdog** stops them if the app stops sending for 0.6 s.
- They stop when you leave the Motors tab, switch to another window, or stop the live view.

## Backups before every risky step
| Action | Backup taken first |
|---|---|
| Every connect | `diff all` of the flight controller |
| Firmware flash | `diff all`, settings restored after flashing |
| Restore a backup | `diff all` named `..._before-restore` |
| ESC write or flash | ESC settings file in `esc-backups` |
| Radio model write | Model file copy in `radio-backups` |

[Back to the guide](README.md)
