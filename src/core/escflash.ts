/**
 * Flashing Bluejay onto SiLabs (EFM8 BB1/BB2) ESCs over the 4-way interface, ported from
 * esc-configurator (GPL-3: src/utils/FourWay.js writeHex/flashSiLabs, src/utils/helpers/Flash.js,
 * src/utils/Hardware/Silabs.js, src/sources/Bluejay/index.js).
 * Same brick protection as esc-configurator: the settings page is first marked **FLASH*FAILED**
 * and page 1 starts with a jump to the bootloader, so an ESC whose flash is cut off still
 * starts its bootloader and can be flashed again.
 * Kyle's settings and startup song are carried over into the new firmware's settings page.
 */
import { parseHex, ParsedHex } from './firmware';
import { BLUEJAY_LAYOUT_SIZE, layoutFor } from './esc';

export interface SilabsMcu {
  name: string;
  signature: number;
  pageSize: number;
  flashSize: number;
  bootloaderAddress: number;
  eepromOffset: number;
}

/** Only the 512-byte-page EFM8 chips (BB1, BB2). BB51 is refused for now. */
export const SILABS_MCUS: Record<number, SilabsMcu> = {
  0xe8b1: { name: 'EFM8BB10x', signature: 0xe8b1, pageSize: 512, flashSize: 8192, bootloaderAddress: 0x1c00, eepromOffset: 0x1a00 },
  0xe8b2: { name: 'EFM8BB21x', signature: 0xe8b2, pageSize: 512, flashSize: 8192, bootloaderAddress: 0x1c00, eepromOffset: 0x1a00 },
};

/** The ESC's bootloader, through the FC's 4-way passthrough. */
export interface EscBus {
  erasePage(page: number): Promise<void>;
  write(address: number, data: Uint8Array): Promise<void>;
  read(address: number, length: number): Promise<Uint8Array>;
}

const LAYOUT_OFF = 0x40;
const MCU_OFF = 0x50;
const NAME_OFF = 0x60;

function ascii(b: Uint8Array, off: number, len = 16): string {
  return Array.from(b.slice(off, off + len))
    .map((c) => (c >= 0x20 && c < 0x7f ? String.fromCharCode(c) : ''))
    .join('')
    .trim();
}

/** The flash image (0xFF where the file has nothing), like Flash.fillImage. */
export function fillImage(hex: ParsedHex, size: number, offset = 0): Uint8Array | undefined {
  const img = new Uint8Array(size).fill(0xff);
  for (const b of hex.blocks) {
    const a = b.address - offset;
    if (a < 0 || a >= size) return undefined;
    img.set(b.data.subarray(0, Math.min(b.bytes, size - a)), a);
  }
  return img;
}

/** "J-H-70" -> "J_H_70", the name Bluejay uses in its release file names. */
export function layoutFileName(layout: string): string {
  return layout.replace(/[\s-]/g, '_').toUpperCase();
}

export const BLUEJAY_REPO = 'bird-sanctuary/bluejay';

/** esc-configurator's Bluejay URL: before 0.22 the PWM frequency is part of the build. */
export function bluejayFirmwareUrl(tag: string, layout: string, pwm?: number): string {
  if (!/^v?\d+\.\d+(\.\d+)?$/.test(tag)) throw new Error('Unknown Bluejay version.');
  const name = layoutFileName(layout);
  if (!/^[A-Z0-9_]+$/.test(name)) throw new Error('Unknown ESC layout.');
  const base = `https://github.com/${BLUEJAY_REPO}/releases/download/${tag}/`;
  return pwm ? `${base}${name}_${pwm}_${tag}.hex` : `${base}${name}_${tag}.hex`;
}

export function bluejayNeedsPwm(tag: string): boolean {
  const [maj, min] = tag.replace(/^v/, '').split('.').map(Number);
  return maj === 0 && min < 22;
}

export interface ImageCheck {
  ok: boolean;
  problems: string[];
  newName: string;
  newVersion: string;
  newRevision: number;
}

