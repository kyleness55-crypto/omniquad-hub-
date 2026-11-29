/**
 * 3D build viewer: turns a set of parts into simple shapes (boxes, cylinders, discs) in millimetres.
 * The renderer draws them with three.js. Sizes come from each part's specs; when a size is unknown
 * a typical one is used and a note says so, so the picture never pretends to be exact.
 *
 * Axes: X right, Y up, Z forward (camera end). Origin is the centre of the bottom plate.
 */
import { Part, Category, buildTotals, checkFit, BuildTotals, FitIssue, parseMotorSize } from './parts';

export interface Shape {
  kind: 'box' | 'cyl' | 'disc';
  /** box: [x, y, z] size. cyl/disc: [radius, height]. */
  size: number[];
  pos: [number, number, number];
  /** Euler angles in degrees, applied X then Y then Z. */
  rot?: [number, number, number];
  color: string;
  opacity?: number;
  /** Which part this belongs to, for click-to-identify. */
  partId?: string;
  label: string;
}

export interface Stat {
  label: string;
  value: string;
  /** How it was worked out, in plain words. */
  how: string;
  estimate: boolean;
  level?: 'ok' | 'check' | 'no';
}

export interface BuildModel {
  shapes: Shape[];
  notes: string[];
  totals: BuildTotals;
  fits: FitIssue[];
  /** All-up weight with typical weights filled in for parts not weighed (clearly an estimate). */
  estimate?: { allUpWeightG: number; thrustToWeight?: number; guessed: string[] };
  stats: Stat[];
  /** Size of the whole quad, for framing the camera. */
  spanMm: number;
}

/** The categories you can swap in the viewer, in display order. */
export const SLOTS: Category[] = ['frame', 'motor', 'prop', 'stack', 'fc', 'esc', 'camera', 'vtx', 'antenna', 'receiver', 'battery'];

const COLORS: Record<string, string> = {
  carbon: '#2e3136',
  carbonTop: '#3a3e44',
  standoff: '#c9a227',
  motor: '#b23a3a',
  bell: '#d9534f',
  prop: '#f2a93b',
  fc: '#2a7d4f',
  esc: '#1f5f8b',
  camera: '#222222',
  lens: '#4a6fa5',
  vtx: '#6d4c9f',
  antenna: '#9aa0a6',
  receiver: '#e0e0e0',
  battery: '#c2185b',
  strap: '#111111',
};

/** Typical weights by category, only for the estimate (never shown as a part's real weight). */
const TYPICAL_G: Partial<Record<Category, number>> = { frame: 120, prop: 4.5, fc: 8, esc: 14, stack: 22, camera: 6, vtx: 7, antenna: 4, receiver: 1.5, battery: 180, motor: 33 };

const n = (v: unknown) => (typeof v === 'number' ? v : undefined);
const ns = (v: unknown): number[] => (Array.isArray(v) ? v.filter((x): x is number => typeof x === 'number') : typeof v === 'number' ? [v] : []);
const name = (p?: Part) => (p ? `${p.brand} ${p.model}` : '');

/** Pick one part per slot from the given ids (later ids win), falling back to what is owned. */
export function chooseParts(all: Part[], ids: string[] | undefined): Part[] {
  const out = new Map<Category, Part>();
  for (const p of all) if (p.owned && SLOTS.includes(p.category) && !out.has(p.category)) out.set(p.category, p);
  for (const id of ids ?? []) {
    const p = all.find((x) => x.id === id);
    if (p && SLOTS.includes(p.category)) out.set(p.category, p);
  }
  return [...out.values()];
}

