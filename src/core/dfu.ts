/**
 * STM32 USB DFU (DfuSe) flashing, ported from Betaflight Configurator's webusbdfu.js (GPL-3)
 * and rewritten with async/await. The USB access is behind DfuDevice so it can be tested.
 * Differences from Configurator, on purpose:
 *  - never runs the "unprotect" (mass erase of a read-protected chip): it stops and explains instead;
 *  - only flashes internal flash (F4/F7 class boards, like Kyle's F405).
 */
import type { ParsedHex } from './firmware';

export const DFU_VID = 0x0483;
export const DFU_PID = 0xdf11;

export const REQ = { DETACH: 0, DNLOAD: 1, UPLOAD: 2, GETSTATUS: 3, CLRSTATUS: 4, GETSTATE: 5, ABORT: 6 } as const;
export const STATE = { appIDLE: 0, appDETACH: 1, dfuIDLE: 2, dfuDNLOAD_SYNC: 3, dfuDNBUSY: 4, dfuDNLOAD_IDLE: 5, dfuMANIFEST_SYNC: 6, dfuMANIFEST: 7, dfuMANIFEST_WAIT_RESET: 8, dfuUPLOAD_IDLE: 9, dfuERROR: 10 } as const;

/** Class requests to interface 0 of a device in DFU mode. */
export interface DfuDevice {
  controlIn(request: number, value: number, length: number): Promise<Uint8Array>;
  controlOut(request: number, value: number, data?: Uint8Array): Promise<void>;
  /** Names of the alternate settings, e.g. "@Internal Flash  /0x08000000/04*016Kg,01*064Kg,07*128Kg". */
  altNames(): Promise<string[]>;
  /** wTransferSize from the DFU functional descriptor, if readable. */
  transferSize(): Promise<number | undefined>;
}

export interface Sector {
  numPages: number;
  startAddress: number;
  pageSize: number;
  totalSize: number;
}
export interface Memory {
  type: string;
  startAddress: number;
  sectors: Sector[];
  totalSize: number;
}

/** "@Internal Flash  /0x08000000/04*016Kg,01*064Kg,07*128Kg" -> memory layout. */
export function parseDescriptor(raw: string): Memory | undefined {
  const parts = raw.replace(/[^\x20-\x7E]+/g, '').split('/');
  if (parts.length > 3) parts.length = 3;
  if (parts.length < 3 || !parts[0].startsWith('@')) return undefined;
  const type = parts[0].trim().replace('@', '');
  const startAddress = parseInt(parts[1], 16);
  if (!Number.isFinite(startAddress)) return undefined;
  const sectors: Sector[] = [];
  let total = 0;
  for (const chunk of parts[2].split(',')) {
    const m = chunk.trim().match(/^(\d+)\*(\d+)\s*([KM ]?)([a-g])$/);
    if (!m) return undefined;
    const numPages = parseInt(m[1], 10);
    const pageSize = parseInt(m[2], 10) * (m[3] === 'K' ? 1024 : m[3] === 'M' ? 1024 * 1024 : 1);
    if (!pageSize) return undefined;
    sectors.push({ numPages, startAddress: startAddress + total, pageSize, totalSize: numPages * pageSize });
    total += numPages * pageSize;
  }
  return { type, startAddress, sectors, totalSize: total };
}

export function chipInfo(names: string[]): Record<string, Memory> {
  const out: Record<string, Memory> = {};
  for (const n of names) {
    const m = parseDescriptor(n);
    if (m) out[m.type.toLowerCase().replace(/\s+/g, '_')] = m;
  }
  return out;
}

/** True if [start, start+length) sits inside the memory's sectors. */
export function blockFits(mem: Memory, start: number, length: number): boolean {
  return start >= mem.startAddress && start + length <= mem.startAddress + mem.totalSize;
}

/** Pages to erase: only those the firmware touches (Configurator's default), or all of them. */
export function pagesToErase(mem: Memory, hex: ParsedHex, wholeChip: boolean): number[] {
  const out: number[] = [];
  for (const s of mem.sectors) {
    for (let j = 0; j < s.numPages; j++) {
      const start = s.startAddress + j * s.pageSize;
      const end = start + s.pageSize - 1;
      if (wholeChip || hex.blocks.some((b) => b.address <= end && b.address + b.bytes - 1 >= start)) out.push(start);
    }
  }
  return out;
}

