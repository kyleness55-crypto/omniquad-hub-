/**
 * Firmware files and the Betaflight build server, ported from Betaflight Configurator
 * (GPL-3: src/js/workers/hex_parser.js, src/js/BuildApi.js, tabs/firmware_flasher.js).
 * Pure code: the main process does the fetching and the USB work.
 */

export interface HexBlock {
  address: number;
  bytes: number;
  data: Uint8Array;
}

export interface ParsedHex {
  blocks: HexBlock[];
  bytesTotal: number;
  startLinearAddress: number;
}

/** Intel HEX -> contiguous blocks. Returns undefined if any checksum fails or there's no end record. */
export function parseHex(text: string): ParsedHex | undefined {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const blocks: Array<{ address: number; data: number[] }> = [];
  let ela = 0;
  let next = -1;
  let eof = false;
  let start = 0;
  let total = 0;
  for (const line of lines) {
    if (!line.startsWith(':') || line.length < 11 || !/^:[0-9A-Fa-f]+$/.test(line)) return undefined;
    const bytes: number[] = [];
    for (let i = 1; i < line.length; i += 2) bytes.push(parseInt(line.substr(i, 2), 16));
    const count = bytes[0];
    if (bytes.length !== count + 5) return undefined;
    const sum = bytes.reduce((a, b) => a + b, 0) & 0xff;
    if (sum !== 0) return undefined;
    const addr = (bytes[1] << 8) | bytes[2];
    const type = bytes[3];
    const content = bytes.slice(4, 4 + count);
    if (type === 0x00) {
      const abs = ela + addr;
      if (abs !== next || !blocks.length) blocks.push({ address: abs, data: [] });
      blocks[blocks.length - 1].data.push(...content);
      next = abs + count;
      total += count;
    } else if (type === 0x01) {
      eof = true;
      break;
    } else if (type === 0x04) {
      ela = (((content[0] << 24) | (content[1] << 16)) >>> 0);
    } else if (type === 0x05) {
      start = ((content[0] << 24) | (content[1] << 16) | (content[2] << 8) | content[3]) >>> 0;
    } else if (type === 0x02 || type === 0x03) {
      if (content.some((b) => b !== 0)) return undefined; // segment addressing isn't used by STM32 builds
    }
  }
  if (!eof || !blocks.length) return undefined;
  return { blocks: blocks.map((b) => ({ address: b.address, bytes: b.data.length, data: Uint8Array.from(b.data) })), bytesTotal: total, startLinearAddress: start };
}

// ---- Betaflight build server (build.betaflight.com) ----

export const BUILD_API = 'https://build.betaflight.com';

export interface TargetSummary {
  target: string;
  manufacturer?: string;
  mcu?: string;
  group?: string;
}

export interface TargetRelease {
  release: string;
  label?: string;
  type?: string; // "Stable" | "ReleaseCandidate" | "Unstable"
}

export interface TargetDetail {
  target: string;
  release: string;
  releaseType?: string;
  cloudBuild?: boolean;
  file?: string;
  url?: string;
}

export interface BuildOption {
  name: string;
  value: string;
  default?: boolean;
  group?: string;
  groupedName?: string;
}

/** /api/options/<release> groups shown in the flasher. */
export interface BuildOptionGroups {
  radioProtocols?: BuildOption[];
  telemetryProtocols?: BuildOption[];
  osdProtocols?: BuildOption[];
  motorProtocols?: BuildOption[];
  generalOptions?: BuildOption[];
}

export const OPTION_GROUPS: Array<[keyof BuildOptionGroups, string, boolean]> = [
  // key, label, pick-one?
  ['radioProtocols', 'Radio protocol', true],
  ['telemetryProtocols', 'Telemetry', false],
  ['osdProtocols', 'OSD', true],
  ['motorProtocols', 'Motor protocol', true],
  ['generalOptions', 'Other options', false],
];

