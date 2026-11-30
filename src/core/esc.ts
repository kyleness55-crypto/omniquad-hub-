/**
 * ESC tab: reading BLHeli_S / Bluejay settings over the 4-way interface, like esc-configurator.
 * Settings, options and labels come from esc-configurator (src/sources/Bluejay), per layout revision.
 */
import { quadProfile } from './quadprofile';

import { BLUEJAY_LAYOUTS } from './bluejay-layouts';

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

/** One setting as ESC Configurator defines it for a Bluejay layout revision (see bluejay-layouts.ts). */
export interface BluejayField {
  name: string;
  offset: number;
  type: 'enum' | 'bool' | 'number';
  label: string;
  group: string;
  /** Per-ESC setting (Configurator's "Individual" box) rather than common to all. */
  individual: boolean;
  options?: Array<{ value: number; label: string }>;
  /** Number settings: allowed range and step, in what Configurator shows. */
  min?: number;
  max?: number;
  step?: number;
  /** shown = raw x factor + offsetDisplay (e.g. startup power). */
  factor?: number;
  offsetDisplay?: number;
  precision?: number;
  /** Only shown when PWM frequency is Dynamic. */
  onlyIfPwmDynamic?: boolean;
}

export interface BluejayLayout {
  fields: BluejayField[];
  defaults: Record<string, number | number[]>;
}

/** Settings the app won't change, with the reason shown next to them. */
export const LOCKED_ESC: Record<string, string> = {
  MOTOR_DIRECTION: 'Locked in your My quad profile (directions match how the motors are wired). Unlock it there if you really need to change it.',
};

export interface EscSetting {
  name: string;
  label: string;
  group: string;
  individual: boolean;
  type: 'enum' | 'bool' | 'number';
  raw: number;
  /** What Configurator shows (number after its display factor). */
  shown: number;
  text: string;
  editable: boolean;
  lockReason?: string;
  options?: Array<{ value: number; label: string }>;
  min?: number;
  max?: number;
  step?: number;
  hidden?: boolean;
}