/** Same checks as esc-configurator before it writes: layout and MCU in the file must match the ESC. */
export function checkImage(current: Uint8Array, image: Uint8Array, mcu: SilabsMcu): ImageCheck {
  const eeprom = image.subarray(mcu.eepromOffset, mcu.eepromOffset + BLUEJAY_LAYOUT_SIZE);
  const problems: string[] = [];
  const layoutNow = ascii(current, LAYOUT_OFF);
  const layoutNew = ascii(eeprom, LAYOUT_OFF);
  const mcuNow = ascii(current, MCU_OFF);
  const mcuNew = ascii(eeprom, MCU_OFF);
  const name = ascii(eeprom, NAME_OFF);
  if (!layoutNew) problems.push("The file has no ESC layout in it, so it isn't a BLHeli_S/Bluejay file for these ESCs.");
  else if (layoutNow !== layoutNew) problems.push(`The file is for layout ${layoutNew.replace(/#/g, '')}, but this ESC is ${layoutNow.replace(/#/g, '') || 'unknown'}.`);
  if (mcuNow !== mcuNew) problems.push(`The file is for chip ${mcuNew.replace(/#/g, '') || 'unknown'}, but this ESC is ${mcuNow.replace(/#/g, '') || 'unknown'}.`);
  if (!/^Bluejay/i.test(name)) problems.push(`The file calls itself "${name || 'nothing'}", not Bluejay. The app only flashes Bluejay.`);
  return { ok: problems.length === 0, problems, newName: name, newVersion: `${eeprom[0]}.${eeprom[1]}`, newRevision: eeprom[2] };
}

/**
 * New settings block: the new firmware's block with Kyle's old values carried over.
 * Same layout revision: every setting byte and the startup song come across unchanged.
 * Different revision: settings that exist in both with a valid value come across, plus the song.
 * Firmware version, revision, layout, MCU and name always come from the new firmware.
 */
export function carryOverSettings(oldBlock: Uint8Array, newBlock: Uint8Array): { block: Uint8Array; carried: string[]; reset: string[] } {
  const out = Uint8Array.from(newBlock);
  const carried: string[] = [];
  const reset: string[] = [];
  const oldRev = oldBlock[2];
  const newRev = newBlock[2];
  const oldLay = layoutFor(oldRev);
  const newLay = layoutFor(newRev);
  if (oldRev === newRev && newLay) {
    for (let i = 0; i < BLUEJAY_LAYOUT_SIZE; i++) {
      if (i <= 2 || (i >= LAYOUT_OFF && i < NAME_OFF + 16)) continue;
      out[i] = oldBlock[i];
    }
    carried.push(...newLay.fields.map((f) => f.name), 'startup song');
    return { block: out, carried, reset };
  }
  if (oldLay && newLay) {
    for (const f of newLay.fields) {
      const o = oldLay.fields.find((x) => x.name === f.name && x.type === f.type);
      const v = o ? oldBlock[o.offset] : undefined;
      const valid =
        v !== undefined &&
        (f.type === 'bool' ? v <= 1 : f.type === 'enum' ? !!f.options?.some((x) => x.value === v) : (() => {
          const shown = f.factor ? v * f.factor + (f.offsetDisplay ?? 0) : v;
          return shown >= (f.min ?? 0) && shown <= (f.max ?? 255);
        })());
      if (valid) {
        out[f.offset] = v!;
        carried.push(f.name);
      } else reset.push(f.name);
    }
  } else {
    // Unknown layouts: only what is the same on every Bluejay/BLHeli_S (esc-configurator's safe list).
    for (const [name, off] of [['MOTOR_DIRECTION', 0x0b], ['BEEP_STRENGTH', 0x1b], ['BEACON_STRENGTH', 0x1c]] as const) {
      out[off] = oldBlock[off];
      carried.push(name);
    }
  }
  if (newBlock.length >= 0xf0 && oldBlock.length >= 0xf0) {
    out.set(oldBlock.subarray(0x70, Math.min(0xf2, oldBlock.length, newBlock.length)), 0x70);
    carried.push('startup song');
  }
  return { block: out, carried, reset };
}

export interface EscFlashProgress {
  percent: number;
  text: string;
}

