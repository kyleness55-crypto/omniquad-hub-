# Compatibility

What hardware and firmware each part of OmniQuad Hub works with. In the app, every tab has a **Works with** badge next to its title: hover it for the short version, click it to jump to the **Compatibility** section at the bottom of that tab.

| Mark | Meaning |
|---|---|
| ✔ | Works, tried on real hardware |
| ✓ | Works, not yet tried on real hardware |
| 👁 | Read only |
| 📖 | Step-by-step guide only |
| … | Not yet |
| ✕ | Not supported |

## Flight controller

Betaflight 4.5 on STM32 boards over USB. Other Betaflight versions: read only. Not INAV or ArduPilot.

| Status | Hardware / firmware | Notes |
|---|---|---|
| ✓ Works, not yet tried on real hardware | Betaflight 4.5.x on STM32 F4 / F7 / H7 / G4 boards (USB) | Any board Betaflight 4.5 runs on, found by its STM32 USB ID. |
| ✔ Works, tried on real hardware | SpeedyBee F405 V4, Betaflight 4.5.5 | Connect, backup, CLI and settings changes. |
| 👁 Read only | Betaflight 4.4 or older, or 4.6+ | You can look and back up. Update with the Firmware Flasher to change settings. |
| … Not yet | AT32 F435 boards (Betaflight) | Their USB ID is different, so Connect does not find them yet. |
| … Not yet | Bluetooth or WiFi connection (e.g. SpeedyBee app link) | USB cable only for now. |
| ✕ Not supported | INAV, ArduPilot, Emuflight, KISS | Different firmware with different settings. |

## Receiver

Any receiver Betaflight supports: ExpressLRS/Crossfire (CRSF), SBUS, Ghost and others.

| Status | Hardware / firmware | Notes |
|---|---|---|
| ✓ Works, not yet tried on real hardware | ExpressLRS and TBS Crossfire (CRSF) | e.g. HappyModel EP1/EP2, RadioMaster RP1/RP2, BetaFPV ELRS receivers. |
| ✓ Works, not yet tried on real hardware | SBUS, IBUS, Ghost, Spektrum (serial) and other Betaflight receivers | Settings come from Betaflight, so anything it supports shows here. |
| 👁 Read only | Betaflight 4.4 or older, or 4.6+ | You can look and back up. Update with the Firmware Flasher to change settings. |
| … Not yet | AT32 F435 boards (Betaflight) | Their USB ID is different, so Connect does not find them yet. |
| … Not yet | Bluetooth or WiFi connection (e.g. SpeedyBee app link) | USB cable only for now. |
| ✕ Not supported | INAV, ArduPilot, Emuflight, KISS | Different firmware with different settings. |

## Motors and motor test

DShot ESCs on Betaflight. Motor test capped at 35% with props off.

| Status | Hardware / firmware | Notes |
|---|---|---|
| ✓ Works, not yet tried on real hardware | DShot 150/300/600, bidirectional DShot (RPM filter) |  |
| ✓ Works, not yet tried on real hardware | Any 4-in-1 or single ESCs Betaflight drives (BLHeli_S, Bluejay, BLHeli_32, AM32) | The motor test goes through Betaflight, so the ESC firmware does not matter here. |
| ✓ Works, not yet tried on real hardware | Multishot / Oneshot / PWM | Shown and editable; not something a modern quad needs. |

## OSD

Analog OSD (PAL/NTSC). HD OSD canvas (DJI, Walksnail, HDZero) not drawn yet.

| Status | Hardware / firmware | Notes |
|---|---|---|
| ✓ Works, not yet tried on real hardware | Analog OSD chip (MAX7456 / AT7456), PAL and NTSC |  |
| … Not yet | HD systems over MSP DisplayPort (DJI O3/O4, Walksnail, HDZero) | Settings work through Betaflight, but the preview only draws the analog grid. |

## Video transmitter

Analog VTX with SmartAudio or Tramp. HD systems: settings via Betaflight, untested.

| Status | Hardware / firmware | Notes |
|---|---|---|
| ✔ Works, tried on real hardware | Analog VTX with SmartAudio (e.g. AKK, Rush, TBS Unify) | AKK X2-Ultimate: power ranges and pit mode set through the app. |
| ✓ Works, not yet tried on real hardware | Analog VTX with IRC Tramp |  |
| ✓ Works, not yet tried on real hardware | MSP VTX (HDZero, Walksnail, DJI O4 with MSP VTX) | Uses the same vtxtable; not tried on real hardware. |
| ✕ Not supported | DJI O3 / Vista band and power | Set in the DJI goggles, not by Betaflight. |

## GPS

Any GPS Betaflight supports (u-blox, NMEA).

| Status | Hardware / firmware | Notes |
|---|---|---|
| ✓ Works, not yet tried on real hardware | u-blox M8/M10 GPS modules |  |
| ✓ Works, not yet tried on real hardware | NMEA GPS modules |  |

## LED strip

WS2812 LEDs wired to the flight controller.

| Status | Hardware / firmware | Notes |
|---|---|---|
| ✓ Works, not yet tried on real hardware | WS2812 / addressable LEDs on the FC LED pad |  |

## Firmware Flasher

