/**
 * ESC firmware (Bluejay) for the ESC tab: release list and downloads from GitHub
 * (bird-sanctuary/bluejay, like esc-configurator), or a local .hex, then flashing one ESC at a time.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { BLUEJAY_REPO, SILABS_MCUS, bluejayFirmwareUrl, bluejayNeedsPwm, fillImage, layoutFileName, EscFlashProgress } from '../core/escflash';
import { parseHex } from '../core/firmware';

export interface BluejayRelease {
  tag: string;
  name: string;
  date: string;
  assets: string[];
}

export interface EscFirmware {
  source: 'bluejay' | 'file';
  name: string;
  image: Uint8Array;
}

export function usableBluejayReleases(raw: Array<{ tag_name?: string; name?: string; prerelease?: boolean; draft?: boolean; published_at?: string; assets?: Array<{ name?: string }> }>): BluejayRelease[] {
  return raw
    .filter((r) => !r.draft && !r.prerelease && /^v\d+\.\d+(\.\d+)?$/.test(r.tag_name ?? ''))
    .map((r) => ({ tag: r.tag_name!, name: r.name || r.tag_name!, date: (r.published_at ?? '').slice(0, 10), assets: (r.assets ?? []).map((a) => String(a.name ?? '')) }));
}

/** The release file for this ESC layout (and PWM frequency before 0.22), if the release has one. */
export function pickAsset(rel: BluejayRelease, layout: string, pwm: number): string | undefined {
  const url = bluejayFirmwareUrl(rel.tag, layout, bluejayNeedsPwm(rel.tag) ? pwm : undefined);
  const file = url.slice(url.lastIndexOf('/') + 1);
  return rel.assets.length === 0 || rel.assets.includes(file) ? url : undefined;
}

export function imageFromHex(text: string, name: string): EscFirmware & { source: 'file' } {
  const hex = parseHex(text);
  if (!hex) throw new Error("That file isn't a valid .hex (checksum failed or it's incomplete).");
  const size = SILABS_MCUS[0xe8b2].flashSize;
  const image = fillImage(hex, size);
  if (!image) throw new Error("That file writes outside an 8 KB EFM8 ESC chip, so it isn't BLHeli_S/Bluejay firmware for these ESCs.");
  return { source: 'file', name, image };
}

export class EscFirmwareService {
  firmware?: EscFirmware;
  private releasesCache?: { at: number; list: BluejayRelease[] };
  busy = false;

  constructor(private appVersion: string) {}

  private headers() {
    return { 'User-Agent': `OmniQuad-Hub/${this.appVersion}`, Accept: 'application/vnd.github+json' };
  }

  async releases(): Promise<BluejayRelease[]> {
    if (this.releasesCache && Date.now() - this.releasesCache.at < 3600_000) return this.releasesCache.list;
    const r = await fetch(`https://api.github.com/repos/${BLUEJAY_REPO}/releases?per_page=30`, { headers: this.headers() });
    if (!r.ok) throw new Error(`GitHub answered ${r.status} for the Bluejay versions. Try again in a minute, or load a .hex file.`);
    const list = usableBluejayReleases((await r.json()) as never);
    this.releasesCache = { at: Date.now(), list };
    return list;
  }

  async download(tag: string, layout: string, pwm: number): Promise<EscFirmware> {
    const rel = (await this.releases()).find((x) => x.tag === tag);
    if (!rel) throw new Error('Unknown Bluejay version.');
    const url = pickAsset(rel, layout, pwm);
    if (!url) throw new Error(`Bluejay ${tag} has no file for layout ${layoutFileName(layout)}${bluejayNeedsPwm(tag) ? ` at ${pwm} kHz` : ''}.`);
    const r = await fetch(url, { headers: { 'User-Agent': this.headers()['User-Agent'] } });
    if (!r.ok) throw new Error(`Downloading ${path.basename(url)} failed (${r.status}).`);
    const f = imageFromHex(await r.text(), path.basename(url));
    this.firmware = { ...f, source: 'bluejay' };
    return this.firmware;
  }

  async loadFile(file: string): Promise<EscFirmware> {
    if (!/\.hex$/i.test(file)) throw new Error('Pick a .hex ESC firmware file.');
    this.firmware = imageFromHex(await readFile(file, 'utf8'), path.basename(file));
    return this.firmware;
  }
}

export type { EscFlashProgress };
