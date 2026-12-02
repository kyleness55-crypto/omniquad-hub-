/**
 * Wiring tab: your own pictures of the FC and ESC with pad labels you place, plus a pinout list
 * worked out from the quad's own settings (ports, resources, features). No board's pad layout is
 * built in, so nothing is guessed: the picture and the label spots come from you.
 */
import { DiffEntry } from './diff';
import { parseResource, ResourceLine } from './extras';
import { FN, parseSerial, SerialPortCfg } from './portsmodes';

export type BoardId = 'fc' | 'esc';
export const BOARD_IDS: BoardId[] = ['fc', 'esc'];

export interface WiringLabel {
  /** Spot on the picture, 0..1 from the left / top. */
  x: number;
  y: number;
  /** Pad name, e.g. "UART2 TX", "5V", "M1". */
  pad: string;
  /** What is soldered there, e.g. "Receiver RX". */
  note: string;
}

export interface WiringBoard {
  /** Picture file name inside the wiring folder (fc.jpg ...), if one was loaded. */
  image?: string;
  labels: WiringLabel[];
}

export interface WiringData {
  version: 1;
  fc: WiringBoard;
  esc: WiringBoard;
}

export const EMPTY_WIRING: WiringData = { version: 1, fc: { labels: [] }, esc: { labels: [] } };

export const IMAGE_TYPES: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
export const MAX_IMAGE_BYTES = 12 * 1024 * 1024;

const clamp01 = (v: unknown) => Math.min(1, Math.max(0, Number(v) || 0));
const text = (v: unknown, n: number) => String(v ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, n);

/** Cleans wiring data read from disk or sent by the screen. */
export function checkWiring(x: unknown): WiringData {
  const o = (x && typeof x === 'object' ? x : {}) as Partial<WiringData>;
  const board = (b: unknown, id: BoardId): WiringBoard => {
    const bb = (b && typeof b === 'object' ? b : {}) as Partial<WiringBoard>;
    const img = typeof bb.image === 'string' && new RegExp(`^${id}\\.(png|jpg|webp)$`).test(bb.image) ? bb.image : undefined;
    const labels = (Array.isArray(bb.labels) ? bb.labels : []).slice(0, 200).map((l) => ({ x: clamp01(l?.x), y: clamp01(l?.y), pad: text(l?.pad, 24), note: text(l?.note, 80) })).filter((l) => l.pad);
    return img ? { image: img, labels } : { labels };
  };
  return { version: 1, fc: board(o.fc, 'fc'), esc: board(o.esc, 'esc') };
}

/** "data:image/png;base64,..." -> bytes and extension, or an error in plain words. */
export function decodeImage(dataUrl: string): { bytes?: Uint8Array; ext?: string; error?: string } {
  const m = /^data:([a-z/]+);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl ?? ''));
  if (!m) return { error: 'That file could not be read as a picture.' };
  const ext = IMAGE_TYPES[m[1]];
  if (!ext) return { error: 'Use a PNG, JPG or WebP picture.' };
  const bytes = Uint8Array.from(Buffer.from(m[2], 'base64'));
  if (bytes.length > MAX_IMAGE_BYTES) return { error: 'That picture is over 12 MB. Use a smaller one.' };
  return { bytes, ext };
}

// ---------------- pinout from the quad's settings ----------------

export interface PinoutRow {
  board: BoardId;
  /** Pad name to look for on the board. */
  pad: string;
  /** What connects there. */
  to: string;
  /** MCU pin from `resource`, when known (e.g. A10). */
  pin?: string;
  /** Extra advice. */
  tip?: string;
}

const RX_NAMES: Record<string, string> = { CRSF: 'receiver (CRSF / ELRS)', SBUS: 'receiver (SBUS)', IBUS: 'receiver (iBUS)', FPORT: 'receiver (FPort)', GHST: 'receiver (Ghost)', SPEKTRUM2048: 'receiver (Spektrum)', SPEKTRUM1024: 'receiver (Spektrum)', SRXL2: 'receiver (SRXL2)' };

