import { describe, expect, it } from 'vitest';
import { buildRequest, defaultOptionChoices, normalizeOptions, parseHex, parseVersionOptions, safeFirmwareUrl, usableReleases } from '../src/core/firmware';
import { DfuDevice, DfuFlasher, REQ, STATE, chipInfo, pagesToErase, parseDescriptor } from '../src/core/dfu';

function hexLine(type: number, addr: number, data: number[]): string {
  const b = [data.length, (addr >> 8) & 0xff, addr & 0xff, type, ...data];
  const sum = (0x100 - (b.reduce((a, x) => a + x, 0) & 0xff)) & 0xff;
  return ':' + [...b, sum].map((x) => x.toString(16).padStart(2, '0').toUpperCase()).join('');
}
function makeHex(base: number, data: number[]): string {
  const lines = [hexLine(4, 0, [(base >>> 24) & 0xff, (base >>> 16) & 0xff])];
  for (let i = 0; i < data.length; i += 16) lines.push(hexLine(0, (base & 0xffff) + i, data.slice(i, i + 16)));
  lines.push(hexLine(1, 0, []));
  return lines.join('\n') + '\n';
}

const F405 = ['@Internal Flash  /0x08000000/04*016Kg,01*064Kg,07*128Kg', '@Option Bytes  /0x1FFFC000/01*016 e', '@OTP Memory /0x1FFF7800/01*512 e,01*016 e', '@Device Feature/0xFFFF0000/01*004 e'];

/** A pretend STM32 in DFU mode: flash memory, the DfuSe commands and the state machine. */
class FakeDfu implements DfuDevice {
  mem = new Map<number, number>();
  state: number = STATE.dfuIDLE;
  addr = 0;
  erased: number[] = [];
  protectedChip = false;
  corruptAt?: number;
  left = false;
  pageOf(a: number) {
    const m = parseDescriptor(F405[0])!;
    for (const s of m.sectors) for (let j = 0; j < s.numPages; j++) { const st = s.startAddress + j * s.pageSize; if (a >= st && a < st + s.pageSize) return [st, s.pageSize]; }
    return undefined;
  }
  async altNames() { return F405; }
  async transferSize() { return 2048; }
  async controlOut(req: number, value: number, data = new Uint8Array(0)) {
    if (req === REQ.CLRSTATUS || req === REQ.ABORT) { this.state = STATE.dfuIDLE; return; }
    if (req !== REQ.DNLOAD) return;
    if (value === 0) {
      if (data.length === 0) { this.left = true; this.state = STATE.dfuMANIFEST; return; }
      const a = data[1] | (data[2] << 8) | (data[3] << 16) | (data[4] << 24);
      if (data[0] === 0x21) { this.addr = a >>> 0; }
      if (data[0] === 0x41) { const p = this.pageOf(a >>> 0)!; this.erased.push(p[0]); for (let k = 0; k < p[1]; k++) this.mem.delete(p[0] + k); }
      this.state = STATE.dfuDNBUSY;
      return;
    }
    const at = this.addr + (value - 2) * 2048;
    data.forEach((b, k) => this.mem.set(at + k, at + k === this.corruptAt ? b ^ 1 : b));
    this.state = STATE.dfuDNBUSY;
  }
  async controlIn(req: number, value: number, length: number) {
    if (req === REQ.GETSTATUS) {
      const st = this.state;
      if (st === STATE.dfuDNBUSY) this.state = STATE.dfuDNLOAD_IDLE;
      return Uint8Array.from([0, 1, 0, 0, st, 0]);
    }
    if (req === REQ.UPLOAD) {
      if (this.protectedChip && this.addr === 0x1fffc000) { this.state = STATE.dfuERROR; return new Uint8Array(0); }
      this.state = STATE.dfuUPLOAD_IDLE;
      const at = this.addr + (value - 2) * 2048;
      return Uint8Array.from({ length }, (_, k) => this.mem.get(at + k) ?? 0xff);
    }
    return new Uint8Array(0);
  }
}

const noSleep = async () => undefined;

