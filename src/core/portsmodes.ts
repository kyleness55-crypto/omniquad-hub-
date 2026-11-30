/**
 * Ports tab (`serial` lines) and Modes tab (`aux` lines), mirroring Betaflight Configurator.
 * IDs and bits from Betaflight 4.5.5 (io/serial.h, msp/msp_box.c).
 */
import { isProtectedAux, quadProfile } from './quadprofile';

// ---------------- Ports ----------------

export const PORT_NAMES: Record<number, string> = {
  0: 'UART1', 1: 'UART2', 2: 'UART3', 3: 'UART4', 4: 'UART5', 5: 'UART6', 6: 'UART7', 7: 'UART8', 8: 'UART9', 9: 'UART10',
  20: 'USB VCP', 30: 'SOFTSERIAL1', 31: 'SOFTSERIAL2', 40: 'LPUART1',
};

export const FN = {
  MSP: 1, GPS: 2, TELEMETRY_FRSKY_HUB: 4, TELEMETRY_HOTT: 8, TELEMETRY_LTM: 16, TELEMETRY_SMARTPORT: 32, RX_SERIAL: 64,
  BLACKBOX: 128, TELEMETRY_MAVLINK: 512, ESC_SENSOR: 1024, VTX_SMARTAUDIO: 2048, TELEMETRY_IBUS: 4096, VTX_TRAMP: 8192,
  RCDEVICE: 16384, LIDAR_TF: 32768, FRSKY_OSD: 65536, VTX_MSP: 131072,
} as const;

/** Configurator's column groups: each select picks one function bit (or none). */
export const PORT_GROUPS = {
  telemetry: { label: 'Telemetry', options: { Disabled: 0, FrSky: FN.TELEMETRY_FRSKY_HUB, HoTT: FN.TELEMETRY_HOTT, LTM: FN.TELEMETRY_LTM, SmartPort: FN.TELEMETRY_SMARTPORT, MAVLink: FN.TELEMETRY_MAVLINK, iBUS: FN.TELEMETRY_IBUS } },
  sensors: { label: 'Sensor input', options: { Disabled: 0, GPS: FN.GPS, 'ESC sensor': FN.ESC_SENSOR, 'TF Lidar': FN.LIDAR_TF } },
  peripherals: { label: 'Peripherals', options: { Disabled: 0, Blackbox: FN.BLACKBOX, 'VTX (SmartAudio)': FN.VTX_SMARTAUDIO, 'VTX (IRC Tramp)': FN.VTX_TRAMP, 'VTX (MSP + Displayport)': FN.VTX_MSP, 'RunCam device': FN.RCDEVICE, 'FrSky OSD': FN.FRSKY_OSD } },
} as const;

export const BAUDS = [0, 9600, 19200, 38400, 57600, 115200, 230400, 250000, 400000, 460800, 500000, 921600, 1000000, 1500000, 2000000, 2470000];

export interface SerialPortCfg {
  id: number;
  name: string;
  mask: number;
  mspBaud: number;
  gpsBaud: number;
  telemetryBaud: number;
  blackboxBaud: number;
}

export function parseSerial(line: string): SerialPortCfg | undefined {
  const m = line.trim().match(/^serial\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)/);
  if (!m) return undefined;
  const id = Number(m[1]);
  return { id, name: PORT_NAMES[id] ?? `Port ${id}`, mask: Number(m[2]), mspBaud: Number(m[3]), gpsBaud: Number(m[4]), telemetryBaud: Number(m[5]), blackboxBaud: Number(m[6]) };
}

export function serialLine(p: SerialPortCfg): string {
  return `serial ${p.id} ${p.mask} ${p.mspBaud} ${p.gpsBaud} ${p.telemetryBaud} ${p.blackboxBaud}`;
}

/** Plain words for a port's functions, e.g. "Serial RX" or "VTX (SmartAudio)". */
export function describeMask(mask: number): string[] {
  const out: string[] = [];
  if (mask & FN.MSP) out.push('MSP');
  if (mask & FN.RX_SERIAL) out.push('Serial RX');
  for (const g of Object.values(PORT_GROUPS)) for (const [label, bit] of Object.entries(g.options)) if (bit && mask & bit) out.push(label);
  return out;
}

/** Problems with a new set of ports, before anything is sent. */
export function checkPorts(ports: SerialPortCfg[]): string[] {
  const errs: string[] = [];
  const vcp = ports.find((p) => p.id === 20);
  if (vcp && !(vcp.mask & FN.MSP)) errs.push('USB VCP must keep MSP on, or the app (and Configurator) can no longer talk to the FC.');
  const rx = ports.filter((p) => p.mask & FN.RX_SERIAL);
  if (rx.length > 1) errs.push(`Serial RX is on ${rx.map((p) => p.name).join(' and ')}. Only one port can have it.`);
  for (const p of ports) {
    if (!BAUDS.includes(p.mspBaud) || !BAUDS.includes(p.gpsBaud) || !BAUDS.includes(p.telemetryBaud) || !BAUDS.includes(p.blackboxBaud)) errs.push(`${p.name}: unknown baud rate.`);
    for (const g of Object.values(PORT_GROUPS)) {
      const bits = Object.values(g.options).filter((b) => b && p.mask & b);
      if (bits.length > 1) errs.push(`${p.name}: only one ${g.label.toLowerCase()} function per port.`);
    }
  }
  return errs;
}

