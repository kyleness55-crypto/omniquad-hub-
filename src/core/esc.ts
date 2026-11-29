/**
 * ESC tab: reading BLHeli_S / Bluejay settings over the 4-way interface, like esc-configurator.
 * Layout and option labels from esc-configurator (src/sources/Bluejay). Read-only for now:
 * nothing here writes to an ESC.
 */

/** SiLabs (BLHeli_S / Bluejay) ESCs keep their settings at this flash address. */
export const SILABS_EEPROM_OFFSET = 0x1a00;
/** Bluejay's settings block size (esc-configurator LAYOUT_SIZE). */
export const BLUEJAY_LAYOUT_SIZE = 0xff;

/** What DeviceInitFlash tells us about one ESC. */
export interface EscChip {
  signature: number;
  input: number;
  interfaceMode: number;
  /** BLHeli_S and Bluejay run on SiLabs chips (C2 or SiLabs bootloader). */
  silabs: boolean;
}

export function parseInitFlash(params: Uint8Array): EscChip {
  const signature = ((params[1] ?? 0) << 8) | (params[0] ?? 0);
  const interfaceMode = params[3] ?? 0xff;
  return { signature, input: params[2] ?? 0, interfaceMode, silabs: interfaceMode === 0 || interfaceMode === 1 };
}

interface FieldDef {
  name: string;
  offset: number;
  label: string;
  /** value -> label; numbers are shown as they are when missing. */
  options?: Record<number, string>;
  bool?: boolean;
  /** Turn the raw byte into the number Configurator shows. */
  show?: (raw: number) => string;
}

const ONOFF = { bool: true };

/** The Bluejay settings ESC Configurator shows, in its order. */
export const BLUEJAY_FIELDS: FieldDef[] = [
  { name: 'COMMUTATION_TIMING', offset: 0x15, label: 'Motor timing', options: { 1: '0° (Low)', 2: '7.5° (MediumLow)', 3: '15° (Medium)', 4: '22.5° (MediumHigh)', 5: '30° (High)' } },
  { name: 'DEMAG_COMPENSATION', offset: 0x1f, label: 'Demag compensation', options: { 1: 'Off', 2: 'Low', 3: 'High' } },
  { name: 'MOTOR_DIRECTION', offset: 0x0b, label: 'Motor direction', options: { 1: 'Normal', 2: 'Reversed', 3: 'Forward/Reverse (3D)', 4: 'Forward/Reverse (3D) Reversed' } },
  { name: 'PWM_FREQUENCY', offset: 0x0a, label: 'PWM frequency', options: { 24: '24kHz', 48: '48kHz', 96: '96kHz', 0: 'Dynamic' } },
  { name: 'TEMPERATURE_PROTECTION', offset: 0x23, label: 'Temperature protection', options: { 0: 'Disabled', 1: '80 °C', 2: '90 °C', 3: '100 °C', 4: '110 °C', 5: '120 °C', 6: '130 °C', 7: '140 °C' } },
  { name: 'RPM_POWER_SLOPE', offset: 0x09, label: 'Rampup power', options: { 0: 'Off', 1: '1x (more protection)', 2: '2x', 3: '3x', 4: '4x', 5: '5x', 6: '6x', 7: '7x', 8: '8x', 9: '9x', 10: '10x', 11: '11x', 12: '12x', 13: '13x (less protection)' } },
  { name: 'STARTUP_POWER_MIN', offset: 0x04, label: 'Minimum startup power', show: (r) => String(Math.round(1000 + (r * 1000) / 2047)) },
  { name: 'STARTUP_POWER_MAX', offset: 0x07, label: 'Maximum startup power', show: (r) => String(1000 + r * 4) },
  { name: 'BRAKE_ON_STOP', offset: 0x27, label: 'Brake on stop', show: (r) => (r ? `On (${r})` : 'Off') },
  { name: 'BRAKING_STRENGTH', offset: 0x10, label: 'Braking strength' },
  { name: 'STARTUP_BEEP', offset: 0x05, label: 'Startup beep', ...ONOFF },
  { name: 'DITHERING', offset: 0x06, label: 'Dithering', ...ONOFF },
  { name: 'BEEP_STRENGTH', offset: 0x1b, label: 'Beep strength (0-255)' },
  { name: 'BEACON_STRENGTH', offset: 0x1c, label: 'Beacon strength (0-255)' },
  { name: 'BEACON_DELAY', offset: 0x1d, label: 'Beacon delay', options: { 1: '1 minute', 2: '2 minutes', 3: '5 minutes', 4: '10 minutes', 5: 'Infinite' } },
  { name: 'POWER_RATING', offset: 0x29, label: 'Power rating', options: { 1: '1S', 2: '2S+' } },
  { name: 'FORCE_EDT_ARM', offset: 0x2a, label: 'Force EDT arming', ...ONOFF },
  { name: 'LED_CONTROL', offset: 0x28, label: 'LED', options: { 0: 'Off', 3: 'Blue', 12: 'Green', 48: 'Red', 15: 'Cyan', 51: 'Magenta', 60: 'Yellow', 63: 'White' } },
];

