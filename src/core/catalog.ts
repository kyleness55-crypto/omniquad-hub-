/**
 * Shared parts catalog: one JSON file per part type in the repo's catalog/ folder, plus a small
 * manifest with a hash per file. The app keeps a local copy and only downloads files whose hash
 * changed, so a big catalog never slows startup.
 *
 * Also: the manual "add a part" form (key specs per part type), turning a Claude-read spec sheet
 * into a draft for that form, and the prefilled GitHub issue for sharing a part back.
 */
import { createHash } from 'node:crypto';
import { Category, Part, validateLibrary } from './parts';

export const CATALOG_REPO = 'kyleness55-crypto/omniquad-hub-';
export const CATALOG_RAW_BASE = `https://raw.githubusercontent.com/${CATALOG_REPO}/main/catalog`;

export interface CatalogManifest {
  version: number;
  updated: string;
  files: Record<string, { file: string; sha256: string; count: number }>;
}

export interface CatalogFile {
  category: Category;
  parts: Part[];
}

export const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

/** File text for one category, stable so the hash only changes when the parts do. */
export function catalogFileText(category: Category, parts: Part[]): string {
  const sorted = [...parts].filter((p) => p.category === category).sort((a, b) => `${a.brand} ${a.model}`.localeCompare(`${b.brand} ${b.model}`));
  return `${JSON.stringify({ category, parts: sorted.map(({ owned: _o, mine: _m, ...p }) => p) }, null, 1)}\n`;
}

/** Builds every category file and the manifest. */
export function buildCatalog(parts: Part[], version: number, updated: string): { manifest: CatalogManifest; files: Record<string, string> } {
  const files: Record<string, string> = {};
  const manifest: CatalogManifest = { version, updated, files: {} };
  const cats = [...new Set(parts.map((p) => p.category))].sort();
  for (const c of cats) {
    const text = catalogFileText(c, parts);
    const file = `${c}.json`;
    files[file] = text;
    manifest.files[c] = { file, sha256: sha256(text), count: parts.filter((p) => p.category === c).length };
  }
  return { manifest, files };
}

/** Which category files to download: new or with a different hash. */
export function changedFiles(local: CatalogManifest | undefined, remote: CatalogManifest): string[] {
  return Object.entries(remote.files)
    .filter(([c, f]) => local?.files[c]?.sha256 !== f.sha256)
    .map(([, f]) => f.file);
}

/** Checks a downloaded file against the manifest and the parts rules. Returns problems. */
export function checkCatalogFile(text: string, expectedSha: string, category: string): string[] {
  if (sha256(text) !== expectedSha) return [`${category}: download didn't match the manifest`];
  let j: CatalogFile;
  try {
    j = JSON.parse(text) as CatalogFile;
  } catch {
    return [`${category}: not valid JSON`];
  }
  if (j.category !== category || !Array.isArray(j.parts)) return [`${category}: wrong shape`];
  if (j.parts.some((p) => p.category !== category)) return [`${category}: holds parts of another type`];
  return validateLibrary({ version: 1, updated: '', parts: j.parts });
}

export const isManifest = (x: unknown): x is CatalogManifest =>
  !!x && typeof (x as CatalogManifest).version === 'number' && typeof (x as CatalogManifest).files === 'object' &&
  Object.values((x as CatalogManifest).files).every((f) => typeof f?.file === 'string' && /^[a-z]+\.json$/.test(f.file) && /^[0-9a-f]{64}$/.test(f.sha256));

/** Catalog parts plus the user's own, with "on my quad" flags from the user's build. */
export function combineParts(catalog: Part[], mine: Part[], ownedIds: ReadonlySet<string>): Part[] {
  const mineIds = new Set(mine.map((p) => p.id));
  return [...catalog.filter((p) => !mineIds.has(p.id)).map((p) => ({ ...p, mine: false })), ...mine.map((p) => ({ ...p, mine: true }))].map((p) => ({ ...p, owned: ownedIds.has(p.id) }));
}

// ---------------- Manual add form ----------------

export interface PartField {
  key: string;
  label: string;
  unit?: string;
  type: 'number' | 'text' | 'list' | 'bool';
  hint?: string;
}

export const CATEGORY_LABELS: Record<Category, string> = {
  frame: 'Frame', motor: 'Motor', prop: 'Props', fc: 'Flight controller', esc: 'ESC', stack: 'Stack (FC + ESC)', camera: 'Camera',
  vtx: 'Video transmitter', receiver: 'Receiver', antenna: 'Antenna', battery: 'Battery', hardware: 'Hardware', radio: 'Radio',
};

