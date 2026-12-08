/**
 * What hardware and firmware each part of the app works with. Shown as a "Works with" badge on
 * each tab (hover for the short version) and a Compatibility section at the bottom of the tab.
 *
 * Keep this honest: 'tested' only for things tried on real hardware, 'built' for things that are
 * implemented and unit tested but not yet tried on real hardware.
 */

export type CompatStatus = 'tested' | 'built' | 'readonly' | 'guide' | 'notyet' | 'no';

export interface CompatRow {
  item: string;
  status: CompatStatus;
  note?: string;
}

export interface CompatGroup {
  id: string;
  title: string;
  /** One line for the hover popup. */
  short: string;
  rows: CompatRow[];
}

export const COMPAT_LABELS: Record<CompatStatus, string> = {
  tested: 'Works, tried on real hardware',
  built: 'Works, not yet tried on real hardware',
  readonly: 'Read only',
  guide: 'Step-by-step guide only',
  notyet: 'Not yet',
  no: 'Not supported',
};

const FC_BASE: CompatRow[] = [
  { item: 'Betaflight 4.5.x on STM32 F4 / F7 / H7 / G4 boards (USB)', status: 'built', note: 'Any board Betaflight 4.5 runs on, found by its STM32 USB ID.' },
  { item: 'SpeedyBee F405 V4, Betaflight 4.5.5', status: 'tested', note: 'Connect, backup, CLI and settings changes.' },
  { item: 'Betaflight 4.4 or older, or 4.6+', status: 'readonly', note: 'You can look and back up. Update with the Firmware Flasher to change settings.' },
  { item: 'AT32 F435 boards (Betaflight)', status: 'notyet', note: 'Their USB ID is different, so Connect does not find them yet.' },
  { item: 'Bluetooth or WiFi connection (e.g. SpeedyBee app link)', status: 'notyet', note: 'USB cable only for now.' },
  { item: 'INAV, ArduPilot, Emuflight, KISS', status: 'no', note: 'Different firmware with different settings.' },
];

