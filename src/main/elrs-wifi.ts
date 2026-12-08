/**
 * Talks to an ExpressLRS receiver (or TX module) over its WiFi web page: reads what it is, and sends
 * a firmware file after the app's own checks. Never uses the receiver's "force update".
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { ElrsDevice, checkFirmwareUpload, firmwareTarget, isGzip, parseDevice, safeElrsHost } from '../core/elrs';

const LATEST_URL = 'https://api.github.com/repos/ExpressLRS/ExpressLRS/releases/latest';

async function gunzip(b: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('gzip');
  const out = new Response(new Blob([b as BlobPart]).stream().pipeThrough(ds));
  return new Uint8Array(await out.arrayBuffer());
}

export interface ElrsFile { name: string; size: number; gz: boolean; target?: string; /** unpacked size */ imageSize: number }

export class ElrsWifi {
  private file?: { info: ElrsFile; bytes: Uint8Array };
  private latest?: { at: number; version?: string; url?: string };

  constructor(private userAgent: string) {}

  private base(host: string): string {
    const h = String(host || '10.0.0.1').trim();
    if (!safeElrsHost(h)) throw new Error('Use the receiver\'s address on your local network: 10.0.0.1 (its own WiFi), elrs_rx.local, or a 192.168.x.x / 10.x.x.x address.');
    return `http://${h}`;
  }

  async probe(host: string): Promise<ElrsDevice> {
    const base = this.base(host);
    let target: Record<string, unknown>;
    try {
      const r = await fetch(`${base}/target`, { signal: AbortSignal.timeout(5000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      target = (await r.json()) as Record<string, unknown>;
    } catch (e) {
      throw new Error(`Couldn't reach an ExpressLRS device at ${base}. Check the PC is joined to the receiver's WiFi ("ExpressLRS RX", password "expresslrs") and try again. (${String((e as Error)?.message ?? e)})`);
    }
    let options: Record<string, unknown> | undefined;
    try {
      const r = await fetch(`${base}/options.json`, { signal: AbortSignal.timeout(5000) });
      if (r.ok) options = (await r.json()) as Record<string, unknown>;
    } catch {
      /* older firmware: no options.json */
    }
    const dev = parseDevice(target, options);
    if (!dev.target && !dev.version) throw new Error(`The device at ${base} answered, but not like an ExpressLRS receiver.`);
    return dev;
  }

  async latestRelease(): Promise<{ version?: string; url?: string; error?: string }> {
    if (this.latest && Date.now() - this.latest.at < 6 * 3600_000) return this.latest;
    try {
      const r = await fetch(LATEST_URL, { signal: AbortSignal.timeout(10000), headers: { 'User-Agent': this.userAgent, Accept: 'application/vnd.github+json' } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = (await r.json()) as { tag_name?: string; html_url?: string };
      this.latest = { at: Date.now(), version: j.tag_name?.replace(/^v/, ''), url: j.html_url };
      return this.latest;
    } catch (e) {
      return { error: `Couldn't check the newest ExpressLRS version (${String((e as Error)?.message ?? e)}).` };
    }
  }

  async loadFile(p: string): Promise<ElrsFile> {
    const raw = new Uint8Array(await readFile(p));
    const gz = isGzip(raw);
    let inner: Uint8Array = raw;
    if (gz) {
      try {
        inner = await gunzip(raw);
      } catch {
        throw new Error('This .gz file is damaged (it could not be unpacked to check it).');
      }
    }
    const info: ElrsFile = { name: path.basename(p), size: raw.length, gz, target: firmwareTarget(inner), imageSize: inner.length };
    this.file = { info, bytes: raw };
    return info;
  }

  fileInfo(): ElrsFile | undefined {
    return this.file?.info;
  }

  clearFile() {
    this.file = undefined;
  }

  /** Re-reads the device, checks the file is for it, then uploads like the receiver's own web page. */
  async flash(host: string, onProgress?: (text: string) => void): Promise<{ status: string; message: string; device: ElrsDevice }> {
    if (!this.file) throw new Error('Pick a firmware file first.');
    const dev = await this.probe(host);
    const chk = checkFirmwareUpload(this.file.info, dev);
    if (!chk.ok) throw new Error(chk.problems.join(' '));
    onProgress?.(`Sending ${this.file.info.name} to ${dev.productName ?? dev.target}…`);
    const form = new FormData();
    form.append('upload', new Blob([this.file.bytes as BlobPart]), this.file.info.name);
    const r = await fetch(`${this.base(host)}/update`, { method: 'POST', body: form, headers: { 'X-FileSize': String(this.file.bytes.length) }, signal: AbortSignal.timeout(180000) });
    const text = await r.text();
    let status = 'error';
    let message = text;
    try {
      const j = JSON.parse(text) as { status?: string; msg?: string };
      status = j.status ?? 'error';
      message = (j.msg ?? '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '');
    } catch {
      /* plain text answer */
    }
    if (status === 'mismatch') {
      // The receiver asks whether to flash anyway. We never force; unplugging it drops the half-done update.
      message = `The receiver says this firmware doesn't match it, so it was NOT updated. Unplug the battery, plug it back in, and get the firmware for your exact receiver. ${message}`;
    }
    return { status, message, device: dev };
  }
}
