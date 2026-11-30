/** MSP v1 framing ("$M<" request, "$M>" reply, "$M!" error). */

export const MSP = {
  API_VERSION: 1,
  FC_VARIANT: 2,
  FC_VERSION: 3,
  BOARD_INFO: 4,
  STATUS: 101,
  RAW_IMU: 102,
  MOTOR: 104,
  RC: 105,
  RAW_GPS: 106,
  ATTITUDE: 108,
  ALTITUDE: 109,
  BOXIDS: 119,
  BATTERY_STATE: 130,
  MOTOR_TELEMETRY: 139,
  ACC_CALIBRATION: 205,
  SET_MOTOR: 214,
  SET_PASSTHROUGH: 245,
} as const;

export function encodeMspV1(cmd: number, payload: Uint8Array = new Uint8Array()): Uint8Array {
  if (payload.length > 255) throw new Error('MSP v1 payload too long');
  const out = new Uint8Array(6 + payload.length);
  out.set([0x24, 0x4d, 0x3c, payload.length, cmd]); // "$M<"
  out.set(payload, 5);
  let crc = payload.length ^ cmd;
  for (const b of payload) crc ^= b;
  out[5 + payload.length] = crc;
  return out;
}

export interface MspFrame {
  cmd: number;
  payload: Uint8Array;
  error: boolean;
}

/** Try to read one MSP v1 reply from the start of `buf` (skipping junk). */
export function decodeMspV1(buf: Uint8Array): { frame?: MspFrame; used: number } {
  for (let i = 0; i + 6 <= buf.length; i++) {
    if (buf[i] !== 0x24 || buf[i + 1] !== 0x4d) continue;
    const dir = buf[i + 2];
    if (dir !== 0x3e && dir !== 0x21) continue; // '>' or '!'
    const size = buf[i + 3];
    const cmd = buf[i + 4];
    if (i + 6 + size > buf.length) return { used: i }; // incomplete, wait for more
    const payload = buf.slice(i + 5, i + 5 + size);
    let crc = size ^ cmd;
    for (const b of payload) crc ^= b;
    if (crc !== buf[i + 5 + size]) continue; // bad checksum, keep scanning
    return { frame: { cmd, payload, error: dir === 0x21 }, used: i + 6 + size };
  }
  return { used: 0 };
}

export interface BatteryState {
  cellCount: number;
  voltage: number; // volts
  /** Betaflight battery state: 0 OK, 1 warning, 2 critical, 3 not present, 4 init (still measuring after boot). */
  state?: number;
}

/** MSP_BATTERY_STATE: u8 cells, u16 capacity, u8 legacy volts*10, u16 mAh, u16 amps*100, u8 state, u16 volts*100 */
export function parseBatteryState(p: Uint8Array): BatteryState {
  const cellCount = p[0] ?? 0;
  const voltage = p.length >= 11 ? (p[9] | (p[10] << 8)) / 100 : (p[3] ?? 0) / 10;
  const state = p.length >= 11 ? p[8] : undefined;
  return { cellCount, voltage, state };
}

export const BATTERY_STATE_INIT = 4;

/** True while the FC is still measuring the battery after a reboot (cell count and voltage not settled yet). */
export function batteryStillSettling(b: BatteryState, usbOnlyVolts: number): boolean {
  return b.state === BATTERY_STATE_INIT || (b.cellCount === 0 && b.voltage >= usbOnlyVolts);
}

/** MSP_RC: one uint16 per channel (1000-2000). */
export function parseRc(p: Uint8Array): number[] {
  const out: number[] = [];
  for (let i = 0; i + 1 < p.length; i += 2) out.push(p[i] | (p[i + 1] << 8));
  return out;
}

/**
 * MSP_STATUS flight mode flags: bit n is on when the n-th mode in MSP_BOXIDS is active.
 * First 32 bits at offset 6, then a count byte at 15 and that many extra bytes (Betaflight 4.x).
 */
export function activeBoxIds(status: Uint8Array, boxIds: number[]): number[] {
  const bits: number[] = [];
  for (let i = 0; i < 4; i++) bits.push(status[6 + i] ?? 0);
  const extra = (status[15] ?? 0) & 0x0f;
  for (let i = 0; i < extra; i++) bits.push(status[16 + i] ?? 0);
  return boxIds.filter((_, n) => (bits[n >> 3] ?? 0) & (1 << (n & 7)));
}