export interface EscInfo {
  index: number;
  /** 'Bluejay', 'BLHeli_S', or what the ESC calls itself. */
  firmware: string;
  version?: string;
  /** e.g. 'J-H-70' (the ESC's pin layout name). */
  layout: string;
  mcu: string;
  /** Settings layout revision (Bluejay 0.21 = 208). */
  layoutRevision: number;
  /** False when the app doesn't know this layout revision: shown read-only. */
  known: boolean;
  settings: EscSetting[];
  melody?: { bytes: number[]; rtttl: string; waitMs: number };
  /** Raw settings block, kept so a write changes only what the user edits. */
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

export function layoutFor(rev: number): BluejayLayout | undefined {
  return BLUEJAY_LAYOUTS[String(rev)];
}

/** raw byte -> number Configurator shows. */
export function toShown(f: BluejayField, raw: number): number {
  if (!f.factor) return raw;
  const p = Math.pow(10, f.precision ?? 0);
  return Math.round((raw * f.factor + (f.offsetDisplay ?? 0)) * p) / p;
}

/** number Configurator shows -> raw byte. */
export function fromShown(f: BluejayField, shown: number): number {
  if (!f.factor) return shown;
  return Math.round((shown - (f.offsetDisplay ?? 0)) / f.factor);
}

/** Parse a settings block read from SILABS_EEPROM_OFFSET. */
export function parseEscSettings(index: number, b: Uint8Array): EscInfo {
  const name = text16(b, 0x60);
  const bluejay = isBluejayName(name);
  const main = b[0x00];
  const sub = b[0x01];
  const lay = bluejay ? layoutFor(b[0x02]) : undefined;
  const info: EscInfo = {
    index,
    firmware: bluejay ? 'Bluejay' : name || 'BLHeli_S',
    version: main === 0xff ? undefined : `${main}.${sub}`,
    layout: text16(b, 0x40).replace(/_/g, '-'),
    mcu: text16(b, 0x50).replace(/^.*\$/, ''),
    layoutRevision: b[0x02],
    known: !!lay,
    settings: [],
    raw: Array.from(b),
  };
  if (!lay) return info;
  const pwmDynamic = lay.fields.some((f) => f.name === 'PWM_FREQUENCY') && b[0x0a] === 0;
  for (const f of lay.fields) {
    const raw = b[f.offset];
    const shown = toShown(f, raw);
    let text: string;
    if (f.type === 'enum') text = f.options?.find((o) => o.value === raw)?.label ?? `Unknown (${raw})`;
    else if (f.type === 'bool') text = raw ? 'On' : 'Off';
    else text = String(shown);
    const lockReason = f.name === 'MOTOR_DIRECTION' && !quadProfile().lockMotorDirection ? undefined : LOCKED_ESC[f.name];
    info.settings.push({
      name: f.name, label: f.label, group: f.group, individual: f.individual, type: f.type, raw, shown, text,
      editable: !lockReason, lockReason,
      options: f.type === 'bool' ? [{ value: 0, label: 'Off' }, { value: 1, label: 'On' }] : f.options,
      min: f.min, max: f.max, step: f.step,
      hidden: f.onlyIfPwmDynamic && !pwmDynamic,
    });
  }
  if (b.length >= 0xf0) {
    const bytes = Array.from(b.slice(0x70, 0xf0));
    info.melody = { bytes, rtttl: melodyToRtttl(bytes, `ESC${index + 1}`), waitMs: b.length >= 0xf2 ? (b[0xf0] << 8) | b[0xf1] : 0 };
  }
  return info;
}

/** Common settings that differ between ESCs (Configurator shows these in red). Individual ones may differ. */
export function mismatchedSettings(escs: EscInfo[]): string[] {
  if (escs.length < 2) return [];
  const out: string[] = [];
  for (const s of escs[0].settings) {
    if (s.individual) continue;
    const vals = new Set(escs.map((e) => e.settings.find((x) => x.name === s.name)?.raw));
    if (vals.size > 1) out.push(s.label);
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

// ---------------- RTTTL -> Bluejay format (for the song editor) ----------------

export interface MelodyCheck {
  ok: boolean;
  /** 128 bytes, ready for STARTUP_MELODY. */
  bytes: number[];
  /** How many of the 124 note bytes are used. */
  used: number;
  noteCount: number;
  errors: string[];
}

const DURATIONS = ['1', '2', '4', '8', '16', '32'];

/** Ported from bluejay-rtttl-parse toBluejayStartupMelody (MIT), with plain-words errors. */
export function rtttlToMelody(rtttl: string, length = 128): MelodyCheck {
  const fail = (msg: string): MelodyCheck => ({ ok: false, bytes: [], used: 0, noteCount: 0, errors: [msg] });
  const parts = rtttl.trim().split(':');
  if (parts.length !== 3) return fail('A song needs 3 parts separated by colons: name:settings:notes (e.g. Tune:b=125,o=5,d=8:c,e,g).');
  const defs = { d: '4', o: '6', b: '63' } as Record<string, string>;
  for (const kv of parts[1].split(',').map((x) => x.trim()).filter(Boolean)) {
    const m = kv.match(/^([dob])\s*=\s*(\d+)$/i);
    if (!m) return fail(`"${kv}" isn't a setting. Use d= (note length), o= (octave) and b= (speed).`);
    defs[m[1].toLowerCase()] = m[2];
  }
  if (!DURATIONS.includes(defs.d)) return fail(`d=${defs.d}: note length must be 1, 2, 4, 8, 16 or 32.`);
  const bpm = Number(defs.b);
  if (!(bpm > 0 && bpm < 65536)) return fail(`b=${defs.b}: speed must be a positive number.`);
  const beat = 60000 / bpm;
  const errors: string[] = [];
  const notes: Array<{ duration: number; frequency: number; text: string }> = [];
  for (const raw of parts[2].split(',').map((x) => x.trim().toLowerCase()).filter(Boolean)) {
    const m = raw.match(/^(1|2|4|8|16|32|64)?([a-h]#?|p)(\.*)([1-8])?(\.*)$/);
    if (!m) {
      errors.push(`"${raw}" isn't a note. Notes look like c, 8e, g#6 or 4c6. (p is a pause.)`);
      continue;
    }
    const note = m[2] === 'h' ? 'b' : m[2];
    const dur = Number(m[1] || defs.d);
    const oct = Number(m[4] || defs.o);
    const dots = (m[3] || m[5] || '').length;
    const mult = [1, 1.5, 1.75, 1.875, 1.9375][Math.min(dots, 4)];
    notes.push({ duration: ((beat * 4) / dur) * mult, frequency: noteFreq(note, oct), text: raw });
  }
  if (errors.length) return { ok: false, bytes: [], used: 0, noteCount: notes.length, errors };
  if (!notes.length) return fail('The song has no notes.');
  const out = new Array<number>(length).fill(0);
  out[0] = (bpm >> 8) & 0xff;
  out[1] = bpm & 0xff;
  out[2] = Number(defs.o) & 0xff;
  out[3] = Number(defs.d) & 0xff;
  let i = 4;
  let tooLong = false;
  for (const n of notes) {
    if (n.frequency !== 0) {
      const t3 = Math.round(1000000 / (n.frequency * 24.72) - 399.3 / 24.72);
      if (!(t3 > 0 && t3 < 256)) {
        errors.push(`"${n.text}" is too high or too low for an ESC to play.`);
        continue;
      }
      let pulses = Math.round(n.duration / (1000 / n.frequency));
      while (pulses > 0 && i < length) {
        out[i++] = Math.min(pulses, 255);
        out[i++] = t3;
        pulses -= out[i - 2];
      }
      if (pulses > 0) tooLong = true;
    } else {
      let d = Math.round(n.duration);
      while (d > 0 && i < length) {
        out[i++] = Math.min(d, 255);
        out[i++] = 0;
        d -= out[i - 2];
      }
      if (d > 0) tooLong = true;
    }
  }
  if (tooLong) errors.push(`The song is too long for the ESC's memory (${length - 4} bytes). Remove some notes or use shorter ones.`);
  return { ok: errors.length === 0, bytes: out, used: Math.min(i, length) - 4, noteCount: notes.length, errors };
}

/** Starter songs (original, short enough to fit). Used when the ESC Configurator list can't be reached. */
export const MELODY_PRESETS: Array<{ name: string; rtttl: string }> = [
  { name: 'Rising beeps', rtttl: 'Rise:b=160,o=5,d=8:c,e,g,4c6' },
  { name: 'Two-tone', rtttl: 'TwoTone:b=125,o=5,d=8:a,p,e6,p,a,p,4e6' },
  { name: 'OmniQuad fanfare', rtttl: 'Omni:b=180,o=5,d=16:g,p,g,p,g,8c6,p,8e6,4g6' },
  { name: 'Quick chirp', rtttl: 'Chirp:b=225,o=6,d=16:c,e,g' },
  { name: 'Countdown', rtttl: 'Count:b=125,o=5,d=8:c,p,c,p,c,p,2g' },
];

/** The same ready-made song list ESC Configurator shows, read from its public source (not bundled). */
export const ESC_CONFIGURATOR_MELODIES_URL = 'https://raw.githubusercontent.com/stylesuxx/esc-configurator/master/src/melodies.json';

export interface SongPreset {
  name: string;
  /** One RTTTL per ESC (ESC 1 gets the first). A single track goes on every ESC. */
  tracks: string[];
  from: 'esc-configurator' | 'omniquad';
  /** Plain words when a track doesn't fit or can't be read; such a song can still be picked and edited. */
  problem?: string;
}

/** Built-in songs in the same shape. */
export function builtinSongPresets(): SongPreset[] {
  return MELODY_PRESETS.map((p) => ({ name: p.name, tracks: [p.rtttl], from: 'omniquad' }));
}

/** Checks ESC Configurator's melodies.json and turns it into presets. Throws if the list looks wrong. */
export function parseMelodyList(text: string): SongPreset[] {
  const raw = JSON.parse(text);
  if (!Array.isArray(raw)) throw new Error('song list is not a list');
  const out: SongPreset[] = [];
  for (const m of raw) {
    if (!m || typeof m.name !== 'string' || !Array.isArray(m.tracks)) continue;
    const tracks = m.tracks.filter((t: unknown): t is string => typeof t === 'string' && t.length < 4000).slice(0, 8);
    if (!tracks.length) continue;
    const bad = tracks.map((t: string, i: number) => ({ i, r: rtttlToMelody(t) })).find((x: { r: MelodyCheck }) => !x.r.ok);
    out.push({
      name: m.name.slice(0, 120),
      tracks,
      from: 'esc-configurator',
      problem: bad ? `${tracks.length > 1 ? `Track ${bad.i + 1}: ` : ''}${bad.r.errors[0]}` : undefined,
    });
  }
  if (out.length < 5) throw new Error('song list is almost empty');
  return out;
}

/** Which track each ESC gets (ESC Configurator order: track 1 on ESC 1, and so on; repeats if fewer tracks). */
export function trackForEsc(p: SongPreset, escIndex: number): string {
  return p.tracks[escIndex % p.tracks.length];
}

// ---------------- Planning a write ----------------

export const SILABS_PAGE_SIZE = 512;

export interface EscWritePlan {
  index: number;
  oldBytes: number[];
  newBytes: number[];
  /** Plain words, e.g. "ESC 1: Motor timing 22.5° (MediumHigh) → 15° (Medium)". */
  changes: string[];
  errors: string[];
}

/**
 * Turn edits into the new settings block for one ESC. Only editable Bluejay settings and the melody
 * can change; every other byte is kept exactly as read.
 */
export function planEscWrite(info: EscInfo, edits: Record<string, number>, song?: string): EscWritePlan {
  const plan: EscWritePlan = { index: info.index, oldBytes: info.raw.slice(), newBytes: info.raw.slice(), changes: [], errors: [] };
  const who = `ESC ${info.index + 1}`;
  if (info.firmware !== 'Bluejay') {
    plan.errors.push(`${who} isn't running Bluejay, so the app won't change it.`);
    return plan;
  }
  if (info.raw.length !== BLUEJAY_LAYOUT_SIZE) {
    plan.errors.push(`${who}: the settings read back with the wrong size. Read again.`);
    return plan;
  }
  if (!info.known) {
    plan.errors.push(`${who}: the app doesn't know Bluejay settings layout ${info.layoutRevision} yet, so it won't change it.`);
    return plan;
  }
  const lay = layoutFor(info.layoutRevision)!;
  for (const [name, value] of Object.entries(edits)) {
    const f = lay.fields.find((x) => x.name === name);
    const s = info.settings.find((x) => x.name === name);
    if (!f || !s) {
      plan.errors.push(`${who}: ${name} isn't a setting on this firmware.`);
      continue;
    }
    if (!s.editable) {
      plan.errors.push(`${who}: ${s.label} is locked. ${s.lockReason ?? ''}`.trim());
      continue;
    }
    const v = Number(value);
    if (!Number.isFinite(v)) {
      plan.errors.push(`${who}: ${s.label} must be a number.`);
      continue;
    }
    let raw: number;
    if (f.type === 'number') {
      if (v < (f.min ?? 0) || v > (f.max ?? 255)) {
        plan.errors.push(`${who}: ${s.label} must be ${f.min}-${f.max}.`);
        continue;
      }
      raw = fromShown(f, v);
      if (raw < 0 || raw > 255) {
        plan.errors.push(`${who}: ${s.label} is out of range.`);
        continue;
      }
    } else {
      raw = v;
      if (!s.options?.some((o) => o.value === v)) {
        plan.errors.push(`${who}: ${s.label} can't be ${v}.`);
        continue;
      }
    }
    if (name === 'POWER_RATING' && raw === 1) {
      plan.changes.push(`${who}: note, Power Rating 1S is only for 1S quads. On a 2S or bigger pack keep it at 2S+.`);
    }
    if (raw === s.raw) continue;
    plan.newBytes[f.offset] = raw;
    const label = (r: number) => (f.type === 'number' ? String(toShown(f, r)) : s.options?.find((o) => o.value === r)?.label ?? String(r));
    plan.changes.push(`${who}: ${s.label} ${label(s.raw)} → ${label(raw)}`);
  }
  if (song !== undefined) {
    const old = melodyToRtttl(info.raw.slice(0x70, 0xf0), 'x').split(':')[2] ?? '';
    if (song.trim() === '') {
      if (old) {
        for (let i = 0x70; i < 0xf0; i++) plan.newBytes[i] = 0;
        plan.changes.push(`${who}: startup song removed (default beeps)`);
      }
    } else {
      const m = rtttlToMelody(song);
      if (!m.ok) plan.errors.push(`${who} song: ${m.errors.join(' ')}`);
      else if (m.bytes.some((b, i) => b !== info.raw[0x70 + i])) {
        m.bytes.forEach((b, i) => (plan.newBytes[0x70 + i] = b));
        plan.changes.push(`${who}: startup song → ${song.trim()}`);
      }
    }
  }
  return plan;
}

/**
 * Put an ESC back to a saved settings block (ESC Configurator has no undo; this is the app's).
 * Only for the same firmware, layout and settings revision. Motor direction stays as it is now unless
 * keepDirection is false (on by default, and always on while the My quad profile locks direction).
 * The firmware's own name/version/layout bytes are never written from the backup.
 */
export function planEscRestore(info: EscInfo, backup: { raw: number[]; layout: string; firmware: string }, opts: { keepDirection?: boolean } = {}): EscWritePlan {
  const keepDir = opts.keepDirection !== false || quadProfile().lockMotorDirection;
  const plan: EscWritePlan = { index: info.index, oldBytes: info.raw.slice(), newBytes: info.raw.slice(), changes: [], errors: [] };
  const who = `ESC ${info.index + 1}`;
  const raw = backup.raw ?? [];
  if (raw.length !== BLUEJAY_LAYOUT_SIZE) {
    plan.errors.push(`${who}: the backup is damaged (wrong size).`);
    return plan;
  }
  if (info.firmware !== 'Bluejay') plan.errors.push(`${who} isn't running Bluejay, so the app won't change it.`);
  if (backup.layout !== info.layout) plan.errors.push(`${who}: the backup is from a ${backup.layout} ESC, this one is ${info.layout}.`);
  if (raw[0] !== info.raw[0] || raw[1] !== info.raw[1] || raw[2] !== info.raw[2]) {
    plan.errors.push(`${who}: the backup is from a different Bluejay version (${raw[0]}.${raw[1]}, settings revision ${raw[2]}). Flash that version first, or set it by hand.`);
  }
  if (plan.errors.length) return plan;
  const keep = (i: number) => i <= 2 || (keepDir && i === 0x0b) || (i >= 0x40 && i < 0x70);
  plan.newBytes = info.raw.map((b, i) => (keep(i) ? b : raw[i]));
  const before = parseEscSettings(info.index, Uint8Array.from(plan.oldBytes));
  const after = parseEscSettings(info.index, Uint8Array.from(plan.newBytes));
  for (const s of after.settings) {
    const o = before.settings.find((x) => x.name === s.name);
    if (o && o.text !== s.text) plan.changes.push(`${who}: ${s.label} ${o.text} → ${s.text}`);
  }
  if (plan.oldBytes.slice(0x70, 0xf2).some((b, k) => b !== plan.newBytes[0x70 + k])) plan.changes.push(`${who}: startup song back to the saved one`);
  return plan;
}
