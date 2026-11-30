/**
 * Parts library: every drone component with its specs, dimensions and where to buy it.
 * Data lives in the catalog/ folder (one file per part type) plus the user's own parts. Unknown values stay out (never guessed); `verified` says
 * whether the numbers were checked against the maker's spec sheet.
 */

export type Category = 'frame' | 'motor' | 'prop' | 'fc' | 'esc' | 'stack' | 'camera' | 'vtx' | 'receiver' | 'antenna' | 'battery' | 'hardware' | 'radio';

export interface BuyLink {
  store: string; // "Amazon", "GEPRC store"
  url: string;
  /** Typical price in USD and the date it was checked (prices are never live). */
  priceUsd?: [number, number];
  checked?: string; // YYYY-MM-DD
  note?: string;
}

export interface Part {
  id: string;
  category: Category;
  brand: string;
  model: string;
  /** On the user's quad (from the My quad profile). */
  owned?: boolean;
  /** Added by the user (user-parts.json), not from the shared catalog. */
  mine?: boolean;
  weightG?: number;
  /** Category-specific numbers, units in the key name (mm, g, kv, a, mah...). */
  specs: Record<string, number | string | boolean | number[] | string[]>;
  links?: BuyLink[];
  notes?: string;
  /** Where the numbers came from. */
  source: string;
  verified: boolean;
}

export interface PartsLibrary {
  version: number;
  updated: string;
  parts: Part[];
}

const CATEGORIES: Category[] = ['frame', 'motor', 'prop', 'fc', 'esc', 'stack', 'camera', 'vtx', 'receiver', 'antenna', 'battery', 'hardware', 'radio'];