export interface FlashProgress {
  stage: 'checking' | 'erasing' | 'writing' | 'verifying' | 'leaving' | 'done';
  percent: number;
  text: string;
}

export interface FlashOptions {
  /** Erase the whole chip, as Configurator's "Full chip erase" (also wipes settings). */
  wholeChip?: boolean;
  onProgress?: (p: FlashProgress) => void;
  sleep?: (ms: number) => Promise<void>;
  signal?: { aborted: boolean };
}

export class DfuError extends Error {}

const u32 = (a: number) => [a & 0xff, (a >>> 8) & 0xff, (a >>> 16) & 0xff, (a >>> 24) & 0xff];

export class DfuFlasher {
  private sleep: (ms: number) => Promise<void>;
  constructor(private dev: DfuDevice, private o: FlashOptions = {}) {
    this.sleep = o.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  private progress(stage: FlashProgress['stage'], percent: number, text: string) {
    this.o.onProgress?.({ stage, percent: Math.max(0, Math.min(100, percent)), text });
  }

  private check() {
    if (this.o.signal?.aborted) throw new DfuError('Stopped.');
  }

  async status(): Promise<{ status: number; poll: number; state: number }> {
    const d = await this.dev.controlIn(REQ.GETSTATUS, 0, 6);
    if (d.length < 6) throw new DfuError('The bootloader did not answer a status request.');
    return { status: d[0], poll: d[1] | (d[2] << 8) | (d[3] << 16), state: d[4] };
  }

  /** CLRSTATUS until the device is in dfuIDLE. */
  async clearStatus(): Promise<void> {
    for (let i = 0; i < 20; i++) {
      const s = await this.status();
      if (s.state === STATE.dfuIDLE) return;
      if (s.state === STATE.dfuUPLOAD_IDLE || s.state === STATE.dfuDNLOAD_IDLE) await this.dev.controlOut(REQ.ABORT, 0);
      else await this.dev.controlOut(REQ.CLRSTATUS, 0);
      await this.sleep(Math.min(s.poll, 2000));
    }
    throw new DfuError("The bootloader wouldn't go back to idle.");
  }

  /** Send a DfuSe command (0x21 set address, 0x41 erase page) and wait for it to finish. */
  private async command(bytes: number[], what: string): Promise<{ status: number; state: number }> {
    await this.dev.controlOut(REQ.DNLOAD, 0, Uint8Array.from(bytes));
    let s = await this.status();
    if (s.state !== STATE.dfuDNBUSY) throw new DfuError(`${what} was not accepted (state ${s.state}).`);
    for (let i = 0; i < 50; i++) {
      await this.sleep(s.poll);
      s = await this.status();
      if (s.state !== STATE.dfuDNBUSY) break;
    }
    return s;
  }

  async loadAddress(address: number): Promise<void> {
    const s = await this.command([0x21, ...u32(address)], `Setting address 0x${address.toString(16)}`);
    if (s.state !== STATE.dfuDNLOAD_IDLE) throw new DfuError(`Setting address 0x${address.toString(16)} failed (state ${s.state}).`);
  }

  async flash(hex: ParsedHex): Promise<{ bytes: number; pages: number }> {
    this.progress('checking', 0, 'Reading the chip layout');
    const info = chipInfo(await this.dev.altNames());
    const mem = info.internal_flash;
    if (!mem) throw new DfuError("This bootloader doesn't show an internal flash. Only F4/F7-type boards are supported here.");
    if (hex.bytesTotal > mem.totalSize) throw new DfuError(`The firmware (${hex.bytesTotal} bytes) is bigger than the chip (${mem.totalSize} bytes). Wrong board?`);
    for (const b of hex.blocks) if (!blockFits(mem, b.address, b.bytes)) throw new DfuError(`The firmware writes to 0x${b.address.toString(16)}, outside this chip's flash. Wrong board?`);
    const size = Math.max(64, Math.min((await this.dev.transferSize()) ?? 2048, 4096));
    await this.clearStatus();

    // Read protection check (Configurator would mass-erase here; we stop instead).
    const ob = info.option_bytes;
    if (ob) {
      let readable = false;
      try {
        await this.loadAddress(ob.startAddress);
        await this.clearStatus();
        const data = await this.dev.controlIn(REQ.UPLOAD, 2, ob.totalSize);
        const s = await this.status();
        readable = s.state === STATE.dfuUPLOAD_IDLE && data.length === ob.totalSize;
      } catch {
        readable = false;
      }
      await this.clearStatus().catch(() => undefined);
      if (!readable) throw new DfuError('The chip is read-protected. Nothing was erased or written. Use Betaflight Configurator to unprotect it, then flash here.');
    }

    // Erase
    const pages = pagesToErase(mem, hex, !!this.o.wholeChip);
    if (!pages.length) throw new DfuError('Nothing to erase. The file looks empty.');
    for (let i = 0; i < pages.length; i++) {
      this.check();
      this.progress('erasing', (i / pages.length) * 100, `Erasing ${i + 1} of ${pages.length}`);
      const s = await this.command([0x41, ...u32(pages[i])], `Erasing 0x${pages[i].toString(16)}`);
      if (s.state !== STATE.dfuDNLOAD_IDLE) {
        await this.clearStatus();
        if ((await this.status()).state !== STATE.dfuIDLE) throw new DfuError(`Erasing 0x${pages[i].toString(16)} failed.`);
      }
    }

    // Write
    let done = 0;
    for (const b of hex.blocks) {
      await this.clearStatus();
      await this.loadAddress(b.address);
      let block = 2;
      for (let off = 0; off < b.bytes; off += size) {
        this.check();
        const chunk = b.data.subarray(off, Math.min(off + size, b.bytes));
        await this.dev.controlOut(REQ.DNLOAD, block++, chunk);
        let s = await this.status();
        if (s.state !== STATE.dfuDNBUSY) throw new DfuError(`Writing at 0x${(b.address + off).toString(16)} was not accepted.`);
        await this.sleep(s.poll);
        s = await this.status();
        if (s.state !== STATE.dfuDNLOAD_IDLE) throw new DfuError(`Writing at 0x${(b.address + off).toString(16)} failed.`);
        done += chunk.length;
        this.progress('writing', (done / (hex.bytesTotal * 2)) * 100, `Writing ${Math.round(done / 1024)} of ${Math.round(hex.bytesTotal / 1024)} KB`);
      }
    }

    // Verify (read back)
    let read = 0;
    for (const b of hex.blocks) {
      await this.clearStatus();
      await this.loadAddress(b.address);
      await this.clearStatus();
      let block = 2;
      for (let off = 0; off < b.bytes; off += size) {
        this.check();
        const want = Math.min(size, b.bytes - off);
        const got = await this.dev.controlIn(REQ.UPLOAD, block++, want);
        for (let k = 0; k < want; k++) {
          if (got[k] !== b.data[off + k]) throw new DfuError(`Check failed at 0x${(b.address + off + k).toString(16)}: the chip doesn't hold what was written. Flash again before unplugging.`);
        }
        read += want;
        this.progress('verifying', 50 + (read / (hex.bytesTotal * 2)) * 100, `Checking ${Math.round(read / 1024)} of ${Math.round(hex.bytesTotal / 1024)} KB`);
      }
    }

    await this.leave(hex.blocks[0].address);
    this.progress('done', 100, 'Done. The board restarts into the new firmware.');
    return { bytes: hex.bytesTotal, pages: pages.length };
  }

  /** Jump to the application: set address, then a zero-length DNLOAD and a status read. */
  async leave(address = 0x08000000): Promise<void> {
    this.progress('leaving', 99, 'Restarting the board');
    await this.clearStatus();
    await this.loadAddress(address);
    await this.dev.controlOut(REQ.DNLOAD, 0, new Uint8Array(0));
    try {
      await this.status();
    } catch {
      // The board often drops off USB here, which is expected.
    }
  }
}
