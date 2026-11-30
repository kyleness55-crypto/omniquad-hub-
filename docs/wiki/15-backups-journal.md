# Backups, restore and Journal

## Backups tab
- **Saved backups:** every connect saves a full `diff all`. You'll also see backups taken before a flash or restore, and any you imported.
- **View** shows the file.
- **What changed?** pick an older and a newer backup and **Compare**. The differences are listed in plain words, for example "Damping (D gain) 100 -> 115 (profile 0)".
- **Import backups or logs…** brings in `diff` files from Configurator or another PC.
- **Open backups folder** shows the files in Explorer.

## Restore to quad
Puts a whole backup back on the quad, the way Configurator's restore does.
1. Connect in Betaflight mode with no unsaved changes.
2. Click **Restore to quad…** next to a backup and confirm.
3. The app saves the current settings first (`..._before-restore`), checks the backup is from the same board and Betaflight version, resets to defaults (not saved), and sends the backup.
4. Protected settings and the AUX3 camera-control modes stay as they are now, and your active PID profile is restored.
5. **Nothing is saved yet.** Check the tabs, then press **Save to FC**, or disconnect to throw the restore away.

## Journal
A running diary of everything that happened: connects, backups, each change (in words, with the profile), saves, ESC writes, radio writes, log imports and your own notes. Add a note any time, for example "new props, flew at the park, felt floaty".

**Bug report:** describe what went wrong and click **Make bug report**. The app writes a file with recent errors, the app version and your last backup's header. It **never includes your Claude API key**. Attach it to a GitHub issue.

[Back to the guide](README.md)