Betaflight on STM32 boards through the USB bootloader (DFU). Needs the WinUSB driver once.

| Status | Hardware / firmware | Notes |
|---|---|---|
| ✓ Works, not yet tried on real hardware | STM32 F4 / F7 / H7 / G4 boards, USB bootloader (DFU) | Needs the WinUSB driver for "STM32 BOOTLOADER" (ImpulseRC Driver Fixer). |
| ✓ Works, not yet tried on real hardware | Cloud builds from the Betaflight build server, or a local .hex |  |
| … Not yet | AT32 F435 boards |  |
| ✕ Not supported | Boards that only flash over a serial (UART) bootloader |  |
| ✕ Not supported | INAV, ArduPilot firmware |  |

## ESCs

Bluejay: settings, songs, flashing. BLHeli_S: read and flash to Bluejay. Not BLHeli_32 or AM32 yet.

| Status | Hardware / firmware | Notes |
|---|---|---|
| ✓ Works, not yet tried on real hardware | Bluejay 0.19 - 0.21 (layouts 200-209) on SiLabs EFM8 ESCs | Settings, startup songs, restore from backup. e.g. AERO SELFIE 60A 4-in-1 (J-H-70). |
| ✓ Works, not yet tried on real hardware | BLHeli_S on SiLabs EFM8 BB1 / BB2 | Read; flash it to Bluejay to edit settings and songs. |
| ✓ Works, not yet tried on real hardware | Bluejay flashing (EFM8 BB1 / BB2) | One ESC at a time, layout and chip checked. |
| … Not yet | Older SiLabs C8051 (BLHeli_S on F330/F390) |  |
| … Not yet | AM32 (ARM ESCs) |  |
| ✕ Not supported | BLHeli_32 | Closed firmware, no longer developed. |
| ✕ Not supported | Atmel BLHeli (very old ESCs), KISS ESCs |  |

## Radio

EdgeTX 2.6+ radios over USB Storage (TX12, Zorro, Boxer, Pocket, TX16S, Jumper and more). Not OpenTX.

| Status | Hardware / firmware | Notes |
|---|---|---|
| ✓ Works, not yet tried on real hardware | EdgeTX 2.6 or newer (YAML models) | RadioMaster TX12, TX12 MK II, Zorro, Boxer, Pocket, MT12, GX12, TX16S; Jumper T-Pro, T-Lite, T20, T14, T15; BetaFPV LiteRadio 3 Pro; iFlight Commando 8. |
| ✓ Works, not yet tried on real hardware | Joystick view: any radio in USB Joystick (HID) mode |  |
| 📖 Step-by-step guide only | ExpressLRS module settings (packet rate, power) | Step-by-step for the radio ELRS script; the PC cannot reach the module through USB. |
| ✕ Not supported | OpenTX (binary model files) | Update the radio to EdgeTX. |
| ✕ Not supported | FrSky Ethos, Futaba, Spektrum, FlySky radios |  |

## ExpressLRS

ExpressLRS 3.x receivers and TX modules with WiFi (ESP8285 and ESP32 based), through their WiFi web page.

| Status | Hardware / firmware | Notes |
|---|---|---|
| ✓ Works, not yet tried on real hardware | Binding phrase check (UID) | Works for any ExpressLRS version; no hardware needed. |
| ✓ Works, not yet tried on real hardware | Read receiver hardware, version, domain and UID over WiFi | ExpressLRS 3.x web page (/target, /options.json). |
| ✓ Works, not yet tried on real hardware | Firmware update over WiFi | You bring the .bin / .bin.gz from ExpressLRS Configurator; the app checks it is for your receiver and never forces. |
| ✕ Not supported | Firmware update through the flight controller (USB passthrough) | Planned later. |
| ✕ Not supported | STM32 receivers without WiFi (older R9, some 900 MHz) |  |

## Blackbox logs

Betaflight blackbox logs (.BFL / .BBL) from SD card or flash.

| Status | Hardware / firmware | Notes |
|---|---|---|
| ✓ Works, not yet tried on real hardware | Betaflight 4.x blackbox logs (.BFL, .BBL, .TXT) | Several flights in one file are split out. |
| ✓ Works, not yet tried on real hardware | Goggle DVR video for sync (MP4, and other formats Windows can play) |  |
| ✕ Not supported | INAV / ArduPilot logs |  |

## Parts

Any frame, motor, prop, battery: pick from the list or add your own (Claude can add parts).

| Status | Hardware / firmware | Notes |
|---|---|---|
| ✓ Works, not yet tried on real hardware | Parts library (frames, motors, props, FCs, ESCs, cameras, VTX, receivers, batteries) | Add anything with Claude or by hand; unknown values stay blank. |
| ✓ Works, not yet tried on real hardware | Weight, thrust, flight time estimates | Estimates from datasheets: weigh the real quad for exact numbers. |

## Presets

Official Betaflight presets for 4.5, plus your own.

| Status | Hardware / firmware | Notes |
|---|---|---|
| ✓ Works, not yet tried on real hardware | betaflight/firmware-presets (4.5 presets) | aux, serial and resource lines are always skipped. |
| ✓ Works, not yet tried on real hardware | Your own presets |  |

[Back to the guide](README.md)
