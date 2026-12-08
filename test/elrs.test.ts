import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { bindingUid, checkFirmwareUpload, compareVersions, firmwareTarget, md5, parseDevice, safeElrsHost, sameUid } from '../src/core/elrs';

const hex = (b: Uint8Array) => Buffer.from(b).toString('hex');

describe('ExpressLRS helpers', () => {
  it('md5 matches Node for many lengths', () => {
    for (const n of [0, 1, 55, 56, 63, 64, 65, 200]) {
      const d = new Uint8Array(n).map((_, i) => (i * 37) & 255);
      expect(hex(md5(d))).toBe(createHash('md5').update(d).digest('hex'));
    }
  });
  it('binding phrase UID is the ExpressLRS hash', () => {
    expect(bindingUid('test')).toEqual([79, 4, 253, 130, 33, 85]);
    expect(bindingUid('my secret phrase')).toEqual([38, 78, 91, 116, 245, 234]);
    expect(bindingUid('1,2,3')).toEqual([0, 0, 0, 1, 2, 3]);
    expect(sameUid(bindingUid('test'), [79, 4, 253, 130, 33, 85])).toBe(true);
  });
  it('reads the device info', () => {
    const d = parseDevice({ target: 'Unified_ESP8285_2400_RX', version: '3.5.3', 'module-type': 'RX', reg_domain: 'ISM2G4', product_name: 'HappyModel EP1 2400 RX' }, { uid: [1, 2, 3, 4, 5, 6], 'wifi-on-interval': 60 });
    expect(d).toMatchObject({ target: 'Unified_ESP8285_2400_RX', moduleType: 'RX', uid: [1, 2, 3, 4, 5, 6], wifiOnInterval: 60 });
  });
  it('compares versions', () => {
    expect(compareVersions('3.5.3', '3.6.0')).toBe(-1);
    expect(compareVersions('v3.6.0', '3.6.0')).toBe(0);
    expect(compareVersions('4.0.0-RC1', '3.6.0')).toBe(1);
  });
  it('finds the target inside firmware and checks uploads', () => {
    const bin = new Uint8Array(200000);
    bin.set([0xbe, 0xef, 0xca, 0xfe, ...new TextEncoder().encode('Unified_ESP8285_2400_RX'), 0], 5000);
    const t = firmwareTarget(bin);
    expect(t).toBe('Unified_ESP8285_2400_RX');
    const dev = parseDevice({ target: 'Unified_ESP8285_2400_RX', version: '3.5.3', 'module-type': 'RX' });
    expect(checkFirmwareUpload({ name: 'firmware.bin.gz', gz: true, target: t, size: bin.length }, dev).ok).toBe(true);
    expect(checkFirmwareUpload({ name: 'firmware.bin', gz: false, target: t, size: bin.length }, dev).problems.join()).toMatch(/bin\.gz/);
    expect(checkFirmwareUpload({ name: 'x.bin.gz', gz: true, target: 'Unified_ESP32_2400_RX', size: bin.length }, dev).ok).toBe(false);
    expect(firmwareTarget(new Uint8Array(1000))).toBeUndefined();
  });
  it('only allows local hosts', () => {
    expect(safeElrsHost('10.0.0.1')).toBe(true);
    expect(safeElrsHost('192.168.1.40')).toBe(true);
    expect(safeElrsHost('elrs_rx.local')).toBe(true);
    expect(safeElrsHost('elrs-rx.local')).toBe(true);
    expect(safeElrsHost('example.com')).toBe(false);
    expect(safeElrsHost('8.8.8.8')).toBe(false);
  });
});