/** Key specs per part type. Keys match what fit checks, 3D Build and the tune wizard read. */
export const PART_FIELDS: Record<Category, PartField[]> = {
  frame: [
    { key: 'wheelbaseMm', label: 'Wheelbase', unit: 'mm', type: 'number' },
    { key: 'maxPropIn', label: 'Max prop size', unit: 'in', type: 'number' },
    { key: 'armThicknessMm', label: 'Arm thickness', unit: 'mm', type: 'number' },
    { key: 'stackMountMm', label: 'Stack mount', unit: 'mm', type: 'list', hint: 'e.g. 30.5, 20' },
    { key: 'motorMountMm', label: 'Motor mount', unit: 'mm', type: 'list', hint: 'e.g. 16' },
    { key: 'cameraWidthMm', label: 'Camera width', unit: 'mm', type: 'list', hint: 'e.g. 19, 20' },
    { key: 'plateGapMm', label: 'Gap between plates', unit: 'mm', type: 'number' },
    { key: 'layout', label: 'Layout', type: 'text', hint: 'True X, Deadcat, Squashed X' },
  ],
  motor: [
    { key: 'kv', label: 'KV', type: 'number' },
    { key: 'statorDiameterMm', label: 'Stator width', unit: 'mm', type: 'number', hint: '22 for a 2207' },
    { key: 'statorHeightMm', label: 'Stator height', unit: 'mm', type: 'number', hint: '7 for a 2207' },
    { key: 'cells', label: 'Battery cells', type: 'text', hint: 'e.g. 6S' },
    { key: 'mountPatternMm', label: 'Mount pattern', unit: 'mm', type: 'number', hint: '16 for 16x16' },
    { key: 'shaftMm', label: 'Shaft', unit: 'mm', type: 'number' },
    { key: 'maxThrustG', label: 'Max thrust', unit: 'g', type: 'number' },
    { key: 'maxCurrentA', label: 'Max current', unit: 'A', type: 'number' },
  ],
  prop: [
    { key: 'diameterIn', label: 'Diameter', unit: 'in', type: 'number' },
    { key: 'pitchIn', label: 'Pitch', unit: 'in', type: 'number' },
    { key: 'blades', label: 'Blades', type: 'number' },
    { key: 'hubFits', label: 'Fits shaft', type: 'text', hint: 'e.g. 5mm / M5' },
  ],
  fc: [
    { key: 'mcu', label: 'Processor', type: 'text', hint: 'STM32F405, STM32F722, STM32H743, AT32F435' },
    { key: 'gyro', label: 'Gyro', type: 'text', hint: 'ICM42688P, BMI270' },
    { key: 'mountPatternMm', label: 'Mount pattern', unit: 'mm', type: 'number', hint: '30.5 or 20' },
    { key: 'firmware', label: 'Firmware target', type: 'text' },
    { key: 'osd', label: 'Analog OSD', type: 'bool' },
    { key: 'bluetooth', label: 'Bluetooth', type: 'bool' },
  ],
  esc: [
    { key: 'currentA', label: 'Current (continuous)', unit: 'A', type: 'number' },
    { key: 'cells', label: 'Battery cells', type: 'text', hint: 'e.g. 3-6S' },
    { key: 'firmware', label: 'Firmware', type: 'text', hint: 'BLHeli_S, Bluejay, AM32, BLHeli_32' },
    { key: 'target', label: 'Target / layout', type: 'text', hint: 'e.g. J-H-70' },
    { key: 'mountPatternMm', label: 'Mount pattern', unit: 'mm', type: 'number' },
  ],
  stack: [
    { key: 'mcu', label: 'FC processor', type: 'text' },
    { key: 'currentA', label: 'ESC current', unit: 'A', type: 'number' },
    { key: 'cells', label: 'Battery cells', type: 'text' },
    { key: 'mountPatternMm', label: 'Mount pattern', unit: 'mm', type: 'number' },
  ],
  camera: [
    { key: 'widthMm', label: 'Width', unit: 'mm', type: 'number', hint: '14 nano, 19 micro, 22 mini' },
    { key: 'video', label: 'Video system', type: 'text', hint: 'Analog, DJI, Walksnail, HDZero' },
    { key: 'resolutionTvl', label: 'Resolution', unit: 'TVL', type: 'number' },
    { key: 'fovDeg', label: 'Field of view', unit: '°', type: 'number' },
  ],
  vtx: [
    { key: 'powerLevelsMw', label: 'Power levels', unit: 'mW', type: 'list', hint: 'e.g. 25, 200, 600' },
    { key: 'control', label: 'Control', type: 'text', hint: 'SmartAudio, Tramp, MSP' },
    { key: 'video', label: 'Video system', type: 'text', hint: 'Analog, DJI O4, Walksnail, HDZero' },
    { key: 'mountPatternMm', label: 'Mount pattern', unit: 'mm', type: 'number' },
  ],
  receiver: [
    { key: 'protocol', label: 'Protocol', type: 'text', hint: 'ExpressLRS, Crossfire, Tracer' },
    { key: 'band', label: 'Band', type: 'text', hint: '2.4GHz, 900MHz' },
    { key: 'chip', label: 'Chip', type: 'text' },
  ],
  antenna: [
    { key: 'band', label: 'Band', type: 'text', hint: '5.8GHz' },
    { key: 'polarization', label: 'Polarization', type: 'text', hint: 'RHCP, LHCP' },
    { key: 'connector', label: 'Connector', type: 'text', hint: 'SMA, RP-SMA, U.FL, MMCX' },
  ],
  battery: [
    { key: 'cells', label: 'Cells', type: 'number' },
    { key: 'capacityMah', label: 'Capacity', unit: 'mAh', type: 'number' },
    { key: 'cRating', label: 'C rating', type: 'number' },
    { key: 'connector', label: 'Connector', type: 'text', hint: 'XT60, XT30' },
  ],
  hardware: [
    { key: 'use', label: 'Used for', type: 'text' },
    { key: 'thread', label: 'Thread', type: 'text' },
    { key: 'lengthMm', label: 'Length', unit: 'mm', type: 'number' },
  ],
  radio: [
    { key: 'protocol', label: 'Protocol', type: 'text', hint: 'ExpressLRS, Crossfire' },
    { key: 'moduleBay', label: 'Module bay', type: 'text', hint: 'Internal, JR, nano' },
    { key: 'firmware', label: 'Firmware', type: 'text', hint: 'EdgeTX' },
  ],
};

