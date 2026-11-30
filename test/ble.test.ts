import { describe, it, expect } from 'vitest';
import { BleBridge, chunkBytes, looksLikeFcBle, BLE_DEVICES } from '../src/core/ble';
import { CliSession } from '../src/core/cli';

describe('Bluetooth bridge', () => {
  it('splits writes into 20-byte packets and passes data back', async () => {
    const sent: number[][] = [];
    let closed = false;
    const b = new BleBridge(async (x) => { sent.push(Array.from(x)); }, async () => { closed = true; });
    await b.write('x'.repeat(45));
    expect(sent.map((x) => x.length)).toEqual([20, 20, 5]);
    const got: number[] = [];
    b.onData((c) => got.push(...c));
    b.push(Uint8Array.from([1, 2]));
    expect(got).toEqual([1, 2]);
    await b.close();
    expect(closed).toBe(true);
    await expect(b.write('a')).rejects.toThrow(/closed/);
  });
  it('knows SpeedyBee and common modules', () => {
    expect(looksLikeFcBle('SpeedyBee F405 V4')).toBe(true);
    expect(looksLikeFcBle('Kyle phone')).toBe(false);
    expect(BLE_DEVICES.some((d) => d.service.startsWith('0000abf0'))).toBe(true);
    expect(chunkBytes(new Uint8Array(0))).toEqual([]);
  });
  it('runs the CLI over the bridge (fake FC answering)', async () => {
    let b: BleBridge;
    b = new BleBridge(async (x) => {
      const t = Buffer.from(x).toString('latin1');
      if (t.includes('#')) setTimeout(() => b.push(Uint8Array.from(Buffer.from('\r\nEntering CLI Mode\r\n# ', 'latin1'))), 5);
      else if (t.includes('version')) setTimeout(() => b.push(Uint8Array.from(Buffer.from('version\r\n# Betaflight / STM32F405 4.5.5\r\n\r\n# ', 'latin1'))), 5);
    }, async () => undefined);
    const cli = new CliSession(b);
    await cli.enter();
    expect(await cli.run('version')).toMatch(/4\.5\.5/);
  });
});