describe('firmware files', () => {
  it('parses Intel HEX and rejects bad checksums', () => {
    const data = Array.from({ length: 40 }, (_, i) => i);
    const h = parseHex(makeHex(0x08000000, data))!;
    expect(h.bytesTotal).toBe(40);
    expect(h.blocks).toHaveLength(1);
    expect(h.blocks[0].address).toBe(0x08000000);
    expect(Array.from(h.blocks[0].data)).toEqual(data);
    const bad = makeHex(0x08000000, data).replace(/..\n:/, '00\n:');
    expect(parseHex(bad)).toBeUndefined();
    expect(parseHex(':00000001FF\n')).toBeUndefined(); // no data
  });

  it('keeps 4.5 stable releases only and builds requests', () => {
    const r = usableReleases([{ release: '4.5.1', type: 'Stable' }, { release: '2025.12.1', type: 'Stable' }, { release: '4.5.5', type: 'Stable' }, { release: '4.5.6', type: 'Unstable' }]);
    expect(r.map((x) => x.release)).toEqual(['4.5.5', '4.5.1']);
    expect(buildRequest({ target: 'SPEEDYBEEF405V4', release: '4.5.5', cloudBuild: true }, ['SERIALRX_CRSF'])).toEqual({ target: 'SPEEDYBEEF405V4', release: '4.5.5', options: ['CLOUD_BUILD', 'SERIALRX_CRSF'] });
    expect(buildRequest({ target: 'X', release: '4.5.5', cloudBuild: false }, ['A']).options).toEqual(['CORE_BUILD']);
    expect(safeFirmwareUrl('/api/builds/abc/hex')).toBe('https://build.betaflight.com/api/builds/abc/hex');
    expect(safeFirmwareUrl('https://evil.example/x')).toBeUndefined();
    expect(safeFirmwareUrl('/api/builds/../../x')).toBeUndefined();
  });

  it('picks starting build options', () => {
    const g = { radioProtocols: [{ name: 'CRSF', value: 'SERIALRX_CRSF' }, { name: 'SBUS', value: 'SERIALRX_SBUS' }], osdProtocols: [{ name: 'HD', value: 'OSD_HD' }, { name: 'SD', value: 'OSD_SD' }], motorProtocols: [{ name: 'DSHOT', value: 'DSHOT' }] };
    expect(defaultOptionChoices({ ...g, telemetryProtocols: [{ name: 'CRSF', value: 'TELEMETRY_CRSF' }] }, undefined)).toEqual(['SERIALRX_CRSF', 'OSD_SD', 'DSHOT']);
    const n = normalizeOptions({ generalOptions: [{ name: 'a', value: 'USE_OSD_SD', group: 'OSD', groupedName: 'Analog' }, { name: 'LED', value: 'USE_LED_STRIP' }] });
    expect(n.osdProtocols).toEqual([{ name: 'Analog', value: 'USE_OSD_SD', group: 'OSD', groupedName: 'Analog' }]);
    expect(n.generalOptions!.map((o) => o.value)).toEqual(['USE_LED_STRIP']);
    expect(defaultOptionChoices(g, ['SERIALRX_SBUS', 'OSD_HD'])).toEqual(['SERIALRX_SBUS', 'OSD_HD']);
    expect(parseVersionOptions('# Betaflight / STM32F405\n# options: CLOUD_BUILD SERIALRX_CRSF OSD_SD')).toEqual(['CLOUD_BUILD', 'SERIALRX_CRSF', 'OSD_SD']);
    expect(parseVersionOptions('# Betaflight / STM32F405')).toBeUndefined();
  });
});

describe('DFU flashing', () => {
  it('reads the F405 layout', () => {
    const info = chipInfo(F405);
    expect(info.internal_flash.totalSize).toBe(1024 * 1024);
    expect(info.internal_flash.sectors.map((s) => s.pageSize)).toEqual([16384, 65536, 131072]);
    expect(info.option_bytes.totalSize).toBe(16);
  });

  it('erases only touched pages, writes, verifies and restarts', async () => {
    const data = Array.from({ length: 20000 }, (_, i) => (i * 7) & 0xff);
    const hex = parseHex(makeHex(0x08000000, data))!;
    expect(pagesToErase(chipInfo(F405).internal_flash, hex, false)).toEqual([0x08000000, 0x08004000]);
    const dev = new FakeDfu();
    const steps: string[] = [];
    const r = await new DfuFlasher(dev, { sleep: noSleep, onProgress: (p) => steps.push(p.stage) }).flash(hex);
    expect(r).toEqual({ bytes: 20000, pages: 2 });
    expect(dev.erased).toEqual([0x08000000, 0x08004000]);
    expect(dev.mem.get(0x08000000 + 19999)).toBe((19999 * 7) & 0xff);
    expect(dev.left).toBe(true);
    expect(steps).toContain('verifying');
    expect(steps.at(-1)).toBe('done');
  });

  it('stops if the read-back differs', async () => {
    const hex = parseHex(makeHex(0x08000000, Array.from({ length: 5000 }, () => 0x55)))!;
    const dev = new FakeDfu();
    dev.corruptAt = 0x08000000 + 4000;
    await expect(new DfuFlasher(dev, { sleep: noSleep }).flash(hex)).rejects.toThrow(/Check failed at 0x8000fa0/);
    expect(dev.left).toBe(false);
  });

  it('never erases a read-protected chip', async () => {
    const hex = parseHex(makeHex(0x08000000, [1, 2, 3]))!;
    const dev = new FakeDfu();
    dev.protectedChip = true;
    await expect(new DfuFlasher(dev, { sleep: noSleep }).flash(hex)).rejects.toThrow(/read-protected/);
    expect(dev.erased).toEqual([]);
  });

  it('refuses firmware that does not fit the chip', async () => {
    const hex = parseHex(makeHex(0x09000000, [1, 2, 3]))!;
    await expect(new DfuFlasher(new FakeDfu(), { sleep: noSleep }).flash(hex)).rejects.toThrow(/outside this chip/);
  });
});