export interface PartForm {
  category: Category;
  brand: string;
  model: string;
  weightG?: string;
  specs: Record<string, string>;
  link?: string;
  priceUsd?: string;
  notes?: string;
  source?: string;
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);

/** Form -> Part. Blank fields stay out; numbers are checked. Returns the part or the problems. */
export function partFromForm(f: PartForm, existingIds: Iterable<string>, today: string): { part?: Part; errors: string[] } {
  const errors: string[] = [];
  const fields = PART_FIELDS[f.category];
  if (!fields) return { errors: ['Pick a part type.'] };
  if (!f.brand.trim()) errors.push('Brand is needed.');
  if (!f.model.trim()) errors.push('Model is needed.');
  const specs: Part['specs'] = {};
  for (const fd of fields) {
    const raw = (f.specs[fd.key] ?? '').trim();
    if (!raw) continue;
    if (fd.type === 'number') {
      const n = Number(raw);
      if (!Number.isFinite(n) || n <= 0) errors.push(`${fd.label}: needs a positive number.`);
      else specs[fd.key] = n;
    } else if (fd.type === 'list') {
      const ns = raw.split(/[,/x ]+/).filter(Boolean).map(Number);
      if (!ns.length || ns.some((n) => !Number.isFinite(n) || n <= 0)) errors.push(`${fd.label}: numbers separated by commas.`);
      else specs[fd.key] = ns;
    } else if (fd.type === 'bool') {
      specs[fd.key] = /^(y|yes|true|1|on)$/i.test(raw);
    } else specs[fd.key] = raw.slice(0, 80);
  }
  let weightG: number | undefined;
  if (f.weightG?.trim()) {
    weightG = Number(f.weightG);
    if (!(weightG > 0 && weightG < 5000)) errors.push('Weight: grams, more than 0.');
  }
  const link = f.link?.trim();
  if (link && !/^https:\/\/\S+$/.test(link)) errors.push('Link must start with https://');
  let price: number | undefined;
  if (f.priceUsd?.trim()) {
    price = Number(f.priceUsd);
    if (!(price > 0)) errors.push('Price: a number in US dollars.');
  }
  if (errors.length) return { errors };
  const ids = new Set(existingIds);
  const base = slug(`${f.brand} ${f.model}`) || 'part';
  let id = base;
  for (let i = 2; ids.has(id); i++) id = `${base}-${i}`;
  const store = link ? (/amazon\./i.test(link) ? 'Amazon' : new URL(link).hostname.replace(/^www\./, '')) : '';
  const part: Part = {
    id,
    category: f.category,
    brand: f.brand.trim(),
    model: f.model.trim(),
    ...(weightG ? { weightG } : {}),
    specs,
    ...(link ? { links: [{ store, url: link, ...(price ? { priceUsd: [price, price] as [number, number], checked: today } : {}) }] } : {}),
    ...(f.notes?.trim() ? { notes: f.notes.trim().slice(0, 400) } : {}),
    source: f.source?.trim() || (link ? link : `Entered by hand ${today}`),
    verified: false,
  };
  const v = validateLibrary({ version: 1, updated: '', parts: [part] });
  return v.length ? { errors: v } : { part, errors: [] };
}

