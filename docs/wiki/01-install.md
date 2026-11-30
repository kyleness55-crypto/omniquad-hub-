# Installing and updating

## Install
1. Open the [latest release](https://github.com/kyleness55-crypto/omniquad-hub-/releases/latest).
2. Download **OmniQuad-Hub-Setup-x.y.z.exe** and run it.
3. Windows SmartScreen may warn about an unknown publisher (the installer isn't code-signed). Click **More info**, then **Run anyway**.
4. Start OmniQuad Hub from the Start menu.

Needs Windows 10 or 11 (64-bit). Your flight controller uses the normal STM32 USB driver that Betaflight Configurator also uses, so there's nothing extra to install for normal use. Flashing firmware needs one more driver: see [Firmware Flasher](10-firmware-flasher.md).

## Updates
- The app checks GitHub for a new version when it starts.
- When one is found, a bar at the top shows the version and an **Install now** button, with a progress bar while it downloads.
- **Updates never install while the quad is connected.** Disconnect first.
- Your backups, logs, journal, presets and Claude key are kept. They live in `Documents\OmniQuad Hub`, not in the program folder.

## Uninstall
Use Windows **Settings > Apps**. Your `Documents\OmniQuad Hub` folder is left alone; delete it yourself if you want everything gone.

[Back to the guide](README.md)
