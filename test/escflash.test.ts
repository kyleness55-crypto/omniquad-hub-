import { describe, expect, it } from 'vitest';
import { SILABS_MCUS, EscBus, bluejayFirmwareUrl, bluejayNeedsPwm, carryOverSettings, checkImage, fillImage, flashSilabs } from '../src/core/escflash';
import { parseHex } from '../src/core/firmware';

const MCU = SILABS_MCUS[0xe8b2];
const txt = (s: string) => Array.from(s, (c) => c.charCodeAt(0));

function block(opts: { rev?: number; main?: number; sub?: number; layout?: string; mcu?: string; name?: string; timing?: number; song?: number }) {
  const b = new Uint8Array(0xff).fill(0);
  b[0] = opts.main ?? 0; b[1] = opts.sub ?? 21; b[2] = opts.rev ?? 208;
  b[0x0b] = 1; // motor direction
  b[21] = opts.timing ?? 4;
  b.set(txt((opts.layout ?? '#J_H_70#').padEnd(16, ' ')), 0x40);
  b.set(txt((opts.mcu ?? '#BLHELI$EFM8B21#').padEnd(16, ' ')), 0x50);
  b.set(txt((opts.name ?? 'Bluejay').padEnd(16, ' ')), 0x60);
  b.fill(opts.song ?? 0, 0x70, 0xf0);
  return b;
}

/** Firmware image: code bytes everywhere below the settings page, a settings block at 0x1A00. */
function image(settings: Uint8Array) {
  const img = new Uint8Array(8192).fill(0xff);
  for (let i = 0; i < 0x1a00; i++) img[i] = (i * 13) & 0xff;
  img.set(settings, 0x1a00);
  return img;
}

class FakeEsc implements EscBus {
  flash = new Uint8Array(8192).fill(0xff);
  erases: number[] = [];
  failAfterWrites = Infinity;
  writes = 0;
  async erasePage(p: number) { this.erases.push(p); this.flash.fill(0xff, p * 512, (p + 1) * 512); }
  async write(a: number, d: Uint8Array) {
    if (++this.writes > this.failAfterWrites) throw new Error('ESC stopped answering');
    for (let i = 0; i < d.length; i++) this.flash[a + i] &= d[i];
  }
  async read(a: number, n: number) { return this.flash.slice(a, a + n); }
}

describe('ESC firmware', () => {
  it('builds Bluejay download links like esc-configurator', () => {
    expect(bluejayFirmwareUrl('v0.21.0', 'J-H-70', 24)).toBe('https://github.com/bird-sanctuary/bluejay/releases/download/v0.21.0/J_H_70_24_v0.21.0.hex');
    expect(bluejayNeedsPwm('v0.21.0')).toBe(true);
    expect(bluejayNeedsPwm('v0.22.0')).toBe(false);
    expect(() => bluejayFirmwareUrl('../x', 'J-H-70', 24)).toThrow();
  });

  it('fills an image from a hex file', () => {
    const h = parseHex(':0400000001020304F2\n:00000001FF\n')!;
    const img = fillImage(h, 16)!;
    expect(Array.from(img.slice(0, 5))).toEqual([1, 2, 3, 4, 0xff]);
    expect(fillImage(h, 2)).toBeDefined();
  });

  it('refuses files for another layout, chip or firmware', () => {
    const cur = block({});
    expect(checkImage(cur, image(block({})), MCU).ok).toBe(true);
    expect(checkImage(cur, image(block({ layout: '#A_H_70#' })), MCU).problems[0]).toMatch(/layout A_H_70/);
    expect(checkImage(cur, image(block({ mcu: '#BLHELI$EFM8B10#' })), MCU).problems[0]).toMatch(/chip/);
    expect(checkImage(cur, image(block({ name: 'BLHeli_S' })), MCU).problems[0]).toMatch(/not Bluejay/);
  });

  it('carries settings and the song over', () => {
    const old = block({ timing: 3, song: 7 });
    const fresh = block({ timing: 4, song: 0, sub: 21 });
    const r = carryOverSettings(old, fresh);
    expect(r.block[21]).toBe(3);
    expect(r.block[0x80]).toBe(7);
    expect(r.block[0x0b]).toBe(1);
    const other = carryOverSettings(block({ timing: 3, rev: 207 }), block({ timing: 4, rev: 208 }));
    expect(other.block[21]).toBe(3);
    expect(other.block[2]).toBe(208);
  });

  it('flashes with brick protection and puts the settings back', async () => {
    const esc = new FakeEsc();
    const cur = block({ timing: 3, song: 9 });
    esc.flash.set(cur, 0x1a00);
    const img = image(block({ timing: 4 }));
    const settings = carryOverSettings(cur, img.subarray(0x1a00, 0x1aff)).block;
    const steps: string[] = [];
    await flashSilabs(esc, MCU, img, settings, cur, (p) => steps.push(p.text));
    expect(Array.from(esc.flash.slice(0, 0x1a00))).toEqual(Array.from(img.slice(0, 0x1a00)));
    expect(esc.flash[0x1a00 + 21]).toBe(3);
    expect(esc.flash[0x1a00 + 0x90]).toBe(9);
    expect(esc.erases[0]).toBe(0x0d);
    expect(esc.erases.slice(1, 3)).toEqual([1, 0]);
    expect(steps.at(-1)).toBe('Done');
    expect(esc.erases).not.toContain(0x0e); // never touches the bootloader
  });

  it('leaves the bootloader jump in place if the flash is cut off', async () => {
    const esc = new FakeEsc();
    const cur = block({});
    esc.flash.set(cur, 0x1a00);
    esc.failAfterWrites = 5;
    const img = image(block({}));
    await expect(flashSilabs(esc, MCU, img, carryOverSettings(cur, img.subarray(0x1a00, 0x1aff)).block, cur)).rejects.toThrow(/stopped answering/);
    expect(Array.from(esc.flash.slice(512, 515))).toEqual([0x02, 0x1c, 0x00]);
    expect(String.fromCharCode(...esc.flash.slice(0x1a60, 0x1a70))).toBe('**FLASH*FAILED**');
  });
});
