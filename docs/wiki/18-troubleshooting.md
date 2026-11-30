# Troubleshooting

### "Port is busy" or the quad isn't found
- Close Betaflight Configurator, ESC Configurator, any browser tab using the quad, and the SpeedyBee app. Only one program can use the port.
- Try another USB cable. Many cables are charge-only. Also try another USB port.
- Check Device Manager: the flight controller shows under **Ports (COM & LPT)** as "STM Virtual COM Port".

### The PID profile badge is red / battery shows 1S
USB went in before the battery. Unplug everything, plug the **battery first**, then USB, and connect again.

### Connected read only
The firmware isn't Betaflight 4.5.x. Update it with the [Firmware Flasher](10-firmware-flasher.md), or use Configurator for that version.

### The flight controller restarted when I opened a tab
Live views (Setup model, Sensors, Receiver, Modes, Motors) and leaving the CLI restart the flight controller once, the same as in Configurator. Save or discard your changes first.

### Flashing: "didn't show up in bootloader mode"
Install the WinUSB driver for STM32 BOOTLOADER with ImpulseRC Driver Fixer, then try again. Nothing was written.

### ESC mode finds fewer ESCs than motors
Make sure the battery is plugged in (ESCs need power). Check the ESC signal wires. Switch back to Betaflight mode and try ESC mode again.

### Radio isn't found
Pick **USB Storage (SD)** on the radio screen. Joystick and Serial modes don't show the SD card. Wait for Windows to show the drive, then click Connect, or use **Pick the drive myself…**. EdgeTX 2.6 or newer is needed.

### Radio change didn't show up on the radio
Unplug the USB cable after writing; the radio reloads its files when USB Storage ends. Make sure you edited the model that's selected on the radio.

### A switch does the wrong thing on the quad
Open the Radio tab with the quad connected and look at **Check against Betaflight**. Flip the switch and see which position lights up and which mode it turns on. Fix it either in the radio's channel mapping or in the Modes tab.

### Updates don't appear
Updates only install when the quad is **disconnected**. The app checks GitHub when it starts. You can always download the latest installer from Releases and run it over the top.

### Something else
Make a bug report on the Journal tab and open an issue on GitHub with the file attached.

[Back to the guide](README.md)