/** Like Configurator: OSD choices are the generalOptions in group "OSD"; the rest stay general. */
export function normalizeOptions(raw: BuildOptionGroups): BuildOptionGroups {
  const general = raw.generalOptions ?? [];
  return {
    radioProtocols: raw.radioProtocols ?? [],
    telemetryProtocols: raw.telemetryProtocols ?? [],
    motorProtocols: raw.motorProtocols ?? [],
    osdProtocols: general.filter((o) => o.group === 'OSD').map((o) => ({ ...o, name: o.groupedName ?? o.name })),
    generalOptions: general.filter((o) => !o.group),
  };
}

/** Radio protocols that already carry their own telemetry (Configurator disables the telemetry box for these). */
export const TELEMETRY_BUILT_IN = ['USE_SERIALRX_CRSF', 'USE_SERIALRX_FPORT', 'USE_SERIALRX_GHST', 'USE_SERIALRX_JETIEXBUS'];

export const ALLOWED_RELEASE = /^4\.5\.\d+$/;

/** Stable 4.5.x releases only: the app is built and tested for 4.5. */
export function usableReleases(list: TargetRelease[]): TargetRelease[] {
  return list.filter((r) => ALLOWED_RELEASE.test(r.release) && (!r.type || r.type === 'Stable')).sort((a, b) => compareVersions(b.release, a.release));
}

export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0);
  return 0;
}

/**
 * Starting choices for a cloud build: whatever the FC was built with (from `version`'s options line),
 * otherwise the most common setup: ELRS (CRSF) radio and telemetry, analog OSD, DShot.
 */
export function defaultOptionChoices(groups: BuildOptionGroups, fcOptions: string[] | undefined): string[] {
  const out: string[] = [];
  for (const [key, , one] of OPTION_GROUPS) {
    const opts = groups[key] ?? [];
    let picked = fcOptions?.length ? opts.filter((o) => fcOptions.includes(o.value)) : [];
    if (!picked.length && !fcOptions?.length) {
      const want = key === 'radioProtocols' ? /CRSF/ : key === 'telemetryProtocols' ? undefined : key === 'osdProtocols' ? /OSD_SD/ : key === 'motorProtocols' ? /DSHOT/ : undefined;
      picked = want ? opts.filter((o) => want.test(o.value)) : key === 'telemetryProtocols' ? [] : opts.filter((o) => o.default);
    }
    if (one) picked = picked.slice(0, 1);
    out.push(...picked.map((o) => o.value));
  }
  return [...new Set(out)];
}

/** Build options from `version` output, e.g. "# options: CLOUD_BUILD SERIALRX_CRSF ..." (4.4+ cloud builds). */
export function parseVersionOptions(versionText: string): string[] | undefined {
  const m = versionText.match(/^#?\s*(?:build\s+)?options?:\s*(.+)$/im);
  if (!m) return undefined;
  const list = m[1].split(/[\s,]+/).map((s) => s.trim()).filter((s) => /^[A-Z0-9_]+$/.test(s));
  return list.length ? list : undefined;
}

export interface BuildRequest {
  target: string;
  release: string;
  options: string[];
}

export function buildRequest(detail: TargetDetail, chosen: string[]): BuildRequest {
  const options = detail.cloudBuild ? ['CLOUD_BUILD', ...chosen.filter((o) => o !== 'CLOUD_BUILD' && o !== 'CORE_BUILD')] : ['CORE_BUILD'];
  return { target: detail.target, release: detail.release, options };
}

/** Only accept firmware download paths that point back at the build server. */
export function safeFirmwareUrl(path: string): string | undefined {
  if (/^\/api\/builds\/[A-Za-z0-9._/-]+$/.test(path) && !path.includes('..')) return `${BUILD_API}${path}`;
  if (/^https:\/\/build\.betaflight\.com\/api\/builds\/[A-Za-z0-9._/-]+$/.test(path) && !path.includes('..')) return path;
  return undefined;
}

export function safeTarget(t: string): boolean {
  return /^[A-Z0-9_]{3,40}$/.test(t);
}