async function verify(bus: EscBus, address: number, want: Uint8Array, what: string) {
  for (let off = 0; off < want.length; off += 0x80) {
    const n = Math.min(0x80, want.length - off);
    let ok = false;
    for (let tries = 0; tries < 10 && !ok; tries++) {
      const got = await bus.read(address + off, n);
      ok = got.length === n && got.every((b, i) => b === want[off + i]);
    }
    if (!ok) throw new Error(`${what}: read-back didn't match at 0x${(address + off).toString(16)}.`);
  }
}

async function writeRange(bus: EscBus, image: Uint8Array, from: number, to: number) {
  for (let a = from; a < to; a += 0x100) await bus.write(a, image.subarray(a, Math.min(a + 0x100, to)));
}

/**
 * esc-configurator's flashSiLabs for 512-byte pages, with the settings page written last
 * (already holding Kyle's carried-over settings).
 */
export async function flashSilabs(bus: EscBus, mcu: SilabsMcu, image: Uint8Array, settingsBlock: Uint8Array, current: Uint8Array, onProgress?: (p: EscFlashProgress) => void): Promise<void> {
  if (mcu.pageSize !== 512) throw new Error('Only 512-byte-page EFM8 ESCs are supported.');
  const ps = mcu.pageSize;
  const eePage = mcu.eepromOffset / ps; // 0x0D
  const say = (percent: number, text: string) => onProgress?.({ percent, text });

  // 1. Settings page: erase and write the old settings with **FLASH*FAILED** as the name.
  say(2, 'Marking the ESC as being flashed');
  await bus.erasePage(eePage);
  const guard = Uint8Array.from(current.subarray(0, BLUEJAY_LAYOUT_SIZE));
  guard.set(Array.from('**FLASH*FAILED**', (c) => c.charCodeAt(0)), NAME_OFF);
  await bus.write(mcu.eepromOffset, guard);
  await verify(bus, mcu.eepromOffset, guard, 'Safety marker');

  // 2. Brick protection: page 1 starts with LJMP bootloader, then page 0 is erased.
  say(5, 'Writing the bootloader jump (brick protection)');
  await bus.erasePage(1);
  const ljmp = Uint8Array.from([0x02, (mcu.bootloaderAddress >> 8) & 0xff, mcu.bootloaderAddress & 0xff]);
  await bus.write(ps, ljmp);
  await verify(bus, ps, ljmp, 'Bootloader jump');
  await bus.erasePage(0);
  await verify(bus, 0, new Uint8Array(ps).fill(0xff), 'Erasing page 0');

  // 3. Pages 2 .. settings page: erase, write, verify.
  const total = eePage;
  for (let p = 2; p < eePage; p++) await bus.erasePage(p);
  for (let p = 2; p < eePage; p++) {
    say(10 + ((p - 2) / total) * 70, `Writing page ${p - 1} of ${total + 1}`);
    await writeRange(bus, image, p * ps, (p + 1) * ps);
  }
  await verify(bus, 2 * ps, image.subarray(2 * ps, eePage * ps), 'Firmware');

  // 4. Pages 0 and 1 (replacing the jump).
  say(85, 'Writing the start of the firmware');
  await bus.erasePage(0);
  await bus.erasePage(1);
  await writeRange(bus, image, 0, 2 * ps);
  await verify(bus, 0, image.subarray(0, 2 * ps), 'Firmware start');

  // 5. Settings page from the new firmware, with Kyle's settings carried over.
  say(95, 'Putting your settings and song back');
  const page = Uint8Array.from(image.subarray(mcu.eepromOffset, mcu.eepromOffset + ps));
  page.set(settingsBlock.subarray(0, BLUEJAY_LAYOUT_SIZE), 0);
  await bus.erasePage(eePage);
  for (let a = 0; a < ps; a += 0x100) await bus.write(mcu.eepromOffset + a, page.subarray(a, a + 0x100));
  await verify(bus, mcu.eepromOffset, page, 'Settings');
  say(100, 'Done');
}

export function parseEscHex(text: string): ParsedHex | undefined {
  return parseHex(text);
}