export function buildModel(parts: Part[]): BuildModel {
  const get = (c: Category) => parts.find((p) => p.category === c);
  const frame = get('frame');
  const motor = get('motor');
  const prop = get('prop');
  const fc = get('fc');
  const esc = get('esc');
  const stack = get('stack');
  const camera = get('camera');
  const vtx = get('vtx');
  const antenna = get('antenna');
  const rx = get('receiver');
  const battery = get('battery');
  const notes: string[] = [];
  const shapes: Shape[] = [];
  const f = frame?.specs ?? {};

  // ---- frame ----
  const propIn = n(prop?.specs.diameterIn) ?? n(f.maxPropIn) ?? 5;
  let wheelbase = n(f.wheelbaseMm);
  if (wheelbase === undefined) {
    wheelbase = Math.round(propIn * 44); // typical: 5 in -> ~220-225 mm
    notes.push(`${frame ? name(frame) : 'Frame'}: wheelbase not known, drawn as a typical ${propIn} inch (${wheelbase} mm).`);
  }
  const armT = n(f.armThicknessMm) ?? 4;
  if (n(f.armThicknessMm) === undefined) notes.push('Arm thickness not known, drawn as 4 mm.');
  const gap = n(f.plateGapMm) ?? 25;
  const bodyL = 120;
  const bodyW = 42;
  const fid = frame?.id;
  shapes.push({ kind: 'box', size: [bodyW, armT, bodyL], pos: [0, armT / 2, 0], color: COLORS.carbon, partId: fid, label: name(frame) || 'Frame' });
  const half = wheelbase / 2;
  const motorXZ: Array<[number, number]> = [
    [half * Math.SQRT1_2, half * Math.SQRT1_2], // front right
    [-half * Math.SQRT1_2, half * Math.SQRT1_2], // front left
    [half * Math.SQRT1_2, -half * Math.SQRT1_2], // rear right
    [-half * Math.SQRT1_2, -half * Math.SQRT1_2], // rear left
  ];
  for (const [x, z] of motorXZ) {
    const ang = (Math.atan2(x, z) * 180) / Math.PI;
    shapes.push({ kind: 'box', size: [14, armT, half], pos: [x / 2, armT / 2, z / 2], rot: [0, ang, 0], color: COLORS.carbon, partId: fid, label: name(frame) || 'Frame' });
  }
  const topY = armT + gap;
  shapes.push({ kind: 'box', size: [bodyW, 2, bodyL - 15], pos: [0, topY + 1, -5], color: COLORS.carbonTop, partId: fid, label: name(frame) || 'Frame' });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    shapes.push({ kind: 'cyl', size: [2.5, gap], pos: [sx * (bodyW / 2 - 4), armT + gap / 2, sz * (bodyL / 2 - 14) - 5], color: COLORS.standoff, partId: fid, label: 'Standoff' });
  }

  // ---- motors and props ----
  const size: { statorDiameterMm?: number; statorHeightMm?: number } = (motor && parseMotorSize(motor.model)) || {};
  const statorD = n(motor?.specs.statorDiameterMm) ?? size.statorDiameterMm ?? 22;
  const statorH = n(motor?.specs.statorHeightMm) ?? size.statorHeightMm ?? 7;
  if (!motor) notes.push('No motor chosen: drawn as a typical 2207.');
  const bellR = (statorD + 6) / 2;
  const motorH = statorH + 11;
  const blades = n(prop?.specs.blades) ?? 2;
  const propR = (propIn * 25.4) / 2;
  const propY = armT + motorH + 4;
  motorXZ.forEach(([x, z], i) => {
    shapes.push({ kind: 'cyl', size: [bellR - 1, 4], pos: [x, armT + 2, z], color: COLORS.motor, partId: motor?.id, label: name(motor) || 'Motor' });
    shapes.push({ kind: 'cyl', size: [bellR, motorH - 4], pos: [x, armT + 4 + (motorH - 4) / 2, z], color: COLORS.bell, partId: motor?.id, label: name(motor) || 'Motor' });
    shapes.push({ kind: 'cyl', size: [2.5, 8], pos: [x, armT + motorH + 3, z], color: COLORS.antenna, partId: motor?.id, label: 'Prop nut' });
    shapes.push({ kind: 'disc', size: [propR, 0.5], pos: [x, propY, z], color: COLORS.prop, opacity: 0.18, partId: prop?.id, label: name(prop) || 'Prop' });
    for (let b = 0; b < blades; b++) {
      const a = (360 / blades) * b + i * 17;
      const rad = (a * Math.PI) / 180;
      const r = propR / 2;
      shapes.push({ kind: 'box', size: [propR - 4, 1.5, 11], pos: [x + Math.cos(rad) * r, propY, z - Math.sin(rad) * r], rot: [0, a, 0], color: COLORS.prop, opacity: 0.9, partId: prop?.id, label: name(prop) || 'Prop' });
    }
  });
  if (!prop) notes.push('No props chosen.');

  // ---- stack ----
  const mount = n(stack?.specs.mountPatternMm) ?? n(fc?.specs.mountPatternMm) ?? n(esc?.specs.mountPatternMm) ?? 30.5;
  const board = mount + 6;
  if (esc || stack) shapes.push({ kind: 'box', size: [board, 5, board], pos: [0, armT + 4, 0], color: COLORS.esc, partId: (esc ?? stack)!.id, label: name(esc ?? stack) });
  if (fc || stack) shapes.push({ kind: 'box', size: [board, 4, board], pos: [0, armT + 14, 0], color: COLORS.fc, partId: (fc ?? stack)!.id, label: name(fc ?? stack) });

  // ---- camera ----
  const camW = n(camera?.specs.widthMm) ?? 19;
  const camZ = bodyL / 2 - camW / 2 - 2;
  const camY = armT + gap / 2;
  if (camera) {
    shapes.push({ kind: 'box', size: [camW, camW, camW + 4], pos: [0, camY, camZ], rot: [-25, 0, 0], color: COLORS.camera, partId: camera.id, label: name(camera) });
    shapes.push({ kind: 'cyl', size: [camW * 0.33, 8], pos: [0, camY + Math.sin((25 * Math.PI) / 180) * (camW / 2 + 4), camZ + Math.cos((25 * Math.PI) / 180) * (camW / 2 + 4)], rot: [65, 0, 0], color: COLORS.lens, partId: camera.id, label: name(camera) });
    const mounts = ns(f.cameraWidthMm);
    if (mounts.length && !mounts.includes(camW)) {
      const m = Math.min(...mounts);
      if (camW < m) {
        for (const sx of [-1, 1]) shapes.push({ kind: 'box', size: [(m - camW) / 2, camW + 4, camW], pos: [sx * (camW / 2 + (m - camW) / 4), camY, camZ], color: '#f39c12', label: `Adapter bracket (${camW} to ${m} mm)` });
        notes.push(`Orange: the ${camW} mm camera needs a ${camW} to ${m} mm adapter bracket in this frame.`);
      }
    }
  }

  // ---- VTX, antenna, receiver ----
  if (vtx) shapes.push({ kind: 'box', size: [27, 6, 27], pos: [0, armT + 22, -34], color: COLORS.vtx, partId: vtx.id, label: name(vtx) });
  if (antenna || vtx) {
    const a = antenna ?? vtx!;
    shapes.push({ kind: 'cyl', size: [2.5, 45], pos: [0, topY + 18, -bodyL / 2 - 4], rot: [-35, 0, 0], color: COLORS.antenna, partId: a.id, label: name(a) });
    shapes.push({ kind: 'cyl', size: [8, 10], pos: [0, topY + 38, -bodyL / 2 - 17], rot: [-35, 0, 0], color: COLORS.antenna, partId: a.id, label: name(a) });
  }
  if (rx) {
    shapes.push({ kind: 'box', size: [11, 4, 18], pos: [14, armT + 22, -48], color: COLORS.receiver, partId: rx.id, label: name(rx) });
    for (const sx of [-1, 1]) shapes.push({ kind: 'cyl', size: [1, 40], pos: [sx * 60, armT + 2, -52 - Math.abs(sx) * 10], rot: [0, 0, 80 * sx], color: COLORS.receiver, partId: rx.id, label: `${name(rx)} antenna` });
  }

  // ---- battery on top ----
  if (battery) {
    const cells = n(battery.specs.cells) ?? 6;
    const mah = n(battery.specs.capacityMah) ?? 1100;
    // Typical LiPo: ~0.0115 cm^3 per mAh per cell; 6S 1100 ~ 76 x 35 x 38 mm.
    const len = n(battery.specs.lengthMm) ?? Math.round(76 * Math.sqrt(mah / 1100));
    const wid = n(battery.specs.widthMm) ?? 35;
    const hei = n(battery.specs.heightMm) ?? Math.round(38 * (cells / 6));
    if (n(battery.specs.lengthMm) === undefined) notes.push(`${name(battery)}: size not known, drawn as a typical ${cells}S ${mah} mAh pack (${len} x ${wid} x ${hei} mm).`);
    shapes.push({ kind: 'box', size: [wid, hei, len], pos: [0, topY + 2 + hei / 2, -5], color: COLORS.battery, partId: battery.id, label: name(battery) });
    shapes.push({ kind: 'box', size: [wid + 2, hei + 2, 20], pos: [0, topY + 2 + hei / 2, -5], color: COLORS.strap, partId: battery.id, label: 'Battery strap' });
  }

  // ---- totals and fit ----
  const onQuad = parts.filter((p) => p.category !== 'frame');
  const withFrameWeight = frame && frame.weightG === undefined && n(f.approxWeightG) !== undefined ? parts.map((p) => (p === frame ? { ...p, weightG: n(f.approxWeightG) } : p)) : parts;
  if (withFrameWeight !== parts) notes.push(`${name(frame)}: weight is the listing's approximate ${n(f.approxWeightG)} g.`);
  const totals = buildTotals(withFrameWeight);
  const fits = frame ? checkFit(frame, onQuad) : [];
  let estimate: BuildModel['estimate'];
  if (totals.allUpWeightG === undefined) {
    const guessed: string[] = [];
    const filled = withFrameWeight.map((p) => {
      if (p.weightG !== undefined || p.category === 'radio') return p;
      const w = n(p.specs.typicalWeightG) ?? n(p.specs.approxWeightG) ?? TYPICAL_G[p.category];
      if (w === undefined) return p;
      guessed.push(`${name(p)} ~${w} g`);
      return { ...p, weightG: w };
    });
    const t = buildTotals(filled);
    if (t.allUpWeightG !== undefined) estimate = { allUpWeightG: Math.round(t.allUpWeightG), thrustToWeight: t.thrustToWeight, guessed };
  }
  const stats = buildStats(parts, totals, estimate);
  return { shapes, notes, totals, fits, estimate, stats, spanMm: wheelbase * Math.SQRT1_2 + propR * 2 };
}

