import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { ElrsWifi } from '../src/main/elrs-wifi';

function firmware(target: string): Buffer {
  const b = Buffer.alloc(300000);
  Buffer.from([0xbe, 0xef, 0xca, 0xfe, ...Buffer.from(target), 0]).copy(b, 1234);
  return b;
}
const dir = mkdtempSync(path.join(tmpdir(), 'elrs-'));

describe('ExpressLRS over WiFi', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('probes, checks the file and uploads like the web page', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      if (url.endsWith('/target')) return new Response(JSON.stringify({ target: 'Unified_ESP8285_2400_RX', version: '3.5.3', 'module-type': 'RX', product_name: 'HappyModel EP1 2400 RX', reg_domain: 'ISM2G4' }));
      if (url.endsWith('/options.json')) return new Response(JSON.stringify({ uid: [1, 2, 3, 4, 5, 6] }));
      if (url.endsWith('/update')) return new Response(JSON.stringify({ status: 'ok', msg: 'Update complete. Please wait.' }));
      return new Response('nope', { status: 404 });
    });
    const e = new ElrsWifi('test');
    const dev = await e.probe('10.0.0.1');
    expect(dev.uid).toEqual([1, 2, 3, 4, 5, 6]);
    const p = path.join(dir, 'firmware.bin.gz');
    writeFileSync(p, gzipSync(firmware('Unified_ESP8285_2400_RX')));
    const info = await e.loadFile(p);
    expect(info).toMatchObject({ gz: true, target: 'Unified_ESP8285_2400_RX' });
    const r = await e.flash('10.0.0.1');
    expect(r.status).toBe('ok');
    const up = calls.find((c) => c.url.endsWith('/update'))!;
    expect((up.init!.headers as Record<string, string>)['X-FileSize']).toBe(String(info.size));
    expect((up.init!.body as FormData).get('upload')).toBeTruthy();
  });
  it('refuses a file for other hardware without sending it', async () => {
    const calls: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      calls.push(url);
      return new Response(JSON.stringify({ target: 'Unified_ESP8285_2400_RX', version: '3.5.3', 'module-type': 'RX' }));
    });
    const e = new ElrsWifi('test');
    const p = path.join(dir, 'other.bin.gz');
    writeFileSync(p, gzipSync(firmware('Unified_ESP32_2400_RX')));
    await e.loadFile(p);
    await expect(e.flash('10.0.0.1')).rejects.toThrow(/Unified_ESP32_2400_RX/);
    expect(calls.some((u) => u.endsWith('/update'))).toBe(false);
  });
  it('will not talk to internet hosts', async () => {
    await expect(new ElrsWifi('t').probe('example.com')).rejects.toThrow(/local network/);
  });
});
