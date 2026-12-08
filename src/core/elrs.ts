/**
 * ExpressLRS helpers: binding phrase -> UID (the same hash ExpressLRS uses), reading what a receiver
 * reports over its WiFi web page, and checking a firmware file is for that receiver before it is sent.
 * The receiver's web API (/target, /options.json, /update) is ExpressLRS 3.x (GPL-3); this is our own code.
 */

// ---- MD5 (small, dependency free: works the same on Windows and in the Android build) ----
const S = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
const K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0);

export function md5(data: Uint8Array): Uint8Array {
  const len = data.length;
  const total = (((len + 8) >> 6) + 1) * 64;
  const buf = new Uint8Array(total);
  buf.set(data);
  buf[len] = 0x80;
  const bits = len * 8;
  const dv = new DataView(buf.buffer);
  dv.setUint32(total - 8, bits >>> 0, true);
  dv.setUint32(total - 4, Math.floor(bits / 2 ** 32), true);
  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  const M = new Uint32Array(16);
  for (let off = 0; off < total; off += 64) {
    for (let i = 0; i < 16; i++) M[i] = dv.getUint32(off + i * 4, true);
    let A = a0, B = b0, C = c0, D = d0;
    for (let i = 0; i < 64; i++) {
      let F: number, g: number;
      if (i < 16) { F = (B & C) | (~B & D); g = i; }
      else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
      else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
      else { F = C ^ (B | ~D); g = (7 * i) % 16; }
      F = (F + A + K[i] + M[g]) >>> 0;
      A = D; D = C; C = B;
      B = (B + ((F << S[i]) | (F >>> (32 - S[i])))) >>> 0;
    }
    a0 = (a0 + A) >>> 0; b0 = (b0 + B) >>> 0; c0 = (c0 + C) >>> 0; d0 = (d0 + D) >>> 0;
  }
  const out = new Uint8Array(16);
  const ov = new DataView(out.buffer);
  [a0, b0, c0, d0].forEach((v, i) => ov.setUint32(i * 4, v, true));
  return out;
}

/**
 * The 6-byte binding UID ExpressLRS makes from a binding phrase: the first 6 bytes of
 * MD5(`-DMY_BINDING_PHRASE="<phrase>"`). Like the ExpressLRS web page, a list of up to 6 numbers
 * (e.g. "1,2,3,4,5,6") is taken as the UID itself.
 */
export function bindingUid(phrase: string): number[] {
  const t = phrase.trim();
  if (/^\d{1,3}(\s*,\s*\d{1,3}){0,5}$/.test(t)) {
    const nums = t.split(',').map((x) => Number(x.trim()));
    if (nums.every((n) => n <= 255)) {
      while (nums.length < 6) nums.unshift(0);
      return nums;
    }
  }
  return [...md5(new TextEncoder().encode(`-DMY_BINDING_PHRASE="${phrase}"`)).subarray(0, 6)];
}

export function sameUid(a: number[] | undefined, b: number[] | undefined): boolean {
  return !!a && !!b && a.length === 6 && b.length === 6 && a.every((x, i) => x === b[i]);
}

/** What a receiver (or TX module) reports on its web page. */
export interface ElrsDevice {
  target: string;
  version: string;
  productName?: string;
  luaName?: string;
  /** e.g. ISM2G4, FCC915, EU868 */
  regDomain?: string;
  moduleType?: 'RX' | 'TX';
  radioType?: string;
  gitCommit?: string;
  uid?: number[];
  /** Settings from options.json worth showing. */
  wifiOnInterval?: number;
  uartBaud?: number;
}

