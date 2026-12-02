/**
 * Wiring tab: your own pictures of the FC and ESC with pad labels you place, plus a pinout list
 * worked out from the quad's own settings (ports, resources, features). No board's pad layout is
 * built in, so nothing is guessed: the picture and the label spots come from you.
 */
import { DiffEntry } from './diff';
import { parseResource, ResourceLine } from './extras';
import { describeMask, FN, parseSerial, SerialPortCfg } from './portsmodes';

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
  /** Wiring wizard: wires and checks ticked as done. */
  done?: string[];
  /** Common parts you plan to add (not in the quad's settings yet). */
  planned?: PlannedPart[];
}

export interface PlannedPart {
  kind: string;
  /** Which part from the parts library (catalog or your own), if picked. */
  partId?: string;
  /** UART number (1 = UART1) for parts that need one. */
  uart?: number;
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
  const done = (Array.isArray(o.done) ? o.done : []).map((d) => text(d, 120)).filter(Boolean).slice(0, 500);
  const planned = (Array.isArray(o.planned) ? o.planned : [])
    .filter((p) => p && typeof p === 'object' && COMMON_PARTS[String((p as PlannedPart).kind)])
    .map((p) => ({ kind: String(p.kind), ...(typeof p.partId === 'string' && /^[\w.-]{1,80}$/.test(p.partId) ? { partId: p.partId } : {}), ...(Number.isInteger(p.uart) && p.uart! >= 1 && p.uart! <= 10 ? { uart: p.uart } : {}) }))
    .slice(0, 20);
  return { version: 1, fc: board(o.fc, 'fc'), esc: board(o.esc, 'esc'), ...(done.length ? { done: [...new Set(done)] } : {}), ...(planned.length ? { planned } : {}) };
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

// ---------------- connections diagram (FC to ESC, camera, VTX, receiver ...) ----------------

export type WireKind = 'signal' | 'power' | 'ground' | 'video' | 'motor' | 'battery';
export interface Wire {
  /** Pad on the FC (or on the ESC, for battery and motor wires). */
  from: string;
  /** Processor pin of that FC pad, when known (e.g. A02). */
  pin?: string;
  /** Pad or wire on the part. */
  to: string;
  kind: WireKind;
  note?: string;
}
export interface Device {
  id: string;
  /** "Receiver", "VTX"... */
  role: string;
  /** Part on your quad, if one of that kind is ticked in Build & Parts. */
  part?: string;
  /** 'esc': hangs off the ESC battery pads (capacitor, BEC), drawn beside the battery. */
  side: 'left' | 'right' | 'bottom' | 'esc';
  wires: Wire[];
  tips: string[];
  /** Added from the common parts list; not set up in the quad's settings yet. */
  planned?: boolean;
}

/** Minimal part info the diagram needs (from the parts catalog, owned = on your quad). */
export interface DiagramPart { category: string; brand: string; model: string; owned?: boolean; specs?: Record<string, unknown> }

/**
 * Everything wired to the FC, from the pinout. Power pads are the usual ones and come with a
 * "check your part" tip, because the right voltage depends on the part.
 */
export function wiringConnections(rows: PinoutRow[], parts: DiagramPart[] = []): Device[] {
  const fc = rows.filter((r) => r.board === 'fc');
  const owned = (cat: string) => {
    const p = parts.find((x) => x.owned && x.category === cat);
    return p ? `${p.brand} ${p.model}`.trim() : undefined;
  };
  const devs: Device[] = [];
  const byTo = (re: RegExp) => fc.filter((r) => re.test(r.to));
  const uartWires = (list: PinoutRow[]): Wire[] => list.map((r) => ({ from: r.pad, to: (r.to.match(/\b(RX|TX)$/) ?? [])[1] ?? (/one wire/.test(r.to) ? 'Signal' : r.to.replace(/^.*\b(SmartAudio|Tramp)\b.*$/, '$1')), kind: 'signal' as WireKind, note: r.tip, ...(r.pin ? { pin: r.pin } : {}) }));

  const rx = byTo(/^receiver|^Receiver/);
  if (rx.length) devs.push({ id: 'rx', role: 'Receiver', part: owned('receiver'), side: 'left', wires: [...uartWires(rx), { from: '5V', to: '5V', kind: 'power' }, { from: 'GND', to: 'GND', kind: 'ground' }], tips: ['Most receivers take 5V. A few need 3.3V: check yours.'] });
  const gps = byTo(/^GPS/);
  if (gps.length) devs.push({ id: 'gps', role: 'GPS', side: 'left', wires: [...uartWires(gps), { from: '5V', to: '5V', kind: 'power' }, { from: 'GND', to: 'GND', kind: 'ground' }], tips: [] });
  const led = fc.find((r) => r.pad === 'LED');
  if (led) devs.push({ id: 'led', role: 'LED strip', side: 'left', wires: [{ from: 'LED', to: 'DIN', kind: 'signal', ...(led.pin ? { pin: led.pin } : {}) }, { from: '5V', to: '5V', kind: 'power' }, { from: 'GND', to: 'GND', kind: 'ground' }], tips: [] });
  const bz = fc.find((r) => r.pad.startsWith('BZ'));
  if (bz) devs.push({ id: 'buzzer', role: 'Buzzer', side: 'left', wires: [{ from: 'BZ+', to: '+', kind: 'power' }, { from: 'BZ-', to: '-', kind: 'signal', ...(bz.pin ? { pin: bz.pin } : {}) }], tips: [] });

  const vtxCtl = byTo(/SmartAudio|Tramp/);
  const hd = byTo(/HD video unit/);
  const analogOsd = fc.some((r) => r.pad === 'VTX / VOUT');
  if (vtxCtl.length || analogOsd) {
    const w: Wire[] = [];
    if (analogOsd) w.push({ from: 'VTX / VOUT', to: 'Video in', kind: 'video' });
    w.push(...uartWires(vtxCtl));
    w.push({ from: 'VBAT / 9V', to: 'Power +', kind: 'power' }, { from: 'GND', to: 'GND', kind: 'ground' });
    devs.push({ id: 'vtx', role: 'VTX', part: owned('vtx'), side: 'right', wires: w, tips: ['Power the VTX from the pad that matches its input range (many take 7-26V, so VBAT or the 9V/10V pad). Never run it without an antenna.'] });
  }
  if (hd.length) devs.push({ id: 'hd', role: 'HD video unit', part: owned('vtx'), side: 'right', wires: [...uartWires(hd), { from: 'VBAT / 9V', to: 'Power +', kind: 'power' }, { from: 'GND', to: 'GND', kind: 'ground' }], tips: ['HD units usually take 9-12V or VBAT. Check yours.'] });
  if (fc.some((r) => r.pad === 'CAM / VIN')) {
    const w: Wire[] = [{ from: 'CAM / VIN', to: 'Video out', kind: 'video' }, { from: '5V', to: 'Power +', kind: 'power' }, { from: 'GND', to: 'GND', kind: 'ground' }];
    if (fc.some((r) => r.pad === 'CC')) w.push({ from: 'CC', to: 'OSD / control', kind: 'signal' });
    devs.push({ id: 'cam', role: 'Camera', part: owned('camera'), side: 'right', wires: w, tips: ['Most analog cameras take 5V or a wide range (5-36V). Check yours before using VBAT.'] });
  }
  for (const [re, role] of [[/^RunCam camera UART/, 'Camera UART'], [/^FrSky OSD/, 'FrSky OSD'], [/^Blackbox logger/, 'Blackbox logger'], [/^MSP device/, 'MSP device']] as Array<[RegExp, string]>) {
    const l = byTo(re);
    if (l.length) devs.push({ id: role.toLowerCase().replace(/\W+/g, '-'), role, side: 'right', wires: uartWires(l), tips: [] });
  }

  const motors = fc.filter((r) => /^M\d$/.test(r.pad));
  const tlm = byTo(/ESC telemetry/)[0];
  const curr = fc.find((r) => r.pad === 'CURR');
  const escW: Wire[] = [...motors.map((m) => ({ from: m.pad, to: m.pad, kind: 'signal' as WireKind, ...(m.pin ? { pin: m.pin } : {}) }))];
  const vb = fc.find((r) => r.pad === 'VBAT');
  if (vb) escW.push({ from: 'VBAT', to: 'VBAT', kind: 'power', ...(vb.pin ? { pin: vb.pin } : {}) });
  if (curr) escW.push({ from: 'CURR', to: 'CURR', kind: 'signal', ...(curr.pin ? { pin: curr.pin } : {}) });
  if (tlm) escW.push({ from: tlm.pad, to: 'TLM', kind: 'signal', ...(tlm.pin ? { pin: tlm.pin } : {}) });
  escW.push({ from: 'GND', to: 'GND', kind: 'ground' });
  devs.push({ id: 'esc', role: 'ESC', part: owned('esc'), side: 'bottom', wires: escW, tips: ['The harness plug pin order differs between brands. Check both ends match before plugging in.'] });
  return devs;
}

const xmlEsc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * Draws the connections as an SVG block diagram: FC in the middle, parts left and right with
 * straight wires, ESC underneath with the battery and motors. Colours come from CSS classes
 * (w-signal, w-power ...), so it follows the app's theme.
 */
export function connectionsSvg(devs: Device[], opts: { motorCount?: number; batteryPart?: string } = {}): string {
  const RH = 22, GAP = 18, HEAD = 34, W = 1020;
  const colX = { left: 20, fc: 340, right: 780 }, BOXW = 220, FCW = 340;
  const out: string[] = [];
  const side = (s: 'left' | 'right') => devs.filter((d) => d.side === s);
  const height = (list: Device[]) => list.reduce((h, d) => h + HEAD + d.wires.length * RH + GAP, 0);
  const fcTop = 20;
  const hasEsc = devs.some((d) => d.side === 'bottom');
  const fcH = Math.max(height(side('left')), height(side('right')), 120) + 10 + (hasEsc ? 40 : 0);
  const title = (d: Device) => d.part ? `${d.role}: ${d.part}` : d.role;
  const short = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

  out.push(`<rect class="dg-fc" x="${colX.fc}" y="${fcTop}" width="${FCW}" height="${fcH}" rx="10"/>`);
  out.push(`<text class="dg-title" x="${colX.fc + FCW / 2}" y="${fcTop + fcH / 2}" text-anchor="middle">Flight controller</text>`);

  for (const s of ['left', 'right'] as const) {
    let y = fcTop + 10;
    for (const d of side(s)) {
      const bx = s === 'left' ? colX.left : colX.right;
      const h = HEAD + d.wires.length * RH;
      out.push(`<g class="dg-dev${d.planned ? ' planned' : ''}" data-dev="${xmlEsc(d.id)}"><rect class="dg-box" x="${bx}" y="${y}" width="${BOXW}" height="${h}" rx="8"/>`);
      out.push(`<text class="dg-name" x="${bx + 10}" y="${y + 21}"><title>${xmlEsc(title(d))}</title>${xmlEsc(short((d.planned ? 'Planned: ' : '') + title(d), 30))}</text>`);
      d.wires.forEach((w, i) => {
        const wy = y + HEAD + i * RH + RH / 2;
        const devX = s === 'left' ? bx + BOXW : bx;
        const fcX = s === 'left' ? colX.fc : colX.fc + FCW;
        out.push(`<line class="w w-${w.kind}" x1="${devX}" y1="${wy}" x2="${fcX}" y2="${wy}"><title>${xmlEsc(`FC ${w.from}${w.pin ? ` (pin ${w.pin})` : ''} → ${d.role} ${w.to}${w.note ? `. ${w.note}` : ''}`)}</title></line>`);
        out.push(`<circle class="dot w-${w.kind}" cx="${devX}" cy="${wy}" r="3.5"/><circle class="dot w-${w.kind}" cx="${fcX}" cy="${wy}" r="3.5"/>`);
        out.push(`<text class="dg-pad" x="${s === 'left' ? devX - 8 : devX + 8}" y="${wy + 4}" text-anchor="${s === 'left' ? 'end' : 'start'}">${xmlEsc(w.to)}</text>`);
        out.push(`<text class="dg-pad dg-fcpad" x="${s === 'left' ? fcX + 8 : fcX - 8}" y="${wy + 4}" text-anchor="${s === 'left' ? 'start' : 'end'}">${xmlEsc(w.from)}${w.pin ? `<tspan class="dg-pin"> ${xmlEsc(w.pin)}</tspan>` : ''}</text>`);
      });
      out.push('</g>');
      y += h + GAP;
    }
  }

  // ESC under the FC: vertical wires from the FC's bottom edge.
  const esc = devs.find((d) => d.side === 'bottom');
  let bottom = fcTop + fcH;
  if (esc) {
    const n = esc.wires.length;
    const pitch = Math.min(56, (FCW - 40) / Math.max(1, n - 1));
    const stagger = pitch < 60;
    const escW = Math.max(FCW + 120, n * pitch + 40);
    const escX = colX.fc + FCW / 2 - escW / 2;
    const escY = fcTop + fcH + 90;
    out.push(`<g class="dg-dev" data-dev="esc"><rect class="dg-box" x="${escX}" y="${escY}" width="${escW}" height="70" rx="8"/>`);
    out.push(`<text class="dg-name" x="${escX + escW / 2}" y="${escY + 62}" text-anchor="middle"><title>${xmlEsc(title(esc))}</title>${xmlEsc(short(title(esc), 44))}</text>`);
    esc.wires.forEach((w, i) => {
      const x = escX + escW / 2 - ((n - 1) * pitch) / 2 + i * pitch;
      const y1 = fcTop + fcH, y2 = escY;
      out.push(`<line class="w w-${w.kind}" x1="${x}" y1="${y1}" x2="${x}" y2="${y2}"><title>${xmlEsc(`FC ${w.from}${w.pin ? ` (pin ${w.pin})` : ''} → ESC ${w.to}${w.note ? `. ${w.note}` : ''}`)}</title></line>`);
      out.push(`<circle class="dot w-${w.kind}" cx="${x}" cy="${y1}" r="3.5"/><circle class="dot w-${w.kind}" cx="${x}" cy="${y2}" r="3.5"/>`);
      const dy = stagger && i % 2 ? 13 : 0;
      out.push(`<text class="dg-pad dg-fcpad" x="${x}" y="${y1 - 8 - dy}" text-anchor="middle">${xmlEsc(short(w.from, 9))}</text>`);
      out.push(`<text class="dg-pad" x="${x}" y="${y2 + 16 + dy}" text-anchor="middle">${xmlEsc(short(w.to, 9))}</text>`);
    });
    out.push('</g>');
    // Battery and motors under the ESC.
    const rowY = escY + 70 + 60;
    const motors = Math.max(4, opts.motorCount ?? 4);
    const extras = devs.filter((d) => d.side === 'esc').map((d) => ({ label: `${d.planned ? 'Planned: ' : ''}${d.role}`, kind: 'battery' as WireKind, wide: true, planned: !!d.planned, dev: d }));
    const items: Array<{ label: string; kind: WireKind; wide: boolean; planned?: boolean; dev?: Device }> = [{ label: opts.batteryPart ? `Battery: ${opts.batteryPart}` : 'Battery (XT60)', kind: 'battery' as WireKind, wide: true }, ...extras, ...Array.from({ length: motors }, (_, i) => ({ label: `Motor ${i + 1}`, kind: 'motor' as WireKind, wide: false }))];
    const widths = items.map((it) => (it.wide ? 220 : 110));
    const total = widths.reduce((a, b) => a + b, 0) + (items.length - 1) * 16;
    const x0 = Math.max(10, colX.fc + FCW / 2 - total / 2);
    // Box centres and ESC attach points (spread along the ESC's bottom edge).
    const cxs = widths.map((w, i) => x0 + widths.slice(0, i).reduce((a, b) => a + b + 16, 0) + w / 2);
    const exs = items.map((_, i) => escX + 20 + ((i + 0.5) * (escW - 40)) / items.length);
    // Each wire turns at its own height so no two run along the same line: the outermost turns highest.
    const left = items.map((_, i) => i).filter((i) => cxs[i] < exs[i]);
    const right = items.map((_, i) => i).filter((i) => cxs[i] >= exs[i]).reverse();
    const turn: number[] = [];
    left.forEach((i, k) => (turn[i] = escY + 70 + 10 + k * 9));
    right.forEach((i, k) => (turn[i] = escY + 70 + 10 + k * 9));
    let x = x0;
    items.forEach((it, i) => {
      const w = widths[i];
      const cx = cxs[i];
      const ex = exs[i];
      const ty = turn[i];
      if (it.dev) out.push(`<g class="dg-dev${it.planned ? ' planned' : ''}" data-dev="${xmlEsc(it.dev.id)}">`);
      out.push(`<path class="w w-${it.kind}${it.kind === 'battery' && !it.dev ? ' thick' : ''}" d="M${ex} ${escY + 70} L${ex} ${ty} L${cx} ${ty} L${cx} ${rowY}" fill="none"><title>${xmlEsc(it.dev ? `${it.dev.role}: ${it.dev.wires.map((w) => `${w.from} → ${w.to}`).join(', ')}` : it.kind === 'battery' ? 'Battery lead to the ESC VBAT+ and GND- pads (with the capacitor)' : `${it.label}: 3 phase wires to the ESC, any order`)}</title></path>`);
      out.push(`<rect class="dg-box" x="${x}" y="${rowY}" width="${w}" height="34" rx="8"/><text class="dg-name small" x="${cx}" y="${rowY + 22}" text-anchor="middle"><title>${xmlEsc(it.label)}</title>${xmlEsc(short(it.label, it.wide ? 30 : 14))}</text>`);
      if (it.dev) out.push('</g>');
      x += w + 16;
    });
    bottom = rowY + 34;
  }
  const H = bottom + 20;
  return `<svg class="wiring-diagram" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Wiring diagram">${out.join('')}</svg>`;
}


// ---------------- FC diagram: every pad group, used or free ----------------

export interface FcPad { pad: string; pin?: string; use: string; used: boolean }
export interface FcGroup { name: string; pads: FcPad[]; note?: string }

/**
 * The FC's pads grouped the way boards print them, from the full `resource` list in a dump
 * (a diff only lists changed pins, so fewer pads show). Says what each is for, or "free".
 */
export function fcPadGroups(entries: DiffEntry[], features: string[], values: Record<string, string>): FcGroup[] {
  const res = entries.map((e) => (e.key.startsWith('resource ') ? parseResource(e.line) : undefined)).filter((r): r is ResourceLine => !!r && r.pin !== 'NONE');
  const ports = entries.map((e) => (e.key.startsWith('serial ') ? parseSerial(e.line) : undefined)).filter((p): p is SerialPortCfg => !!p);
  const pin = (fn: string, i: number) => res.find((r) => r.fn === fn && r.index === i)?.pin;
  const groups: FcGroup[] = [];

  const uarts: FcPad[] = [];
  const nums = [...new Set(res.filter((r) => r.fn === 'SERIAL_TX' || r.fn === 'SERIAL_RX').map((r) => r.index))].sort((a, b) => a - b);
  for (const n of nums) {
    const p = ports.find((x) => x.id === n - 1);
    const fns = p ? describeMask(p.mask) : [];
    let use = fns.length ? fns.join(', ') : 'free';
    if (p && p.mask & FN.RX_SERIAL && values.serialrx_provider) use = use.replace('Serial RX', `Receiver (${values.serialrx_provider})`);
    const txOnly = !!p && !!(p.mask & (FN.VTX_SMARTAUDIO | FN.VTX_TRAMP)) && !(p.mask & ~(FN.VTX_SMARTAUDIO | FN.VTX_TRAMP));
    const rxOnly = !!p && p.mask === FN.ESC_SENSOR;
    if (pin('SERIAL_TX', n)) uarts.push({ pad: `TX${n}`, pin: pin('SERIAL_TX', n), use: rxOnly ? `free (UART${n} is ${use})` : use, used: fns.length > 0 && !rxOnly });
    if (pin('SERIAL_RX', n)) uarts.push({ pad: `RX${n}`, pin: pin('SERIAL_RX', n), use: txOnly ? `free (UART${n} is ${use})` : use, used: fns.length > 0 && !txOnly });
  }
  for (const n of [1, 2]) {
    if (pin('SOFTSERIAL_TX', n)) uarts.push({ pad: `Soft serial ${n}`, pin: pin('SOFTSERIAL_TX', n), use: ports.find((x) => x.id === 29 + n)?.mask ? describeMask(ports.find((x) => x.id === 29 + n)!.mask).join(', ') : 'free', used: !!ports.find((x) => x.id === 29 + n)?.mask });
  }
  if (uarts.length) groups.push({ name: 'UARTs', pads: uarts, note: 'Pads are printed TX1/RX1 or T1/R1. TX goes to the other part\'s RX.' });

  const motors = res.filter((r) => r.fn === 'MOTOR').sort((a, b) => a.index - b.index);
  if (motors.length) groups.push({ name: 'Motor outputs', pads: motors.map((m) => ({ pad: `M${m.index}`, pin: m.pin, use: m.index <= 4 ? `ESC motor ${m.index} signal` : 'free (for 6-8 motors or servos)', used: m.index <= 4 })), note: 'On most stacks these go through the ESC plug, not loose pads.' });

  const power: FcPad[] = [
    { pad: 'VBAT', pin: pin('ADC_BATT', 1), use: 'Battery voltage in (from ESC plug). Also feeds VTX/camera on some boards.', used: !!pin('ADC_BATT', 1) },
    { pad: 'CURR', pin: pin('ADC_CURR', 1), use: (values.current_meter ?? '').toUpperCase() === 'ADC' ? 'ESC current sensor (read)' : 'ESC current sensor (not read: current_meter is not ADC)', used: !!pin('ADC_CURR', 1) && (values.current_meter ?? '').toUpperCase() === 'ADC' },
    { pad: '5V', use: 'Receiver, GPS, LED strip, buzzer, most cameras', used: true },
    { pad: '9V / 10V', use: 'VTX or HD unit, if your board has this pad', used: false },
    { pad: 'GND', use: 'Ground for every part (several pads)', used: true },
  ];
  if (pin('ADC_RSSI', 1)) power.push({ pad: 'RSSI', pin: pin('ADC_RSSI', 1), use: 'Analog RSSI in (rarely used)', used: false });
  groups.push({ name: 'Power and sensing', pads: power, note: 'Which voltages exist depends on the board. Check its diagram.' });

  const osd = features.includes('OSD') || !!pin('OSD_CS', 1);
  if (osd) groups.push({ name: 'Video (analog OSD)', pads: [{ pad: 'CAM / VIN', use: 'Camera video in', used: true }, { pad: 'VTX / VOUT', use: 'Video out to VTX (with OSD)', used: true }] });

  const other: FcPad[] = [];
  if (pin('LED_STRIP', 1)) other.push({ pad: 'LED', pin: pin('LED_STRIP', 1), use: features.includes('LED_STRIP') ? 'LED strip data' : 'free (LED_STRIP feature off)', used: features.includes('LED_STRIP') });
  if (pin('BEEPER', 1)) other.push({ pad: 'BZ+ / BZ-', pin: pin('BEEPER', 1), use: 'Buzzer', used: true });
  if (pin('CAMERA_CONTROL', 1)) other.push({ pad: 'CC', pin: pin('CAMERA_CONTROL', 1), use: 'Camera control (OSD menu wire)', used: true });
  if (pin('PPM', 1)) other.push({ pad: 'PPM', pin: pin('PPM', 1), use: 'PPM receiver input (old receivers)', used: false });
  if (pin('I2C_SCL', 1) || pin('I2C_SDA', 1)) other.push({ pad: 'SDA / SCL', pin: [pin('I2C_SDA', 1), pin('I2C_SCL', 1)].filter(Boolean).join(' / '), use: 'I2C: compass (with GPS) or a barometer', used: false });
  if (pin('LED', 1)) other.push({ pad: 'Status LEDs', pin: pin('LED', 1), use: 'On the board', used: true });
  other.push({ pad: 'USB', use: 'Configurator / this app', used: true });
  other.push({ pad: 'Boot', use: 'Hold while plugging USB in to force DFU (firmware) mode', used: false });
  groups.push({ name: 'Other pads', pads: other });
  return groups;
}

/** Draws the FC pad groups as a board: tiles of pads, filled when used, outlined when free. */
export function fcDiagramSvg(groups: FcGroup[], title = 'Flight controller'): string {
  const COLS = 2, TW = 450, LH = 22, TH = 30, PAD = 16, GAP = 14;
  const cols: FcGroup[][] = [[], []];
  const colH = [0, 0];
  for (const g of groups) {
    const h = TH + g.pads.length * LH + (g.note ? 18 : 0) + 10;
    const c = colH[0] <= colH[1] ? 0 : 1;
    cols[c].push(g);
    colH[c] += h + GAP;
  }
  const W = PAD * 2 + COLS * TW + (COLS - 1) * GAP;
  const H = 50 + Math.max(...colH) + PAD;
  const out: string[] = [`<rect class="fd-board" x="2" y="2" width="${W - 4}" height="${H - 4}" rx="22"/>`];
  for (const [cx, cy] of [[20, 20], [W - 20, 20], [20, H - 20], [W - 20, H - 20]]) out.push(`<circle class="fd-hole" cx="${cx}" cy="${cy}" r="8"/>`);
  out.push(`<text class="dg-title" x="${W / 2}" y="34" text-anchor="middle">${xmlEsc(title)}</text>`);
  cols.forEach((list, ci) => {
    let y = 50;
    const x = PAD + ci * (TW + GAP);
    for (const g of list) {
      const h = TH + g.pads.length * LH + (g.note ? 18 : 0);
      out.push(`<rect class="fd-tile" x="${x}" y="${y}" width="${TW}" height="${h}" rx="8"/><text class="dg-name" x="${x + 12}" y="${y + 20}">${xmlEsc(g.name)}</text>`);
      g.pads.forEach((p, i) => {
        const py = y + TH + i * LH;
        out.push(`<g><title>${xmlEsc(`${p.pad}${p.pin ? ` (${p.pin})` : ''}: ${p.use}`)}</title><rect class="fd-pad ${p.used ? 'used' : 'free'}" x="${x + 12}" y="${py + 3}" width="16" height="14" rx="3"/>`);
        out.push(`<text class="dg-fcpad fd-name" x="${x + 36}" y="${py + 15}">${xmlEsc(p.pad)}</text>`);
        if (p.pin) out.push(`<text class="dg-pad" x="${x + 128}" y="${py + 15}">${xmlEsc(p.pin)}</text>`);
        const use = p.use.length > 46 ? p.use.slice(0, 45) + '…' : p.use;
        out.push(`<text class="dg-pad ${p.used ? 'fd-used' : ''}" x="${x + 178}" y="${py + 15}">${xmlEsc(use)}</text></g>`);
      });
      if (g.note) out.push(`<text class="dg-pad fd-note" x="${x + 12}" y="${y + TH + g.pads.length * LH + 12}">${xmlEsc(g.note.length > 75 ? g.note.slice(0, 74) + '…' : g.note)}</text>`);
      y += h + 10 + GAP;
    }
  });
  return `<svg class="wiring-diagram fc-diagram" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Flight controller pads">${out.join('')}</svg>`;
}


// ---------------- common parts you can add to the plan ----------------

export interface CommonPart {
  label: string;
  /** Parts library category to pick the exact part from. */
  category?: string;
  /** What it needs from the FC: both pads of a free UART, only TX, only RX, or no UART. */
  uart: 'both' | 'tx' | 'rx' | 'none';
  side: 'left' | 'right' | 'esc';
  /** Device id it matches in a quad that already has it set up (so it isn't offered twice). */
  existing?: string;
  wires: (u: string) => Wire[];
  tips: string[];
  /** CLI lines to set it up on UART id (0-based), plus the extra lines. */
  setup?: (id: number) => string[];
  blurb: string;
}

const crossedW = (u: string, dev: string): Wire[] => [
  { from: `${u} TX`, to: `${dev} RX`.trim(), kind: 'signal', note: 'TX goes to the other side\'s RX.' },
  { from: `${u} RX`, to: `${dev} TX`.trim(), kind: 'signal' },
];
const pw = (from: string, to = 'Power +'): Wire[] => [{ from, to, kind: 'power' }, { from: 'GND', to: 'GND', kind: 'ground' }];
const serial = (id: number, mask: number, gps = 57600) => `serial ${id} ${mask} 115200 ${gps} 0 115200`;

/** Generic, board-independent wiring for parts most quads use. No pad positions, only pad names. */
export const COMMON_PARTS: Record<string, CommonPart> = {
  gps: { label: 'GPS (with compass)', uart: 'both', side: 'left', existing: 'gps', blurb: 'For GPS rescue and position in the OSD.',
    wires: (u) => [...crossedW(u, ''), ...pw('5V', '5V'), { from: 'SDA', to: 'SDA (compass)', kind: 'signal', note: 'Only if the GPS has a compass and the FC has SDA/SCL pads.' }, { from: 'SCL', to: 'SCL (compass)', kind: 'signal' }],
    tips: ['Mount the GPS on top, away from the VTX antenna, with a clear view of the sky.'],
    setup: (id) => [serial(id, 2), 'feature GPS', 'set gps_provider = UBLOX', 'set gps_auto_config = ON'] },
  hd: { label: 'HD video (DJI O3/O4, Walksnail, HDZero)', category: 'vtx', uart: 'both', side: 'right', existing: 'hd', blurb: 'Digital VTX + camera; OSD over the UART.',
    wires: (u) => [...crossedW(u, ''), ...pw('9V / 10V / VBAT'), { from: 'SBUS (optional)', to: 'SBUS out (DJI only)', kind: 'signal', note: 'Only if you bind the DJI radio to it. Most leave this off.' }],
    tips: ['Check the unit\'s input voltage: many take 7.4-26V (VBAT or the 9V/10V pad). Never power it on without its antenna.'],
    setup: (id) => [serial(id, 1 + 131072), 'set osd_displayport_device = MSP', 'set vcd_video_system = HD'] },
  vtxsa: { label: 'Analog VTX (SmartAudio)', category: 'vtx', uart: 'tx', side: 'right', existing: 'vtx', blurb: 'Band, channel and power from the app and the OSD.',
    wires: (u) => [{ from: 'VTX / VOUT', to: 'Video in', kind: 'video' }, { from: `${u} TX`, to: 'SmartAudio', kind: 'signal', note: 'Only TX is used.' }, ...pw('VBAT / 9V')],
    tips: ['Never power a VTX without its antenna.'],
    setup: (id) => [serial(id, 2048)] },
  vtxtramp: { label: 'Analog VTX (Tramp)', category: 'vtx', uart: 'tx', side: 'right', existing: 'vtx', blurb: 'For VTXs that use IRC Tramp control.',
    wires: (u) => [{ from: 'VTX / VOUT', to: 'Video in', kind: 'video' }, { from: `${u} TX`, to: 'Tramp', kind: 'signal', note: 'Only TX is used.' }, ...pw('VBAT / 9V')],
    tips: ['Never power a VTX without its antenna.'],
    setup: (id) => [serial(id, 8192)] },
  cam: { label: 'Analog camera', category: 'camera', uart: 'none', side: 'right', existing: 'cam', blurb: 'Camera video into the FC, which adds the OSD.',
    wires: () => [{ from: 'CAM / VIN', to: 'Video out', kind: 'video' }, { from: '5V', to: 'Power +', kind: 'power' }, { from: 'GND', to: 'GND', kind: 'ground' }],
    tips: ['Most analog cameras take 5V or a wide range (5-36V). Check yours before using VBAT.'],
    setup: () => ['feature OSD'] },
  rx: { label: 'Receiver (ELRS / Crossfire)', category: 'receiver', uart: 'both', side: 'left', existing: 'rx', blurb: 'Serial receiver on a full UART.',
    wires: (u) => [...crossedW(u, ''), ...pw('5V', '5V')],
    tips: ['Most ELRS receivers take 5V. Keep the antenna away from carbon and motor wires.'],
    setup: (id) => [serial(id, 64), 'set serialrx_provider = CRSF'] },
  bt: { label: 'Bluetooth module', uart: 'both', side: 'left', blurb: 'Change settings from a phone (MSP over Bluetooth).',
    wires: (u) => [...crossedW(u, ''), ...pw('5V / 3.3V')],
    tips: ['Check the module voltage: some are 3.3V only.'],
    setup: (id) => [serial(id, 1)] },
  esctlm: { label: 'ESC telemetry', uart: 'rx', side: 'left', existing: 'esctlm', blurb: 'ESC temperature, current and rpm in the OSD.',
    wires: (u) => [{ from: `${u} RX`, to: 'ESC TLM', kind: 'signal', note: 'Only RX is used.' }],
    tips: ['Not needed for the RPM filter: bidirectional DShot does that without a wire.'],
    setup: (id) => [serial(id, 1024), 'feature ESC_SENSOR'] },
  led: { label: 'LED strip', uart: 'none', side: 'left', existing: 'led', blurb: 'WS2812 LEDs on the LED pad.',
    wires: () => [{ from: 'LED', to: 'DIN', kind: 'signal', note: 'The arrows on the strip point away from the FC.' }, ...pw('5V', '5V')],
    tips: ['Lots of LEDs draw a lot from 5V. Check the FC\'s 5V current rating.'],
    setup: () => ['feature LED_STRIP'] },
  buzzer: { label: 'Buzzer', uart: 'none', side: 'left', existing: 'buzzer', blurb: 'Lost-quad alarm and beeps.',
    wires: () => [{ from: 'BZ+', to: '+', kind: 'power' }, { from: 'BZ-', to: '-', kind: 'signal' }],
    tips: ['Polarity matters: + to BZ+.'] },
  camctl: { label: 'Camera control (OSD menu)', uart: 'none', side: 'right', blurb: 'Open the camera menu from your sticks.',
    wires: () => [{ from: 'CC', to: 'Camera OSD wire', kind: 'signal', note: 'Some boards need a resistor/capacitor: check the camera maker\'s note.' }],
    tips: ['Needs a CAMERA_CONTROL pad (or resource) on the FC.'] },
  bec: { label: 'Action camera BEC (5V)', uart: 'none', side: 'esc', blurb: 'Powers a GoPro/action camera from the battery.',
    wires: () => [{ from: 'ESC VBAT +', to: 'BEC in +', kind: 'battery' }, { from: 'ESC GND -', to: 'BEC in -', kind: 'ground' }, { from: 'BEC out 5V', to: 'Camera 5V', kind: 'power', note: 'Use the camera\'s power lead (USB-C or a bare-wire cable).' }],
    tips: ['Use a BEC rated for your cell count and at least 2A.'] },
  cap: { label: 'Low-ESR capacitor', uart: 'none', side: 'esc', blurb: 'Soaks up voltage spikes: protects ESC and electronics.',
    wires: () => [{ from: 'ESC VBAT +', to: 'Cap +', kind: 'battery', note: 'Longer leg / unmarked side is +. The stripe is -.' }, { from: 'ESC GND -', to: 'Cap -', kind: 'ground' }],
    tips: ['Rated above the full battery voltage (35V for 6S). Keep legs short.'] },
};

/** UART numbers (1-based) with the pads this part needs still free. */
export function freeUartsFor(groups: FcGroup[], need: CommonPart['uart']): number[] {
  const uarts = groups.find((g) => g.name === 'UARTs')?.pads ?? [];
  const free = (pad: string) => { const p = uarts.find((x) => x.pad === pad); return !!p && !p.used; };
  const nums = [...new Set(uarts.map((p) => Number(p.pad.match(/^(?:TX|RX)(\d+)$/)?.[1])).filter((n) => n > 0))];
  return nums.filter((n) => (need === 'both' ? free(`TX${n}`) && free(`RX${n}`) : need === 'tx' ? free(`TX${n}`) : need === 'rx' ? free(`RX${n}`) : false));
}

/** Planned parts as devices for the diagram and the wizard, with the FC pin names when known. */
export function plannedDevices(planned: PlannedPart[], groups: FcGroup[], parts: Array<DiagramPart & { id?: string }> = []): Device[] {
  const pinOf = (pad: string) => groups.flatMap((g) => g.pads).find((p) => p.pad === pad)?.pin;
  return planned.flatMap((p, i) => {
    const c = COMMON_PARTS[p.kind];
    if (!c) return [];
    const u = p.uart ? `UART${p.uart}` : 'UART?';
    const wires = c.wires(u).map((w) => {
      const m = w.from.match(/^UART(\d+) (TX|RX)$/);
      const pin = m ? pinOf(`${m[2]}${m[1]}`) : pinOf(w.from);
      return pin ? { ...w, pin } : w;
    });
    const part = p.partId ? parts.find((x) => x.id === p.partId) : undefined;
    return [{ id: `plan-${i}-${p.kind}`, role: c.label, ...(part ? { part: `${part.brand} ${part.model}`.trim() } : {}), side: c.side, wires, tips: c.tips, planned: true } as Device];
  });
}

/** CLI lines that set up a planned part (port function + features), or none. */
export function plannedSetup(p: PlannedPart): string[] {
  const c = COMMON_PARTS[p.kind];
  if (!c?.setup) return [];
  if (c.uart !== 'none' && !p.uart) return [];
  return c.setup((p.uart ?? 1) - 1);
}

// ---------------- live check: which parts actually answer ----------------

export type LiveState = 'ok' | 'bad' | 'look';
export interface LiveCheck { state: LiveState; text: string }
export interface LiveInputs {
  armingFlags: string[];
  vtxInfo?: string;
  channels: number[];
  gps?: { fix: boolean; sats: number };
  battery?: { voltage: number; state?: number; cellCount: number };
  telemetry?: Array<{ rpm: number; invalidPct: number }>;
}

/** Turns live readings from the connected quad into a plain status per part. */
export function liveChecks(devs: Device[], i: LiveInputs): Record<string, LiveCheck> {
  const out: Record<string, LiveCheck> = {};
  const flags = i.armingFlags.map((f) => f.toUpperCase());
  for (const d of devs) {
    if (d.planned) continue;
    switch (d.id) {
      case 'rx':
        out.rx = flags.includes('RXLOSS') || flags.includes('FAILSAFE')
          ? { state: 'bad', text: 'No signal. Radio on and bound? If it is, check TX/RX are crossed and the receiver has power.' }
          : i.channels.length >= 4 ? { state: 'ok', text: 'Signal OK, channels coming in.' } : { state: 'look', text: 'Could not read the channels.' };
        break;
      case 'vtx': {
        const t = (i.vtxInfo ?? '').trim();
        if (!t) out.vtx = { state: 'look', text: 'No answer to vtx_info. Check the Video Transmitter tab.' };
        else if (/unknown|unsupported|not (detected|available|configured|ready)|no vtx/i.test(t)) out.vtx = { state: 'bad', text: 'The FC can\'t talk to the VTX. Check the SmartAudio/Tramp wire is on the TX pad, and the VTX has power and an antenna.' };
        else if (/smartaudio|tramp|msp|band|freq/i.test(t)) out.vtx = { state: 'ok', text: 'VTX answering.' };
        else out.vtx = { state: 'look', text: t.split('\n')[0].slice(0, 120) };
        break;
      }
      case 'gps':
        out.gps = !i.gps ? { state: 'look', text: 'No GPS reading.' }
          : i.gps.sats > 0 || i.gps.fix ? { state: 'ok', text: `${i.gps.sats} satellites${i.gps.fix ? ', 3D fix' : ', no fix yet'}.` }
          : { state: 'look', text: 'Talking, 0 satellites so far. Take it outside; a cold start can take a few minutes. Nothing at all after that: check TX/RX are crossed.' };
        break;
      case 'esc': {
        const parts: string[] = [];
        let state: LiveState = 'ok';
        if (i.telemetry?.length) {
          const good = i.telemetry.filter((t) => t.invalidPct < 50).length;
          parts.push(good === i.telemetry.length ? `All ${good} motors answer (bidirectional DShot).` : `${good} of ${i.telemetry.length} motors answer.`);
          if (good < i.telemetry.length) state = 'bad';
        }
        if (i.battery) {
          if (i.battery.voltage < 1 || i.battery.state === 3) {
            parts.push('No battery voltage: plug the battery in (the FC reads it through the ESC plug VBAT wire).');
            state = state === 'ok' && !i.telemetry?.length ? 'look' : state;
          } else parts.push(`VBAT reads ${i.battery.voltage.toFixed(2)} V (${i.battery.cellCount}S).`);
        }
        out.esc = { state: parts.length ? state : 'look', text: parts.join(' ') || 'No ESC reading.' };
        break;
      }
      case 'cam':
        out.cam = { state: 'look', text: 'Check the picture in your goggles.' };
        break;
      case 'hd':
        out.hd = { state: 'look', text: 'Check the OSD shows in your goggles.' };
        break;
      default:
        break;
    }
  }
  return out;
}


/** Which common part a library part is (a SmartAudio VTX, an HD unit...). */
export function kindForPart(p: DiagramPart): string | undefined {
  const spec = (k: string) => String(p.specs?.[k] ?? '');
  if (p.category === 'vtx') {
    const t = `${spec('control')} ${spec('video')} ${p.model}`;
    if (/tramp/i.test(t)) return 'vtxtramp';
    if (/msp|digital|dji|walksnail|hdzero|avatar|\bo3\b|\bo4\b/i.test(t)) return 'hd';
    return 'vtxsa';
  }
  if (p.category === 'camera') return /hd|digital/i.test(spec('video')) ? undefined : 'cam';
  if (p.category === 'receiver') return /crsf|elrs|expresslrs|crossfire|ghost/i.test(`${spec('protocol')} ${p.model}`) ? 'rx' : undefined;
  return undefined;
}