/** Pad names worth offering when you place a label, beyond the ones in the pinout. */
export const COMMON_PADS: Record<BoardId, string[]> = {
  fc: ['5V', '9V', '10V', '4V5', 'GND', 'VBAT', 'CURR', 'TLM', 'M1', 'M2', 'M3', 'M4', 'LED', 'BZ+', 'BZ-', 'CAM / VIN', 'VTX / VOUT', 'SBUS', 'SDA', 'SCL', 'CC', 'Boot'],
  esc: ['VBAT +', 'GND -', 'Harness VBAT', 'Harness GND', 'CURR', 'TLM', 'M1', 'M2', 'M3', 'M4', 'Motor 1 wires', 'Motor 2 wires', 'Motor 3 wires', 'Motor 4 wires', 'Capacitor +', 'Capacitor -'],
};

/**
 * The pinout this quad's settings ask for. `entries` is a dump or diff (dump gives every pin),
 * `features` the enabled features, `values` the settings.
 */
export function pinoutFromConfig(entries: DiffEntry[], features: string[], values: Record<string, string>): PinoutRow[] {
  const rows: PinoutRow[] = [];
  const ports = entries.map((e) => (e.key.startsWith('serial ') ? parseSerial(e.line) : undefined)).filter((p): p is SerialPortCfg => !!p);
  const res = entries.map((e) => (e.key.startsWith('resource ') ? parseResource(e.line) : undefined)).filter((r): r is ResourceLine => !!r && r.pin !== 'NONE');
  const pin = (fn: string, i: number) => res.find((r) => r.fn === fn && r.index === i)?.pin;
  const has = (f: string) => features.includes(f);

  for (const p of ports) {
    if (p.id === 20 || !p.mask) continue; // USB
    const n = p.id >= 30 && p.id < 40 ? p.id - 29 : p.id + 1;
    const pad = p.id >= 30 && p.id < 40 ? `SOFTSERIAL${n}` : p.name;
    const tx = pin(p.id >= 30 && p.id < 40 ? 'SOFTSERIAL_TX' : 'SERIAL_TX', n);
    const rx = pin(p.id >= 30 && p.id < 40 ? 'SOFTSERIAL_RX' : 'SERIAL_RX', n);
    const crossed = (dev: string, power?: string) => {
      rows.push({ board: 'fc', pad: `${pad} TX`, to: `${dev} RX`, pin: tx, tip: 'TX goes to the other side\'s RX.' });
      rows.push({ board: 'fc', pad: `${pad} RX`, to: `${dev} TX`, pin: rx, tip: power });
    };
    if (p.mask & FN.RX_SERIAL) {
      const prov = (values.serialrx_provider ?? '').toUpperCase();
      const dev = RX_NAMES[prov] ?? 'receiver';
      if (prov === 'SBUS') rows.push({ board: 'fc', pad: `${pad} RX (or SBUS pad)`, to: 'Receiver SBUS out', pin: rx, tip: 'SBUS is one wire into the FC. Power the receiver from 5V.' });
      else if (prov === 'FPORT' || prov === 'SRXL2' || values.serialrx_halfduplex === 'ON') rows.push({ board: 'fc', pad: `${pad} TX`, to: `${dev}, one wire`, pin: tx, tip: 'Half duplex: one signal wire on TX.' });
      else crossed(dev[0].toUpperCase() + dev.slice(1), 'Power the receiver from 5V (or 3.3V if it needs it) and GND.');
    }
    if (p.mask & FN.GPS) crossed('GPS', 'Power the GPS from 5V and GND.');
    if (p.mask & FN.VTX_SMARTAUDIO) rows.push({ board: 'fc', pad: `${pad} TX`, to: 'VTX SmartAudio wire', pin: tx, tip: 'Only TX is used. RX stays free.' });
    if (p.mask & FN.VTX_TRAMP) rows.push({ board: 'fc', pad: `${pad} TX`, to: 'VTX Tramp wire', pin: tx, tip: 'Only TX is used. RX stays free.' });
    if (p.mask & FN.VTX_MSP) crossed('HD video unit', 'HD units usually take 9-12V or VBAT power. Check yours.');
    if (p.mask & FN.ESC_SENSOR) rows.push({ board: 'fc', pad: `${pad} RX`, to: 'ESC telemetry (TLM)', pin: rx, tip: 'Only RX is used, from the ESC harness TLM wire.' });
    if (p.mask & FN.RCDEVICE) crossed('RunCam camera UART');
    if (p.mask & FN.FRSKY_OSD) crossed('FrSky OSD');
    if (p.mask & FN.BLACKBOX) crossed('Blackbox logger (OpenLog)');
    if (p.mask & (FN.TELEMETRY_SMARTPORT | FN.TELEMETRY_FRSKY_HUB | FN.TELEMETRY_IBUS)) rows.push({ board: 'fc', pad: `${pad} TX`, to: 'Receiver telemetry wire', pin: tx });
    if (p.mask === FN.MSP) crossed('MSP device (Bluetooth module, HD system or other)');
  }

  const motorCount = Math.max(4, res.filter((r) => r.fn === 'MOTOR').length || 4);
  const reorder = (values.motor_output_reordering ?? '').split(',').map((s) => Number(s.trim()));
  const reordered = reorder.length >= 4 && reorder.some((v, i) => v !== i);
  for (let i = 1; i <= motorCount; i++) {
    const mp = pin('MOTOR', i);
    if (!mp && i > 4) continue;
    rows.push({ board: 'fc', pad: `M${i}`, to: `ESC M${i} signal (harness)`, pin: mp, tip: i === 1 && reordered ? `Betaflight remaps outputs (motor_output_reordering = ${values.motor_output_reordering}). Wire M1-M4 straight to the ESC; the remap is done in software.` : undefined });
  }
  if (pin('ADC_BATT', 1)) rows.push({ board: 'fc', pad: 'VBAT', to: 'Battery voltage, harness VBAT', pin: pin('ADC_BATT', 1), tip: 'Lets the FC read battery voltage.' });
  if (pin('ADC_CURR', 1)) rows.push({ board: 'fc', pad: 'CURR', to: 'ESC current sensor (harness CURR)', pin: pin('ADC_CURR', 1), tip: (values.current_meter ?? '').toUpperCase() === 'ADC' ? undefined : 'current_meter is not ADC, so this wire is not read right now.' });
  if (pin('LED_STRIP', 1) && has('LED_STRIP')) rows.push({ board: 'fc', pad: 'LED', to: 'LED strip DIN (data in)', pin: pin('LED_STRIP', 1), tip: 'Power the LEDs from 5V and GND. The arrow on the strip points away from the FC.' });
  if (pin('BEEPER', 1)) rows.push({ board: 'fc', pad: 'BZ+ / BZ-', to: 'Buzzer (+ to BZ+, - to BZ-)', pin: pin('BEEPER', 1) });
  if (pin('CAMERA_CONTROL', 1)) rows.push({ board: 'fc', pad: 'CC', to: 'Camera OSD / control wire', pin: pin('CAMERA_CONTROL', 1) });
  if (has('OSD')) {
    rows.push({ board: 'fc', pad: 'CAM / VIN', to: 'Camera video out (analog)', tip: 'The FC adds the OSD between camera and VTX.' });
    rows.push({ board: 'fc', pad: 'VTX / VOUT', to: 'VTX video in (analog)' });
  }

  const tlm = rows.some((r) => r.to.startsWith('ESC telemetry'));
  rows.push({ board: 'esc', pad: 'VBAT + / GND -', to: 'Battery lead (XT60) and capacitor', tip: 'Put the low-ESR capacitor across these pads, short legs.' });
  for (let i = 1; i <= 4; i++) rows.push({ board: 'esc', pad: `Motor ${i} wires`, to: `Motor ${i} (3 wires, any order)`, tip: i === 1 ? 'Wrong spin direction: change it in the ESC tab, no need to swap wires.' : undefined });
  rows.push({ board: 'esc', pad: 'Harness', to: 'FC ESC plug: GND, VBAT, CURR, TLM, M1-M4', tip: 'The pin order is different between brands. Check both plugs match before plugging in.' });
  rows.push({ board: 'esc', pad: 'TLM', to: tlm ? 'FC UART RX (ESC sensor)' : 'Not used (no ESC sensor port set)' });
  rows.push({ board: 'esc', pad: 'CURR', to: pin('ADC_CURR', 1) ? 'FC CURR pad' : 'Not used' });
  return rows;
}

/** Pad names to offer for a board: the pinout's first, then the common ones. */
export function padChoices(rows: PinoutRow[], board: BoardId): string[] {
  const out: string[] = [];
  for (const r of rows) if (r.board === board) for (const p of r.pad.split(/\s+\/\s+(?=[A-Z])/)) if (!out.includes(p)) out.push(p);
  for (const p of COMMON_PADS[board]) if (!out.includes(p)) out.push(p);
  return out;
}

// ---------------- saved quads ----------------

/** Folder-safe name for a saved quad. */
export function quadSlug(name: string): string {
  const s = String(name ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  return s || 'quad';
}