/** Performance numbers from the specs. Anything not straight from a spec sheet is marked as an estimate. */
export function buildStats(parts: Part[], totals: BuildTotals, est?: BuildModel['estimate']): Stat[] {
  const motor = parts.find((p) => p.category === 'motor');
  const battery = parts.find((p) => p.category === 'battery');
  const prop = parts.find((p) => p.category === 'prop');
  const out: Stat[] = [];
  const weight = totals.allUpWeightG ?? est?.allUpWeightG;
  const weightEst = totals.allUpWeightG === undefined;
  const thrust = totals.maxThrustG;
  const cells = n(battery?.specs.cells);
  const mah = n(battery?.specs.capacityMah);
  if (weight) out.push({ label: 'All-up weight', value: `${weightEst ? '~' : ''}${weight} g`, how: weightEst ? 'Parts not weighed use typical weights. Weigh the quad with a battery for the real number.' : 'Sum of every part with the battery.', estimate: weightEst });
  if (thrust) out.push({ label: 'Max thrust', value: `${(thrust / 1000).toFixed(2)} kg`, how: `4 x ${n(motor?.specs.maxThrustG)} g from the motor's thrust chart (that chart's prop and battery; yours may differ a little).`, estimate: false });
  if (thrust && weight) {
    const twr = thrust / weight;
    out.push({ label: 'Thrust-to-weight', value: `${weightEst ? '~' : ''}${twr.toFixed(1)} : 1`, how: 'Max thrust divided by weight. Under 4 feels sluggish, 6 to 10 is lively freestyle, over 12 is very punchy.', estimate: weightEst, level: twr < 4 ? 'no' : twr < 6 ? 'check' : 'ok' });
    const hover = Math.sqrt(weight / thrust) * 100;
    out.push({ label: 'Hover throttle', value: `~${Math.round(hover)}%`, how: 'Thrust grows about with throttle squared, so hover = square root of (weight / max thrust). Your logs show the real number.', estimate: true });
  }
  const kv = n(motor?.specs.kv);
  if (kv && cells) {
    const vFull = cells * 4.2;
    out.push({ label: 'Top motor speed', value: `~${Math.round((kv * vFull) / 100) * 100} rpm`, how: `${kv} KV x ${vFull.toFixed(1)} V (full ${cells}S pack), with no load. Under load it is about 15-20% lower.`, estimate: true });
  }
  const maxA = n(motor?.specs.maxCurrentA);
  if (maxA) {
    const peak = maxA * 4;
    const c = n(battery?.specs.cRating);
    const packA = c && mah ? (c * mah) / 1000 : undefined;
    out.push({
      label: 'Peak current',
      value: `${Math.round(peak)} A`,
      how: `4 x ${maxA} A motor max${packA ? `. Your pack claims ${Math.round(packA)} A (${c}C x ${mah} mAh); real packs give much less than the label, so short punches only` : ''}.`,
      estimate: false,
      level: packA && packA < peak ? 'check' : undefined,
    });
    if (cells) out.push({ label: 'Peak power', value: `~${Math.round((peak * cells * 3.7) / 10) * 10} W`, how: `${Math.round(peak)} A x ${(cells * 3.7).toFixed(1)} V nominal.`, estimate: true });
  }
  if (weight && cells && mah) {
    // Typical 5 inch efficiency at hover is ~5 g per watt; usable capacity ~80% of the label.
    const propIn = n(prop?.specs.diameterIn) ?? 5;
    const gPerW = propIn >= 6 ? 6.5 : propIn >= 4.5 ? 5 : 4;
    const hoverW = weight / gPerW;
    const hoverA = hoverW / (cells * 3.7);
    const usableAh = (mah / 1000) * 0.8;
    const hoverMin = (usableAh / hoverA) * 60;
    out.push({ label: 'Flight time, hovering', value: `~${Math.round(hoverMin)} min`, how: `About ${gPerW} g per watt at hover for ${propIn} in props, ${Math.round(hoverW)} W from ${Math.round(usableAh * 1000)} mAh usable (80%).`, estimate: true });
    out.push({ label: 'Flight time, freestyle', value: `~${Math.max(1, Math.round(hoverMin / 3.5))}-${Math.round(hoverMin / 2.5)} min`, how: 'Freestyle averages roughly 2.5 to 3.5 times hover power. Land at 3.5 V per cell resting.', estimate: true });
  }
  return out;
}
