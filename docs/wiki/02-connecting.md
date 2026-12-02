# Connecting your quad

## Before you plug in
- **Props off** whenever the quad is on the bench.
- **Battery first, then USB.** If USB goes in first, the flight controller can count the cells wrong (6S reads as 1S). It then picks the wrong PID profile and wrong battery warnings. The app checks for this and tells you if it happened.
- Close **Betaflight Configurator, ESC Configurator, browser tabs that use WebSerial, and the SpeedyBee app**. Only one program can use the USB port at a time.

## The Mode dropdown
At the top right:

| Mode | Use it for |
|---|---|
| **Betaflight** | All the flight controller tabs: setup, tuning, modes, OSD, CLI and more |
| **Betaflight (Bluetooth)** | The same tabs over the FC's Bluetooth (for example a SpeedyBee F405 V4), no cable. Plug the battery in (the Bluetooth module needs power) and close the SpeedyBee phone app first. The app picks the first flight controller it finds. Slower than USB, so reading settings takes longer. ESC mode and flashing need USB. |
| **ESC** | Reading and writing ESC settings, startup songs and Bluejay flashing (through the flight controller) |
| **Radio (EdgeTX)** | Your radio's models over USB Storage. See [Radio tab](14-radio.md) |
| **Practice (no quad)** | A pretend quad made from your real settings, so you can explore safely |

Pick a mode and click **Connect**.

## What happens when you connect
1. The app finds the flight controller's USB port by itself (STM32 virtual COM port).
2. It reads the board, firmware version, battery cell count and voltage, and the active PID profile.
3. It saves a full backup (`diff all`) to `Documents\OmniQuad Hub\backups`.
4. The Setup tab opens with what it found.

The top bar shows the connection and a **PID profile** badge. Green means your normal profile is active. Red means the flight controller picked another profile, usually because USB went in before the battery.

### Firmware support
OmniQuad Hub is made for **Betaflight 4.5.x**. On other versions it connects **read only**, so you can look around and back up but not change anything. The [Firmware Flasher](10-firmware-flasher.md) can update you to 4.5.

## Switching between Betaflight and ESC mode
ESC mode puts the flight controller into "passthrough", which locks it until it restarts. Switching modes restarts the flight controller and reconnects by itself. If you have unsaved changes, the app asks first.

## Disconnecting
Click **Disconnect**. Unsaved changes are thrown away (the app warns you). The flight controller restarts, as it does in Configurator.

## Practice mode
- Pick **Practice (no quad)** and click Connect. A yellow banner shows you're practising.
- It's built from a snapshot of your real quad, which the app takes quietly each time you connect. If no snapshot exists yet, it uses your latest backup and Betaflight defaults, and tells you some values are placeholders.
- Everything works like the real thing, including Save and the CLI, but **nothing reaches your real quad**.
- The banner has pretend AUX switches, so you can see modes turn on.
- Click **Stop practice** to leave.
- **Saved quads:** each quad you save on the Home tab (see below) gets its own **Practice (name)** entry in the Mode list. Practising on it uses that quad's settings and its own My quad locks.

## Saved quads (Home tab)
- **Save this quad** stores the current quad under a name: its My quad rules, the settings the app last saw (for practice mode), and its Wiring pictures and labels. Saving again with the same name replaces it.
- **Switch to** makes a saved quad the current one. Your current quad is saved first under its own name, so nothing is lost. Nothing is sent to any quad. Disconnect first.
- **Delete** removes a saved quad and its pictures. It can't be undone.
- Connecting a quad still updates the current quad's settings snapshot. Save it again when you want the saved copy updated.

[Back to the guide](README.md)