/** Returns a list of problems; empty means the library is valid. */
export function validateLibrary(lib: PartsLibrary): string[] {
  const errs: string[] = [];
  const ids = new Set<string>();
  for (const p of lib.parts) {
    const where = `part ${p.id ?? '(no id)'}`;
    if (!p.id || !/^[a-z0-9-]+$/.test(p.id)) errs.push(`${where}: id must be lowercase letters, digits and dashes`);
    if (ids.has(p.id)) errs.push(`${where}: duplicate id`);
    ids.add(p.id);
    if (!CATEGORIES.includes(p.category)) errs.push(`${where}: unknown category ${p.category}`);
    if (!p.brand || !p.model) errs.push(`${where}: brand and model are required`);
    if (!p.source) errs.push(`${where}: source is required`);
    if (p.weightG !== undefined && !(p.weightG > 0)) errs.push(`${where}: weightG must be positive`);
    for (const l of p.links ?? []) {
      if (!/^https:\/\//.test(l.url)) errs.push(`${where}: link must be https`);
      if (l.priceUsd && !l.checked) errs.push(`${where}: a price needs the date it was checked`);
    }
  }
  return errs;
}

// ---- reading sizes from part names ----

/** "2207" -> 22 mm stator diameter, 7 mm stator height. Also "2306.5". */
export function parseMotorSize(name: string): { statorDiameterMm: number; statorHeightMm: number } | undefined {
  const m = name.match(/\b(\d{2})(\d{2}(?:\.\d)?)\b/);
  if (!m) return undefined;
  return { statorDiameterMm: Number(m[1]), statorHeightMm: Number(m[2]) };
}

/**
 * Gemfan-style prop codes: "51499" -> 5.1 in, 4.99 in pitch; "5149" -> 5.1 x 4.9; "5143" -> 5.1 x 4.3.
 * Blade count is not in the code (it comes from "tri-blade" or the spec sheet).
 */
export function parsePropCode(code: string): { diameterIn: number; pitchIn: number } | undefined {
  const m = code.match(/\b(\d)(\d)(\d)(\d{1,2})\b/);
  if (!m) return undefined;
  return { diameterIn: Number(`${m[1]}.${m[2]}`), pitchIn: Number(`${m[3]}.${m[4]}`) };
}

/** "30.5x30.5", "30.5", "20x20", "16x16 M3" -> hole spacing in mm. */
export function parseMountPattern(text: string): number | undefined {
  const m = String(text).match(/(\d+(?:\.\d+)?)\s*(?:x\s*\d+(?:\.\d+)?)?/);
  return m ? Number(m[1]) : undefined;
}

// ---- fit checks ----

export interface FitIssue {
  level: 'ok' | 'check' | 'no';
  message: string;
}

const num = (v: unknown) => (typeof v === 'number' ? v : undefined);
const nums = (v: unknown): number[] => (Array.isArray(v) ? v.filter((x): x is number => typeof x === 'number') : typeof v === 'number' ? [v] : []);

/** Check whether the chosen parts fit the frame. Unknown numbers give "check", never a guess. */
export function checkFit(frame: Part, parts: Part[]): FitIssue[] {
  const out: FitIssue[] = [];
  const f = frame.specs;
  for (const p of parts) {
    const s = p.specs;
    const name = `${p.brand} ${p.model}`;
    if (p.category === 'motor') {
      const want = num(s.mountPatternMm);
      const have = nums(f.motorMountMm);
      if (want === undefined || !have.length) out.push({ level: 'check', message: `${name}: motor mount pattern unknown, check it fits the arms.` });
      else out.push(have.includes(want) ? { level: 'ok', message: `${name}: ${want}x${want} mount fits.` } : { level: 'no', message: `${name}: ${want}x${want} mount, frame takes ${have.join(' / ')}.` });
    }
    if (p.category === 'prop') {
      const d = num(s.diameterIn);
      const max = num(f.maxPropIn);
      if (d === undefined || max === undefined) out.push({ level: 'check', message: `${name}: check prop clearance.` });
      else out.push(d <= max ? { level: 'ok', message: `${name}: ${d} in props fit (max ${max} in).` } : { level: 'no', message: `${name}: ${d} in props are too big (max ${max} in).` });
    }
    if (p.category === 'fc' || p.category === 'esc' || p.category === 'stack') {
      const want = num(s.mountPatternMm);
      const have = nums(f.stackMountMm);
      if (want === undefined || !have.length) out.push({ level: 'check', message: `${name}: stack mount unknown, check it.` });
      else out.push(have.includes(want) ? { level: 'ok', message: `${name}: ${want} mm stack fits.` } : { level: 'no', message: `${name}: ${want} mm stack, frame takes ${have.join(' / ')} mm.` });
    }
    if (p.category === 'camera') {
      const w = num(s.widthMm);
      const have = nums(f.cameraWidthMm);
      if (w === undefined || !have.length) out.push({ level: 'check', message: `${name}: measure the camera's front width (19 mm micro or 28 mm full size).` });
      else if (have.includes(w)) out.push({ level: 'ok', message: `${name}: ${w} mm camera fits.` });
      else if (w < Math.min(...have)) out.push({ level: 'check', message: `${name}: ${w} mm camera in a ${have.join(' / ')} mm mount needs an adapter bracket.` });
      else out.push({ level: 'no', message: `${name}: ${w} mm camera is too wide, frame takes ${have.join(' / ')} mm.` });
    }
  }
  return out;
}

// ---- build totals ----

export interface BuildTotals {
  knownWeightG: number;
  missingWeight: string[];
  /** All-up weight including the battery, only when every part's weight is known. */
  allUpWeightG?: number;
  maxThrustG?: number;
  thrustToWeight?: number;
}

/** Sum weights (motors and props count 4 each) and thrust-to-weight. */
export function buildTotals(parts: Part[]): BuildTotals {
  let known = 0;
  const missing: string[] = [];
  let thrust: number | undefined;
  let sawBattery = false;
  for (const p of parts) {
    if (p.category === 'radio') continue; // ground gear, not on the quad
    if (p.category === 'battery') {
      if (sawBattery) continue; // only one pack flies at a time
      sawBattery = true;
    }
    const qty = p.category === 'motor' || p.category === 'prop' ? 4 : 1;
    if (p.weightG === undefined) missing.push(`${p.brand} ${p.model}`);
    else known += p.weightG * qty;
    if (p.category === 'motor' && typeof p.specs.maxThrustG === 'number') thrust = p.specs.maxThrustG * 4;
  }
  const auw = missing.length ? undefined : known;
  return {
    knownWeightG: Math.round(known * 10) / 10,
    missingWeight: missing,
    allUpWeightG: auw,
    maxThrustG: thrust,
    thrustToWeight: auw && thrust ? Math.round((thrust / auw) * 10) / 10 : undefined,
  };
}