const i16 = (p: Uint8Array, o: number) => ((p[o] | (p[o + 1] << 8)) << 16) >> 16;
const u16 = (p: Uint8Array, o: number) => p[o] | (p[o + 1] << 8);
const i32 = (p: Uint8Array, o: number) => p[o] | (p[o + 1] << 8) | (p[o + 2] << 16) | (p[o + 3] << 24);

export interface Imu {
  /** g (1 = gravity). Betaflight sends the raw value; 2048 = 1 g on the ICM42688P and most current gyros. */
  acc: [number, number, number];
  /** deg/s */
  gyro: [number, number, number];
  mag: [number, number, number];
}

/** MSP_RAW_IMU: 3 x int16 acc (raw), 3 x int16 gyro (deg/s), 3 x int16 mag. */
export function parseRawImu(p: Uint8Array, acc1G = 2048): Imu {
  const v = Array.from({ length: 9 }, (_, i) => (p.length >= i * 2 + 2 ? i16(p, i * 2) : 0));
  return { acc: [v[0] / acc1G, v[1] / acc1G, v[2] / acc1G], gyro: [v[3], v[4], v[5]], mag: [v[6], v[7], v[8]] };
}

/** MSP_ATTITUDE: roll and pitch in tenths of a degree, yaw (heading) in degrees. */
export function parseAttitude(p: Uint8Array): { roll: number; pitch: number; yaw: number } {
  return { roll: i16(p, 0) / 10, pitch: i16(p, 2) / 10, yaw: i16(p, 4) };
}

/** MSP_ALTITUDE: int32 cm, int16 cm/s. */
export function parseAltitude(p: Uint8Array): { altitudeM: number; varioCms: number } {
  return { altitudeM: p.length >= 4 ? i32(p, 0) / 100 : 0, varioCms: p.length >= 6 ? i16(p, 4) : 0 };
}

export interface GpsData {
  fix: boolean;
  sats: number;
  lat: number;
  lon: number;
  altM: number;
  speedMs: number;
  courseDeg: number;
}

/** MSP_RAW_GPS: u8 fix, u8 sats, i32 lat*1e7, i32 lon*1e7, u16 alt m, u16 cm/s, u16 course*10. */
export function parseRawGps(p: Uint8Array): GpsData {
  if (p.length < 16) return { fix: false, sats: 0, lat: 0, lon: 0, altM: 0, speedMs: 0, courseDeg: 0 };
  return { fix: p[0] > 0, sats: p[1], lat: i32(p, 2) / 1e7, lon: i32(p, 6) / 1e7, altM: u16(p, 10), speedMs: u16(p, 12) / 100, courseDeg: u16(p, 14) / 10 };
}

/** MSP_MOTOR: 8 x u16 motor outputs in the 1000-2000 scale (0 = no motor). */
export function parseMotors(p: Uint8Array): number[] {
  const out: number[] = [];
  for (let i = 0; i + 1 < p.length; i += 2) out.push(u16(p, i));
  return out;
}

export interface MotorTelemetry {
  rpm: number;
  invalidPct: number;
  tempC: number;
}

/** MSP_MOTOR_TELEMETRY: u8 count, then per motor u32 rpm, u16 invalid (x0.01 %), u8 temp, u16 volts, u16 amps, u16 mAh. */
export function parseMotorTelemetry(p: Uint8Array): MotorTelemetry[] {
  const n = p[0] ?? 0;
  const out: MotorTelemetry[] = [];
  for (let i = 0; i < n; i++) {
    const o = 1 + i * 13;
    if (o + 13 > p.length) break;
    out.push({ rpm: (p[o] | (p[o + 1] << 8) | (p[o + 2] << 16) | (p[o + 3] << 24)) >>> 0, invalidPct: u16(p, o + 4) / 100, tempC: p[o + 6] });
  }
  return out;
}

/** MSP_SET_MOTOR payload: 8 x u16. */
export function encodeSetMotor(values: number[]): Uint8Array {
  const out = new Uint8Array(16);
  for (let i = 0; i < 8; i++) {
    const v = values[i] ?? 1000;
    out[i * 2] = v & 0xff;
    out[i * 2 + 1] = (v >> 8) & 0xff;
  }
  return out;
}
