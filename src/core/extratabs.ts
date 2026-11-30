/**
 * Video Transmitter, Adjustments and LED Strip tabs: parsing and writing the CLI lines Betaflight 4.5
 * prints in `dump` (formats from cli.c / ledstrip.c), like Configurator's tabs.
 */

// ---------------- VTX ----------------

export interface VtxBand {
  number: number;
  name: string;
  letter: string;
  factory: boolean;
  freqs: number[];
}

export interface VtxTable {
  bands: VtxBand[];
  channels: number;
  powerValues: number[];
  powerLabels: string[];
}

/** `vtxtable ...` lines -> table. */
export function parseVtxTable(lines: string[]): VtxTable {
  const t: VtxTable = { bands: [], channels: 0, powerValues: [], powerLabels: [] };
  for (const l of lines) {
    const p = l.trim().split(/\s+/);
    if (p[0] !== 'vtxtable') continue;
    if (p[1] === 'channels') t.channels = Number(p[2]) || 0;
    else if (p[1] === 'band' && p.length >= 6) t.bands.push({ number: Number(p[2]), name: p[3], letter: p[4], factory: /^FACTORY$/i.test(p[5]), freqs: p.slice(6).map(Number) });
    else if (p[1] === 'powervalues') t.powerValues = p.slice(2).map(Number);
    else if (p[1] === 'powerlabels') t.powerLabels = p.slice(2);
  }
  t.bands.sort((a, b) => a.number - b.number);
  return t;
}

/** MHz for band/channel (1-based like Betaflight), or undefined. */
export function vtxFrequency(t: VtxTable, band: number, channel: number): number | undefined {
  const f = t.bands.find((b) => b.number === band)?.freqs[channel - 1];
  return f ? f : undefined;
}

export interface VtxRange {
  index: number;
  auxChannel: number;
  band: number;
  channel: number;
  power: number;
  start: number;
  end: number;
}

/** `vtx <i> <aux> <band> <channel> <power> <start> <end>` (power-by-switch rules). */
export function parseVtxRange(line: string): VtxRange | undefined {
  const m = line.trim().match(/^vtx\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)$/);
  if (!m) return undefined;
  const [index, auxChannel, band, channel, power, start, end] = m.slice(1).map(Number);
  return { index, auxChannel, band, channel, power, start, end };
}

export function vtxRangeLine(v: VtxRange): string {
  return `vtx ${v.index} ${v.auxChannel} ${v.band} ${v.channel} ${v.power} ${v.start} ${v.end}`;
}

export function vtxRangeActive(v: VtxRange): boolean {
  return v.end > v.start;
}

/**
 * Checks edited VTX switch rules (`vtx` lines) before sending; returns the lines that changed.
 * A rule picks band/channel/power (0 = leave as is) while an AUX channel is in its range.
 */
export function checkVtxEdits(current: VtxRange[], edited: VtxRange[], t: VtxTable, isLockedAux: (ch: number) => boolean = () => false): { lines: string[]; errors: string[] } {
  const lines: string[] = [];
  const errors: string[] = [];
  for (const e of edited) {
    const cur = current.find((c) => c.index === e.index);
    if (!cur) {
      errors.push(`VTX rule ${e.index + 1} doesn't exist on this FC.`);
      continue;
    }
    const n = `VTX rule ${e.index + 1}`;
    const ints = [e.auxChannel, e.band, e.channel, e.power, e.start, e.end];
    if (ints.some((x) => !Number.isInteger(x))) {
      errors.push(`${n}: values must be whole numbers.`);
      continue;
    }
    const line = vtxRangeLine(e);
    if (line === vtxRangeLine(cur)) continue;
    if (e.auxChannel < 0 || e.auxChannel > 13) errors.push(`${n}: channel must be AUX1-AUX14.`);
    if ((vtxRangeActive(e) && isLockedAux(e.auxChannel)) || (vtxRangeActive(cur) && isLockedAux(cur.auxChannel))) errors.push(`${n}: AUX${(vtxRangeActive(e) ? e.auxChannel : cur.auxChannel) + 1} is locked in your My quad profile.`);
    if (e.start < 900 || e.end > 2100 || e.start % 25 || e.end % 25) errors.push(`${n}: range must be 900-2100 in steps of 25.`);
    if (e.band < 0 || (e.band > 0 && !t.bands.some((b) => b.number === e.band))) errors.push(`${n}: band ${e.band} isn't in this FC's VTX table.`);
    if (e.channel < 0 || e.channel > Math.max(t.channels, 0)) errors.push(`${n}: channel must be 0 (no change) to ${t.channels}.`);
    if (e.band > 0 && e.channel > 0 && !vtxFrequency(t, e.band, e.channel)) errors.push(`${n}: that band and channel has no frequency in the VTX table.`);
    if (e.power < 0 || e.power > t.powerLabels.length) errors.push(`${n}: power must be 0 (no change) to ${t.powerLabels.length}.`);
    lines.push(line);
  }
  // Rules left as they were must still point at a power level that exists (e.g. after removing a level).
  for (const c of current) {
    if (edited.some((e) => e.index === c.index) || !vtxRangeActive(c)) continue;
    if (c.power > t.powerLabels.length) errors.push(`VTX rule ${c.index + 1} uses power level ${c.power}, which won't exist any more. Change that rule too.`);
  }
  return { lines, errors };
}