// ---------------- Modes ----------------

/** Betaflight 4.5.5 mode permanent IDs (what the CLI `aux` command uses). */
export const MODE_NAMES: Record<number, string> = {
  0: 'ARM', 1: 'ANGLE', 2: 'HORIZON', 4: 'ANTI GRAVITY', 5: 'MAG', 6: 'HEADFREE', 7: 'HEADADJ', 8: 'CAMSTAB', 12: 'PASSTHRU',
  13: 'BEEPER', 15: 'LEDLOW', 17: 'CALIB', 19: 'OSD DISABLE', 20: 'TELEMETRY', 23: 'SERVO1', 24: 'SERVO2', 25: 'SERVO3',
  26: 'BLACKBOX', 27: 'FAILSAFE', 28: 'AIR MODE', 29: '3D DISABLE / SWITCH', 30: 'FPV ANGLE MIX', 31: 'BLACKBOX ERASE',
  32: 'CAMERA CONTROL 1', 33: 'CAMERA CONTROL 2', 34: 'CAMERA CONTROL 3', 35: 'FLIP OVER AFTER CRASH', 36: 'PREARM',
  37: 'GPS BEEP SATELLITE COUNT', 39: 'VTX PIT MODE', 40: 'USER1', 41: 'USER2', 42: 'USER3', 43: 'USER4', 44: 'PID AUDIO',
  45: 'PARALYZE', 46: 'GPS RESCUE', 47: 'ACRO TRAINER', 48: 'VTX CONTROL DISABLE', 49: 'LAUNCH CONTROL', 50: 'MSP OVERRIDE',
  51: 'STICK COMMANDS DISABLE', 52: 'BEEPER MUTE', 53: 'READY', 54: 'LAP TIMER RESET',
};

export interface AuxRange {
  slot: number;
  modeId: number;
  channel: number; // 0 = AUX1
  start: number;
  end: number;
  logic: number; // 0 OR, 1 AND
  linkedTo: number;
}

export function parseAux(line: string): AuxRange | undefined {
  const m = line.trim().match(/^aux\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)(?:\s+(\d+))?(?:\s+(\d+))?/);
  if (!m) return undefined;
  return { slot: +m[1], modeId: +m[2], channel: +m[3], start: +m[4], end: +m[5], logic: Number(m[6] ?? 0), linkedTo: Number(m[7] ?? 0) };
}

export function auxLine(a: AuxRange): string {
  return `aux ${a.slot} ${a.modeId} ${a.channel} ${a.start} ${a.end} ${a.logic} ${a.linkedTo}`;
}

/** A slot is in use when its range is not empty. */
export function auxInUse(a: AuxRange): boolean {
  return a.end > a.start;
}

export function isLockedAux(a: AuxRange): boolean {
  return auxInUse(a) && isProtectedAux(a.channel);
}

/** Check edited mode ranges against the current ones. Returns the aux lines to send, or errors. */
export function checkAuxEdits(current: AuxRange[], edited: AuxRange[]): { lines: string[]; errors: string[] } {
  const lines: string[] = [];
  const errors: string[] = [];
  const bySlot = new Map(current.map((a) => [a.slot, a]));
  for (const e of edited) {
    const c = bySlot.get(e.slot);
    if (c && auxLine(c) === auxLine(e)) continue;
    if (c && isLockedAux(c)) {
      errors.push(`Slot ${e.slot} (${MODE_NAMES[c.modeId] ?? c.modeId} on AUX${c.channel + 1}) is locked in your My quad profile.`);
      continue;
    }
    if (auxInUse(e) && isProtectedAux(e.channel)) {
      errors.push(`AUX${e.channel + 1} is reserved for your ${quadProfile().protectedAux.find((x) => x.channel === e.channel)?.label ?? 'locked'} modes.`);
      continue;
    }
    if (!(e.modeId in MODE_NAMES)) errors.push(`Unknown mode ${e.modeId}.`);
    else if (e.start < 900 || e.end > 2100 || e.start > e.end || e.start % 25 || e.end % 25) errors.push(`${MODE_NAMES[e.modeId]}: range must be 900–2100 in steps of 25.`);
    else if (e.channel < 0 || e.channel > 13) errors.push(`${MODE_NAMES[e.modeId]}: channel must be AUX1–AUX14.`);
    else lines.push(auxLine(e));
  }
  return { lines, errors };
}

// ---------------- OSD elements ----------------

/** 4.5 element position: x bits 0-4 (+bit 10 for HD), y bits 5-9, profile flags from bit 11. */
export function decodeOsdPos(v: number): { x: number; y: number; visible: boolean } {
  const x = (v & 0x1f) | ((v >> 10) & 1 ? 0x20 : 0);
  const y = (v >> 5) & 0x1f;
  return { x, y, visible: (v & (1 << 11)) !== 0 };
}

export function encodeOsdPos(x: number, y: number, visible: boolean, old = 0): number {
  const keepProfiles = old & ~(0x7ff | (1 << 11)); // keep OSD profile 2/3 flags as they are
  return keepProfiles | (visible ? 1 << 11 : 0) | ((x & 0x20 ? 1 : 0) << 10) | ((y & 0x1f) << 5) | (x & 0x1f);
}
