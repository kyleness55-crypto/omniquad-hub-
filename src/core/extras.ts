/**
 * Settings Betaflight Configurator edits with checkboxes or small forms instead of plain numbers:
 * beeper/DShot beacon conditions, OSD warnings and statistics (bitmasks), OSD timers (packed) and
 * resource remapping. Names and orders from Betaflight 4.5 (beeper.c, osd.h, cli.c).
 */
import { DiffEntry } from './diff';

// ---------------- Beeper ----------------

/** Plain-words labels for beeper conditions (names as the CLI prints them). */
export const BEEPER_LABELS: Record<string, string> = {
  GYRO_CALIBRATED: 'Gyro calibrated', RX_LOST: 'Radio signal lost', RX_LOST_LANDING: 'Radio lost while landing (SOS)', DISARMING: 'Disarming',
  ARMING: 'Arming', ARMING_GPS_FIX: 'Arming with GPS fix', ARMING_GPS_NO_FIX: 'Arming without GPS fix', BAT_CRIT_LOW: 'Battery critically low',
  BAT_LOW: 'Battery low', GPS_STATUS: 'GPS satellite count', RX_SET: 'AUX beeper switch', ACC_CALIBRATION: 'Accelerometer calibrated',
  ACC_CALIBRATION_FAIL: 'Accelerometer calibration failed', READY_BEEP: 'Ready to arm', MULTI_BEEPS: 'Multi beeps', DISARM_REPEAT: 'Disarmed with throttle up (repeat)',
  ARMED: 'Armed with throttle down (repeat)', SYSTEM_INIT: 'Power on', ON_USB: 'When on USB power', BLACKBOX_ERASE: 'Blackbox erased',
  CRASH_FLIP: 'Turtle mode', CAM_CONNECTION_OPEN: 'Camera menu opened', CAM_CONNECTION_CLOSE: 'Camera menu closed', RC_SMOOTHING_INIT_FAIL: 'RC smoothing failed to start',
};

export interface BeeperState { name: string; label: string; on: boolean }

/** Beeper (or DShot beacon) conditions found in a dump, in the order printed. */
export function beeperStates(entries: DiffEntry[], cmd: 'beeper' | 'beacon'): BeeperState[] {
  return entries
    .filter((e) => e.key.startsWith(`${cmd} `))
    .map((e) => {
      const name = e.key.slice(cmd.length + 1);
      return { name, label: BEEPER_LABELS[name] ?? name, on: e.value === 'on' };
    });
}

/** Lines for changed conditions; refuses names the FC didn't list. */
export function beeperLines(cmd: 'beeper' | 'beacon', current: BeeperState[], changes: Record<string, boolean>): { lines: string[]; errors: string[] } {
  const lines: string[] = [];
  const errors: string[] = [];
  for (const [name, on] of Object.entries(changes)) {
    const cur = current.find((c) => c.name === name);
    if (!cur || !/^[A-Z0-9_]+$/.test(name)) {
      errors.push(`${name} isn't a ${cmd} condition on this FC.`);
      continue;
    }
    if (cur.on !== on) lines.push(`${cmd} ${on ? '' : '-'}${name}`);
  }
  return { lines, errors };
}

// ---------------- OSD warnings, statistics, timers ----------------

/** osdWarningsFlags_e order (bit n). */
export const OSD_WARNINGS: string[] = [
  'Arming disabled', 'Battery not full', 'Battery warning', 'Battery critical', 'Visual beeper', 'Turtle mode', 'ESC failure',
  'Core temperature', 'RC smoothing', 'Failsafe', 'Launch control', 'GPS rescue unavailable', 'GPS rescue disabled', 'RSSI',
  'Link quality', 'RSSI dBm', 'Over capacity', 'RSNR', 'CPU load',
];

/** osd_stats_e order (bit n). */
export const OSD_STATS: string[] = [
  'Date and time', 'Timer 1', 'Timer 2', 'Max speed', 'Max distance', 'Min battery', 'End battery', 'Battery', 'Min RSSI', 'Max current',
  'Used mAh', 'Max altitude', 'Blackbox', 'Blackbox log number', 'Max G-force', 'Max ESC temperature', 'Max ESC RPM', 'Min link quality',
  'Flight distance', 'Max FFT', 'Total flights', 'Total flight time', 'Total distance', 'Min RSSI dBm', 'Watt hours used', 'Min RSNR',
  'Best 3 laps', 'Best lap', 'Full throttle time', 'Full throttle count', 'Average throttle',
];

export const bitOn = (mask: number, bit: number) => ((mask >>> bit) & 1) === 1;
export function setBit(mask: number, bit: number, on: boolean): number {
  return (on ? mask | (1 << bit) : mask & ~(1 << bit)) >>> 0;
}

export const TIMER_SOURCES = ['On time', 'Total armed time', 'Last armed time', 'On time / armed time'];
export const TIMER_PRECISIONS = ['Seconds', 'Hundredths', 'Tenths'];

/** OSD_TIMER(src, prec, alarm) from osd.h. Alarm is in minutes (0 = none). */
export function decodeOsdTimer(v: number): { source: number; precision: number; alarm: number } {
  return { source: v & 0x0f, precision: (v >> 4) & 0x0f, alarm: (v >> 8) & 0xff };
}
export function encodeOsdTimer(t: { source: number; precision: number; alarm: number }): number {
  return (t.source & 0x0f) | ((t.precision & 0x0f) << 4) | ((t.alarm & 0xff) << 8);
}

// ---------------- Resources ----------------

export interface ResourceLine { fn: string; index: number; pin: string }

/** `resource MOTOR 1 B06` (pin NONE when unassigned). */
export function parseResource(line: string): ResourceLine | undefined {
  const m = line.trim().match(/^resource\s+([A-Z0-9_]+)\s+(\d+)\s+([A-Z]\d{2}|NONE)$/i);
  return m ? { fn: m[1].toUpperCase(), index: Number(m[2]), pin: m[3].toUpperCase() } : undefined;
}

/** Checks pin edits; returns lines. Warns (as errors) about a pin used twice. */
export function checkResourceEdits(current: ResourceLine[], edited: ResourceLine[]): { lines: string[]; errors: string[] } {
  const lines: string[] = [];
  const errors: string[] = [];
  const after = current.map((c) => edited.find((e) => e.fn === c.fn && e.index === c.index) ?? c);
  for (const e of edited) {
    const cur = current.find((c) => c.fn === e.fn && c.index === e.index);
    if (!cur) {
      errors.push(`${e.fn} ${e.index} isn't a resource on this FC.`);
      continue;
    }
    const pin = e.pin.trim().toUpperCase();
    if (!/^([A-H]\d{2}|NONE)$/.test(pin)) {
      errors.push(`${e.fn} ${e.index}: pin must look like B06, or NONE.`);
      continue;
    }
    if (pin === cur.pin) continue;
    const clash = after.find((o) => o !== e && o.pin === pin && pin !== 'NONE' && !(o.fn === e.fn && o.index === e.index));
    if (clash) errors.push(`${e.fn} ${e.index}: pin ${pin} is also used by ${clash.fn} ${clash.index}. Free it first (set it to NONE).`);
    lines.push(`resource ${e.fn} ${e.index} ${pin}`);
  }
  return { lines, errors };
}