/** Changes to the VTX table's power levels (`vtxtable powerlevels/powervalues/powerlabels`). */
export function checkVtxPowerEdits(t: VtxTable, values: number[], labels: string[]): { lines: string[]; errors: string[] } {
  const errors: string[] = [];
  const n = values.length;
  if (n < 1 || n > 8) errors.push('A VTX table needs 1 to 8 power levels.');
  if (labels.length !== n) errors.push('Each power level needs a value and a label.');
  if (values.some((v) => !Number.isInteger(v) || v < 0 || v > 65535)) errors.push('Power values must be whole numbers 0-65535 (what your VTX expects: mW or a level number).');
  if (labels.some((l) => !/^[A-Za-z0-9.+-]{1,3}$/.test(l))) errors.push('Power labels must be 1-3 letters or numbers with no spaces (e.g. 25, 200, 1W2).');
  if (errors.length) return { lines: [], errors };
  const lines: string[] = [];
  if (n !== t.powerValues.length || n !== t.powerLabels.length) lines.push(`vtxtable powerlevels ${n}`);
  if (values.join(' ') !== t.powerValues.join(' ')) lines.push(`vtxtable powervalues ${values.join(' ')}`);
  if (labels.join(' ') !== t.powerLabels.join(' ')) lines.push(`vtxtable powerlabels ${labels.join(' ')}`);
  return { lines, errors };
}

// ---------------- Adjustments ----------------

/** Betaflight 4.5 adjustmentFunction_e, in order, with Configurator-style names. */
export const ADJ_FUNCTIONS: string[] = [
  'No changes', 'RC Rate', 'RC Expo', 'Throttle Expo', 'Pitch & Roll Rate', 'Yaw Rate',
  'Pitch & Roll P', 'Pitch & Roll I', 'Pitch & Roll D', 'Yaw P', 'Yaw I', 'Yaw D',
  'Rate Profile', 'Pitch Rate', 'Roll Rate', 'Pitch P', 'Pitch I', 'Pitch D', 'Roll P', 'Roll I', 'Roll D',
  'RC Rate Yaw', 'Pitch & Roll Feedforward', 'Feedforward Transition', 'Horizon Strength',
  'Roll RC Rate', 'Pitch RC Rate', 'Roll RC Expo', 'Pitch RC Expo', 'PID Audio',
  'Pitch Feedforward', 'Roll Feedforward', 'Yaw Feedforward', 'OSD Profile', 'LED Profile',
];

export interface AdjRange {
  index: number;
  /** AUX channel index that enables this adjustment (0 = AUX1). */
  rangeChannel: number;
  start: number;
  end: number;
  fn: number;
  /** AUX channel index that does the adjusting. */
  adjustChannel: number;
  center: number;
  scale: number;
}

/** `adjrange <i> 0 <rangeCh> <start> <end> <function> <adjustCh> <center> <scale>` */
export function parseAdjRange(line: string): AdjRange | undefined {
  const m = line.trim().match(/^adjrange\s+(\d+)\s+\d+\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)$/);
  if (!m) return undefined;
  const [index, rangeChannel, start, end, fn, adjustChannel, center, scale] = m.slice(1).map(Number);
  return { index, rangeChannel, start, end, fn, adjustChannel, center, scale };
}

export function adjRangeLine(a: AdjRange): string {
  return `adjrange ${a.index} 0 ${a.rangeChannel} ${a.start} ${a.end} ${a.fn} ${a.adjustChannel} ${a.center} ${a.scale}`;
}

export function adjActive(a: AdjRange): boolean {
  return a.fn !== 0 && a.end > a.start;
}

/** Checks before sending; returns the lines that changed. */
export function checkAdjEdits(current: AdjRange[], edited: AdjRange[]): { lines: string[]; errors: string[] } {
  const lines: string[] = [];
  const errors: string[] = [];
  for (const e of edited) {
    const cur = current.find((c) => c.index === e.index);
    if (!cur) {
      errors.push(`Adjustment ${e.index + 1} doesn't exist on this FC.`);
      continue;
    }
    const n = `Adjustment ${e.index + 1}`;
    if (!Number.isInteger(e.fn) || e.fn < 0 || e.fn >= ADJ_FUNCTIONS.length) errors.push(`${n}: unknown function.`);
    if (e.rangeChannel < 0 || e.rangeChannel > 13 || e.adjustChannel < 0 || e.adjustChannel > 13) errors.push(`${n}: channel must be AUX1-AUX14.`);
    if (e.start < 900 || e.end > 2100 || e.start % 25 || e.end % 25) errors.push(`${n}: range must be 900-2100 in steps of 25.`);
    if (adjActive(e) && e.end <= e.start) errors.push(`${n}: the range end must be above the start.`);
    if (e.center < 0 || e.center > 255 || e.scale < 0 || e.scale > 255) errors.push(`${n}: center and scale must be 0-255.`);
    const line = adjRangeLine(e);
    if (line !== adjRangeLine(cur)) lines.push(line);
  }
  return { lines, errors };
}