/** Part -> form values (for editing a draft Claude made, or a part you added). */
export function formFromPart(p: Part): PartForm {
  const specs: Record<string, string> = {};
  for (const fd of PART_FIELDS[p.category] ?? []) {
    const v = p.specs[fd.key];
    if (v === undefined) continue;
    specs[fd.key] = Array.isArray(v) ? v.join(', ') : typeof v === 'boolean' ? (v ? 'yes' : 'no') : String(v);
  }
  const l = p.links?.[0];
  return { category: p.category, brand: p.brand, model: p.model, weightG: p.weightG ? String(p.weightG) : '', specs, link: l?.url ?? '', priceUsd: l?.priceUsd ? String(l.priceUsd[0]) : '', notes: p.notes ?? '', source: p.source };
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
/** Spec names Claude might use for each form key. */
const ALIASES: Record<string, string[]> = {
  statorDiameterMm: ['statorwidth', 'statordiameter', 'stator'], statorHeightMm: ['statorheight'], mountPatternMm: ['mountpattern', 'mounting', 'mountinghole', 'holespacing'],
  maxThrustG: ['maxthrust', 'thrust'], maxCurrentA: ['maxcurrent', 'peakcurrent'], diameterIn: ['diameter', 'size', 'propsize', 'propin'], pitchIn: ['pitch'],
  capacityMah: ['capacity', 'mah'], cRating: ['c', 'crating', 'discharge', 'dischargerate'], currentA: ['current', 'continuouscurrent'], wheelbaseMm: ['wheelbase'],
  maxPropIn: ['maxprop', 'propsize', 'maxpropsize'], armThicknessMm: ['armthickness', 'arm'], stackMountMm: ['stackmount', 'fcmount'], motorMountMm: ['motormount'],
  cameraWidthMm: ['camerawidth', 'cameramount'], widthMm: ['width', 'size'], fovDeg: ['fov', 'fieldofview'], resolutionTvl: ['tvl', 'resolution'], powerLevelsMw: ['power', 'powerlevels', 'outputpower'],
};

/** Map a proposal's free-form spec names onto the form keys for its part type. */
export function specsToForm(category: Category, specs: Array<{ name: string; value: number | string }>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const fd of PART_FIELDS[category] ?? []) {
    const names = [norm(fd.key), norm(fd.key.replace(/(Mm|In|G|A|Mah|Mw|Deg|Tvl)$/, '')), ...(ALIASES[fd.key] ?? [])];
    const hit = specs.find((s) => names.includes(norm(s.name)) || names.includes(norm(s.name).replace(/(mm|in|g|a|mah|mw|deg)$/, '')));
    if (hit) out[fd.key] = String(hit.value);
  }
  return out;
}

/** Prefilled "new issue" link that sends a part to the shared catalog for review. */
export function shareIssueUrl(p: Part): string {
  const { owned: _o, mine: _m, ...clean } = p;
  const title = `Part for the catalog: ${p.brand} ${p.model} (${CATEGORY_LABELS[p.category] ?? p.category})`;
  const body = [
    'A part to add to the OmniQuad Hub parts catalog. Please check the numbers against the source before merging.',
    '',
    '```json',
    JSON.stringify(clean, null, 1),
    '```',
    '',
    `Source: ${p.source}`,
  ].join('\n');
  const q = new URLSearchParams({ title, body, labels: 'part-submission' });
  return `https://github.com/${CATALOG_REPO}/issues/new?${q.toString()}`;
}
