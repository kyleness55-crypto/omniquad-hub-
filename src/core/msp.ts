/** MSP v1 framing ("$M<" request, "$M>" reply, "$M!" error). */

export const MSP = {
  API_VERSION: 1,
  FC_VARIANT: 2,
  FC_VERSION: 3,
  BOARD_INFO: 4,
  STATUS: 101,
  MOTOR: 104,
  RC: 105,
  BOXIDS: 119,
  BATTERY_STATE: 130,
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