// ---------------- LED strip ----------------

export const LED_GRID = 16;
export const LED_MAX = 32;
export const LED_DIRECTIONS = ['N', 'E', 'S', 'W', 'U', 'D'] as const;
export const LED_FUNCTIONS: Array<{ code: string; label: string }> = [
  { code: 'C', label: 'Color' }, { code: 'F', label: 'Flight mode' }, { code: 'A', label: 'Arm state' },
  { code: 'L', label: 'Battery' }, { code: 'S', label: 'RSSI' }, { code: 'G', label: 'GPS' }, { code: 'R', label: 'Ring (thrust)' },
];
export const LED_OVERLAYS: Array<{ code: string; label: string }> = [
  { code: 'T', label: 'Throttle' }, { code: 'Y', label: 'Rainbow' }, { code: 'O', label: 'Larson scanner' }, { code: 'B', label: 'Blink' },
  { code: 'V', label: 'VTX channel' }, { code: 'I', label: 'Indicator' }, { code: 'W', label: 'Warnings' },
];

export interface Led {
  index: number;
  x: number;
  y: number;
  dirs: string;
  fn: string;
  overlays: string;
  color: number;
}

/** `led <i> <x>,<y>:<dirs>:<func+overlays>:<color>`. A led at 0,0 with no function and no direction is unused. */
export function parseLed(line: string): Led | undefined {
  const m = line.trim().match(/^led\s+(\d+)\s+(\d+),(\d+):([NESWUD]*):([CFALSGRTYOBVIW]*):(\d+)$/);
  if (!m) return undefined;
  const funcs = m[5];
  const fn = funcs.split('').find((c) => LED_FUNCTIONS.some((f) => f.code === c)) ?? 'C';
  const overlays = funcs.split('').filter((c) => LED_OVERLAYS.some((o) => o.code === c)).join('');
  return { index: Number(m[1]), x: Number(m[2]), y: Number(m[3]), dirs: m[4], fn, overlays, color: Number(m[6]) };
}

export function ledLine(l: Led): string {
  const dirs = LED_DIRECTIONS.filter((d) => l.dirs.includes(d)).join('');
  const ov = LED_OVERLAYS.map((o) => o.code).filter((c) => l.overlays.includes(c)).join('');
  return `led ${l.index} ${l.x},${l.y}:${dirs}:${l.fn}${ov}:${l.color}`;
}

/** Wire-order LEDs actually placed (Betaflight treats an all-zero entry as the end of the strip). */
export function ledInUse(l: Led): boolean {
  return !(l.x === 0 && l.y === 0 && !l.dirs && l.fn === 'C' && !l.overlays && l.color === 0);
}

export function checkLedEdits(current: Led[], edited: Led[]): { lines: string[]; errors: string[] } {
  const lines: string[] = [];
  const errors: string[] = [];
  for (const e of edited) {
    const cur = current.find((c) => c.index === e.index);
    if (!cur) {
      errors.push(`LED ${e.index + 1} doesn't exist on this FC.`);
      continue;
    }
    if (e.x < 0 || e.x >= LED_GRID || e.y < 0 || e.y >= LED_GRID) errors.push(`LED ${e.index + 1}: position must be 0-15.`);
    if (e.color < 0 || e.color > 15) errors.push(`LED ${e.index + 1}: color must be 0-15.`);
    if (!LED_FUNCTIONS.some((f) => f.code === e.fn)) errors.push(`LED ${e.index + 1}: unknown function.`);
    const line = ledLine(e);
    if (line !== ledLine(cur)) lines.push(line);
  }
  return { lines, errors };
}

/** `color <i> <h>,<s>,<v>` (h 0-359, s/v 0-255). */
export function parseColor(line: string): { index: number; h: number; s: number; v: number } | undefined {
  const m = line.trim().match(/^color\s+(\d+)\s+(\d+),(\d+),(\d+)$/);
  return m ? { index: Number(m[1]), h: Number(m[2]), s: Number(m[3]), v: Number(m[4]) } : undefined;
}

/** Betaflight HSV (s is "whiteness": 0 = full color) to a CSS color for the preview. */
export function colorCss(c: { h: number; s: number; v: number }): string {
  const white = c.s / 255;
  const sat = 100 - white * 100;
  const light = (c.v / 255) * (50 + 50 * white);
  return `hsl(${c.h}, ${sat.toFixed(0)}%, ${light.toFixed(0)}%)`;
}