export function parseDevice(target: Record<string, unknown>, options?: Record<string, unknown>): ElrsDevice {
  const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
  const num = (v: unknown) => (typeof v === 'number' ? v : undefined);
  const uidRaw = options?.uid;
  const uid = Array.isArray(uidRaw) && uidRaw.length === 6 && uidRaw.every((n) => typeof n === 'number') ? (uidRaw as number[]) : undefined;
  const mt = str(target['module-type']);
  return {
    target: str(target.target) ?? '',
    version: str(target.version) ?? '',
    productName: str(target.product_name),
    luaName: str(target.lua_name),
    regDomain: str(target.reg_domain),
    moduleType: mt === 'RX' || mt === 'TX' ? mt : undefined,
    radioType: str(target['radio-type']),
    gitCommit: str(target['git-commit']),
    uid,
    wifiOnInterval: num(options?.['wifi-on-interval']),
    uartBaud: num(options?.['rcvr-uart-baud']),
  };
}

/** Major.minor.patch compare; returns -1, 0 or 1. Text after the numbers (e.g. -RC1) is ignored. */
export function compareVersions(a: string, b: string): number {
  const p = (v: string) => (v.match(/\d+/g) ?? []).slice(0, 3).map(Number);
  const x = p(a), y = p(b);
  for (let i = 0; i < 3; i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

const MAGIC = [0xbe, 0xef, 0xca, 0xfe];

/** The target name built into an ExpressLRS firmware image (after the BE EF CA FE marker), if any. */
export function firmwareTarget(bin: Uint8Array): string | undefined {
  for (let i = 0; i + 8 < bin.length; i++) {
    if (bin[i] !== MAGIC[0] || bin[i + 1] !== MAGIC[1] || bin[i + 2] !== MAGIC[2] || bin[i + 3] !== MAGIC[3]) continue;
    let s = '';
    for (let j = i + 4; j < bin.length && j < i + 4 + 64; j++) {
      const c = bin[j];
      if (c === 0) break;
      if (c < 0x20 || c > 0x7e) { s = ''; break; }
      s += String.fromCharCode(c);
    }
    if (s.length >= 3) return s;
  }
  return undefined;
}

export const isGzip = (b: Uint8Array) => b.length > 2 && b[0] === 0x1f && b[1] === 0x8b;

/**
 * Checks before sending a firmware file to a receiver over WiFi. The receiver does its own target check
 * for plain .bin files but skips it for .gz files, so the app checks both kinds itself.
 */
export function checkFirmwareUpload(file: { name: string; gz: boolean; target?: string; size: number; imageSize?: number }, dev: ElrsDevice): { ok: boolean; problems: string[]; notes: string[] } {
  const problems: string[] = [];
  const notes: string[] = [];
  if (!dev.target) problems.push("The receiver didn't say what hardware it is, so the file can't be checked.");
  if (!file.target) problems.push("This file doesn't look like ExpressLRS firmware (no target name inside).");
  else if (dev.target && file.target !== dev.target) problems.push(`This firmware is for "${file.target}", but the device is "${dev.target}". Build or download the firmware for your exact receiver.`);
  const esp8285 = /ESP8285|ESP82/i.test(dev.target);
  if (dev.moduleType !== 'TX' && esp8285 && !file.gz) problems.push('This receiver (ESP8285) needs the .bin.gz file. Do not unzip it.');
  if (!esp8285 && file.gz) problems.push('This device needs the plain .bin file, not .bin.gz.');
  const image = file.imageSize ?? file.size;
  if (image < 64 * 1024) problems.push('The file is too small to be receiver firmware.');
  if (image > 4 * 1024 * 1024) problems.push('The file is too big to be receiver firmware.');
  if (dev.moduleType === 'TX') notes.push('This is a TX module, not a receiver. Updating it works the same way, but update the receiver to the same major version too.');
  notes.push('Keep the quad powered (battery or USB) until the receiver LED is blinking again. Props off.');
  return { ok: problems.length === 0, problems, notes };
}

/** Only talk to devices on the local network: the receiver's own hotspot (10.0.0.1), a private IP, or a .local name. */
export function safeElrsHost(host: string): boolean {
  const h = host.trim().toLowerCase();
  if (/^[a-z0-9_-]+(\.[a-z0-9_-]+)*\.local$/.test(h)) return true;
  const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  if ([m[1], m[2], m[3], m[4]].some((x) => Number(x) > 255)) return false;
  return a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}