export interface EscSetting {
  name: string;
  label: string;
  raw: number;
  text: string;
}

export interface EscInfo {
  index: number;
  /** 'Bluejay', 'BLHeli_S', or what the ESC calls itself. */
  firmware: string;
  version?: string;
  /** e.g. 'J-H-70' (the ESC's pin layout name). */
  layout: string;
  mcu: string;
  /** Full layout revision, for the settings layout version. */
  layoutRevision: number;
  settings: EscSetting[];
  melody?: { bytes: number[]; rtttl: string; waitMs: number };
  /** Raw settings block, kept so a later write can change only what Kyle edits. */
  raw: number[];
}

function text16(b: Uint8Array, off: number): string {
  return Buffer.from(b.slice(off, off + 16))
    .toString('latin1')
    .replace(/[\0\xff]+.*$/s, '')
    .replace(/[^\x20-\x7e]/g, '')
    .trim()
    .replace(/^#|#$/g, '');
}

/** esc-configurator's Bluejay name check: the NAME field reads "Bluejay" (maybe with a suffix like " (Beta)"). */
export function isBluejayName(name: string): boolean {
  return /^Bluejay/i.test(name);
}

/** Parse a settings block read from SILABS_EEPROM_OFFSET. */
export function parseEscSettings(index: number, b: Uint8Array): EscInfo {
  const name = text16(b, 0x60);
  const bluejay = isBluejayName(name);
  const main = b[0x00];
  const sub = b[0x01];
  const info: EscInfo = {
    index,
    firmware: bluejay ? 'Bluejay' : name || 'BLHeli_S',
    version: main === 0xff ? undefined : `${main}.${sub}`,
    layout: text16(b, 0x40).replace(/_/g, '-'),
    mcu: text16(b, 0x50).replace(/^.*\$/, ''),
    layoutRevision: b[0x02],
    settings: [],
    raw: Array.from(b),
  };
  if (!bluejay) return info;
  for (const f of BLUEJAY_FIELDS) {
    if (f.name === 'DITHERING' && info.layoutRevision >= 208) continue; // removed in newer Bluejay
    const raw = b[f.offset];
    let t: string;
    if (f.options) t = f.options[raw] ?? `Unknown (${raw})`;
    else if (f.bool) t = raw ? 'On' : 'Off';
    else if (f.show) t = f.show(raw);
    else t = String(raw);
    info.settings.push({ name: f.name, label: f.label, raw, text: t });
  }
  if (b.length >= 0xf2) {
    const bytes = Array.from(b.slice(0x70, 0xf0));
    info.melody = { bytes, rtttl: melodyToRtttl(bytes, `ESC${index + 1}`), waitMs: (b[0xf0] << 8) | b[0xf1] };
  }
  return info;
}

/** Settings that differ between ESCs, so the tab can flag a mismatch like Configurator does. */
export function mismatchedSettings(escs: EscInfo[]): string[] {
  if (escs.length < 2) return [];
  const out: string[] = [];
  for (const f of BLUEJAY_FIELDS) {
    if (f.name === 'MOTOR_DIRECTION') continue; // directions differ per motor on purpose
    const vals = new Set(escs.map((e) => e.settings.find((s) => s.name === f.name)?.raw));
    if (vals.size > 1) out.push(f.label);
  }
  return out;
}

// ---------------- Startup melody (Bluejay format -> RTTTL) ----------------
// Ported from bluejay-rtttl-parse 2.0.2 by Dinesh Manajipet (MIT), the library ESC Configurator uses.

const NOTES = ['c', 'c#', 'd', 'd#', 'e', 'f', 'f#', 'g', 'g#', 'a', 'a#', 'b'];
const C4 = 261.63;

function freqFromTemp3(t: number): number {
  return t === 0 ? 0 : 1000000 / (24.72 * t + 399.3);
}
function semis(freq: number): number {
  return Math.round(12 * Math.log2(freq / C4));
}
function noteName(freq: number): string {
  return freq === 0 ? 'p' : NOTES[((semis(freq) % 12) + 12) % 12];
}
function noteOctave(freq: number): number {
  return freq === 0 ? 0 : 4 + Math.floor(semis(freq) / 12);
}
function noteFreq(note: string, octave: number): number {
  if (note === 'p') return 0;
  const n = NOTES.indexOf(note) + (octave - 4) * 12;
  return Math.round(C4 * Math.pow(2, n / 12) * 10) / 10;
}

/** True when the ESC has no melody (blank or erased). */
export function melodyIsEmpty(bytes: number[]): boolean {
  if (bytes.length < 6) return true;
  const bpm = (bytes[0] << 8) | bytes[1];
  return bpm === 0 || bpm === 0xffff || bytes[4] === 0 || bytes[4] === 0xff && bytes[5] === 0xff;
}

export function melodyToRtttl(data: number[], name = 'Melody'): string {
  if (data.length < 4 || melodyIsEmpty(data)) return `${name}:b=100,o=4,d=1:`;
  const bpm = (data[0] << 8) + data[1];
  const octave = data[2];
  const duration = data[3];
  const notes: Array<{ duration: number; frequency: number; note: string; octave: number }> = [];
  for (let i = 4; i + 1 < data.length; i += 2) {
    const freq = freqFromTemp3(data[i + 1]);
    const note = noteName(freq);
    const oct = noteOctave(freq);
    const dur = freq === 0 ? data[i] : (1000 / noteFreq(note, oct)) * data[i];
    if (!(dur > 0)) break;
    const last = notes[notes.length - 1];
    if (last && Math.abs(last.frequency - freq) < 0.01 && data[i - 2] === 255) last.duration += dur;
    else notes.push({ duration: dur, frequency: freq, note, octave: oct });
  }
  const full = (4 * 60000) / bpm;
  const smallest = full / 64;
  const q = (d: number) => Math.round(d / smallest) * smallest;
  let s = '';
  for (const n of notes) {
    let md = q(n.duration) / full;
    while (md > 1 / 64) {
      const cur = Math.min(1.5, md);
      const rd = Math.pow(2, -Math.floor(Math.log2(cur)));
      const dotted = cur * rd > 1;
      s += (rd === duration ? '' : rd) + n.note + (n.octave === octave || n.octave === 0 ? '' : n.octave) + (dotted ? '.' : '') + ',';
      md -= cur;
    }
  }
  return `${name}:b=${bpm},o=${octave},d=${duration}:${s.replace(/,$/, '')}`;
}