export const COMPAT: CompatGroup[] = [
  {
    id: 'fc',
    title: 'Flight controller',
    short: 'Betaflight 4.5 on STM32 boards over USB. Other Betaflight versions: read only. Not INAV or ArduPilot.',
    rows: FC_BASE,
  },
  {
    id: 'receiver',
    title: 'Receiver',
    short: 'Any receiver Betaflight supports: ExpressLRS/Crossfire (CRSF), SBUS, Ghost and others.',
    rows: [
      { item: 'ExpressLRS and TBS Crossfire (CRSF)', status: 'built', note: 'e.g. HappyModel EP1/EP2, RadioMaster RP1/RP2, BetaFPV ELRS receivers.' },
      { item: 'SBUS, IBUS, Ghost, Spektrum (serial) and other Betaflight receivers', status: 'built', note: 'Settings come from Betaflight, so anything it supports shows here.' },
      ...FC_BASE.slice(2),
    ],
  },
  {
    id: 'motors',
    title: 'Motors and motor test',
    short: 'DShot ESCs on Betaflight. Motor test capped at 35% with props off.',
    rows: [
      { item: 'DShot 150/300/600, bidirectional DShot (RPM filter)', status: 'built' },
      { item: 'Any 4-in-1 or single ESCs Betaflight drives (BLHeli_S, Bluejay, BLHeli_32, AM32)', status: 'built', note: 'The motor test goes through Betaflight, so the ESC firmware does not matter here.' },
      { item: 'Multishot / Oneshot / PWM', status: 'built', note: 'Shown and editable; not something a modern quad needs.' },
    ],
  },
  {
    id: 'osd',
    title: 'OSD',
    short: 'Analog OSD (PAL/NTSC). HD OSD canvas (DJI, Walksnail, HDZero) not drawn yet.',
    rows: [
      { item: 'Analog OSD chip (MAX7456 / AT7456), PAL and NTSC', status: 'built' },
      { item: 'HD systems over MSP DisplayPort (DJI O3/O4, Walksnail, HDZero)', status: 'notyet', note: 'Settings work through Betaflight, but the preview only draws the analog grid.' },
    ],
  },
  {
    id: 'vtx',
    title: 'Video transmitter',
    short: 'Analog VTX with SmartAudio or Tramp. HD systems: settings via Betaflight, untested.',
    rows: [
      { item: 'Analog VTX with SmartAudio (e.g. AKK, Rush, TBS Unify)', status: 'tested', note: 'AKK X2-Ultimate: power ranges and pit mode set through the app.' },
      { item: 'Analog VTX with IRC Tramp', status: 'built' },
      { item: 'MSP VTX (HDZero, Walksnail, DJI O4 with MSP VTX)', status: 'built', note: 'Uses the same vtxtable; not tried on real hardware.' },
      { item: 'DJI O3 / Vista band and power', status: 'no', note: 'Set in the DJI goggles, not by Betaflight.' },
    ],
  },
  {
    id: 'gps',
    title: 'GPS',
    short: 'Any GPS Betaflight supports (u-blox, NMEA).',
    rows: [
      { item: 'u-blox M8/M10 GPS modules', status: 'built' },
      { item: 'NMEA GPS modules', status: 'built' },
    ],
  },
  {
    id: 'ledstrip',
    title: 'LED strip',
    short: 'WS2812 LEDs wired to the flight controller.',
    rows: [{ item: 'WS2812 / addressable LEDs on the FC LED pad', status: 'built' }],
  },
  {
    id: 'flasher',
    title: 'Firmware Flasher',
    short: 'Betaflight on STM32 boards through the USB bootloader (DFU). Needs the WinUSB driver once.',
    rows: [
      { item: 'STM32 F4 / F7 / H7 / G4 boards, USB bootloader (DFU)', status: 'built', note: 'Needs the WinUSB driver for "STM32 BOOTLOADER" (ImpulseRC Driver Fixer).' },
      { item: 'Cloud builds from the Betaflight build server, or a local .hex', status: 'built' },
      { item: 'AT32 F435 boards', status: 'notyet' },
      { item: 'Boards that only flash over a serial (UART) bootloader', status: 'no' },
      { item: 'INAV, ArduPilot firmware', status: 'no' },
    ],
  },
  {
    id: 'esc',
    title: 'ESCs',
    short: 'Bluejay: settings, songs, flashing. BLHeli_S: read and flash to Bluejay. Not BLHeli_32 or AM32 yet.',
    rows: [
      { item: 'Bluejay 0.19 - 0.21 (layouts 200-209) on SiLabs EFM8 ESCs', status: 'built', note: 'Settings, startup songs, restore from backup. e.g. AERO SELFIE 60A 4-in-1 (J-H-70).' },
      { item: 'BLHeli_S on SiLabs EFM8 BB1 / BB2', status: 'built', note: 'Read; flash it to Bluejay to edit settings and songs.' },
      { item: 'Bluejay flashing (EFM8 BB1 / BB2)', status: 'built', note: 'One ESC at a time, layout and chip checked.' },
      { item: 'Older SiLabs C8051 (BLHeli_S on F330/F390)', status: 'notyet' },
      { item: 'AM32 (ARM ESCs)', status: 'notyet' },
      { item: 'BLHeli_32', status: 'no', note: 'Closed firmware, no longer developed.' },
      { item: 'Atmel BLHeli (very old ESCs), KISS ESCs', status: 'no' },
    ],
  },
  {
    id: 'radio',
    title: 'Radio',
    short: 'EdgeTX 2.6+ radios over USB Storage (TX12, Zorro, Boxer, Pocket, TX16S, Jumper and more). Not OpenTX.',
    rows: [
      { item: 'EdgeTX 2.6 or newer (YAML models)', status: 'built', note: 'RadioMaster TX12, TX12 MK II, Zorro, Boxer, Pocket, MT12, GX12, TX16S; Jumper T-Pro, T-Lite, T20, T14, T15; BetaFPV LiteRadio 3 Pro; iFlight Commando 8.' },
      { item: 'Joystick view: any radio in USB Joystick (HID) mode', status: 'built' },
      { item: 'ExpressLRS module settings (packet rate, power)', status: 'guide', note: 'Step-by-step for the radio ELRS script; the PC cannot reach the module through USB.' },
      { item: 'OpenTX (binary model files)', status: 'no', note: 'Update the radio to EdgeTX.' },
      { item: 'FrSky Ethos, Futaba, Spektrum, FlySky radios', status: 'no' },
    ],
  },
  {
    id: 'elrs',
    title: 'ExpressLRS',
    short: 'ExpressLRS 3.x receivers and TX modules with WiFi (ESP8285 and ESP32 based), through their WiFi web page.',
    rows: [
      { item: 'Binding phrase check (UID)', status: 'built', note: 'Works for any ExpressLRS version; no hardware needed.' },
      { item: 'Read receiver hardware, version, domain and UID over WiFi', status: 'built', note: 'ExpressLRS 3.x web page (/target, /options.json).' },
      { item: 'Firmware update over WiFi', status: 'built', note: 'You bring the .bin / .bin.gz from ExpressLRS Configurator; the app checks it is for your receiver and never forces.' },
      { item: 'Firmware update through the flight controller (USB passthrough)', status: 'no', note: 'Planned later.' },
      { item: 'STM32 receivers without WiFi (older R9, some 900 MHz)', status: 'no' },
    ],
  },
  {
    id: 'logs',
    title: 'Blackbox logs',
    short: 'Betaflight blackbox logs (.BFL / .BBL) from SD card or flash.',
    rows: [
      { item: 'Betaflight 4.x blackbox logs (.BFL, .BBL, .TXT)', status: 'built', note: 'Several flights in one file are split out.' },
      { item: 'Goggle DVR video for sync (MP4, and other formats Windows can play)', status: 'built' },
      { item: 'INAV / ArduPilot logs', status: 'no' },
    ],
  },
  {
    id: 'parts',
    title: 'Parts',
    short: 'Any frame, motor, prop, battery: pick from the list or add your own (Claude can add parts).',
    rows: [
      { item: 'Parts library (frames, motors, props, FCs, ESCs, cameras, VTX, receivers, batteries)', status: 'built', note: 'Add anything with Claude or by hand; unknown values stay blank.' },
      { item: 'Weight, thrust, flight time estimates', status: 'built', note: 'Estimates from datasheets: weigh the real quad for exact numbers.' },
    ],
  },
  {
    id: 'presets',
    title: 'Presets',
    short: 'Official Betaflight presets for 4.5, plus your own.',
    rows: [
      { item: 'betaflight/firmware-presets (4.5 presets)', status: 'built', note: 'aux, serial and resource lines are always skipped.' },
      { item: 'Your own presets', status: 'built' },
    ],
  },
];

/** Which group each tab shows. Tabs not listed show none. */
export const TAB_COMPAT: Record<string, string> = {
  setup: 'fc', ports: 'fc', configuration: 'fc', power: 'fc', failsafe: 'fc', pid: 'fc', modes: 'fc', adjustments: 'fc', sensors: 'fc', blackbox: 'fc', cli: 'fc', backups: 'fc',
  receiver: 'receiver', motors: 'motors', osd: 'osd', vtx: 'vtx', gps: 'gps', ledstrip: 'ledstrip',
  firmware: 'flasher', esc: 'esc', radio: 'radio', elrs: 'elrs', logs: 'logs', build: 'parts', build3d: 'parts', presets: 'presets',
};
