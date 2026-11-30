# Firmware Flasher

Updates Betaflight on the flight controller. Your settings are backed up first and put back afterwards.

## One-time driver setup (Windows)
Flashing uses the board's **bootloader (DFU)** mode, which needs the **WinUSB** driver for "STM32 BOOTLOADER". This is the same requirement as Betaflight Configurator. Run **ImpulseRC Driver Fixer** (or Zadig) once with the board in bootloader mode. Normal connecting doesn't need this.

## Flashing
1. Connect in Betaflight mode so the app knows your board and saves a backup.
2. **Choose firmware:**
   - **Cloud build:** pick the target (detected from your board) and release. Build options (radio protocol, OSD and so on) are pre-ticked to match the firmware on your board now. The Betaflight build server builds it for you.
   - **Local file:** pick a `.hex` you already have.
3. The app checks the firmware is for **your** board. A wrong target is refused.
4. Click **Flash**. The app saves a `diff all`, puts the board into bootloader mode, erases, writes and **reads back** to check.
   - **Full chip erase** is off by default. Leave it off unless told otherwise.
   - Don't unplug during flashing.
5. When it finishes, reconnect and click **Restore settings**. Your backup is put back (protected settings stay as they were). Check the tabs, then **Save**.

## If something goes wrong
- **"Didn't show up in bootloader mode":** install the WinUSB driver (see above). Nothing was written.
- **Board stuck in bootloader:** unplug USB and plug it back in, and it starts normally if it was never erased. If it was erased, just flash again. The bootloader itself can't be overwritten.
- The flasher never removes read protection from the chip.

[Back to the guide](README.md)
