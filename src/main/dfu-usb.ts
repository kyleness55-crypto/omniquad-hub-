/**
 * The STM32 bootloader (DFU) over USB, through node-usb's WebUSB API (same calls as
 * Configurator's WebUSB DFU). On Windows the bootloader needs the WinUSB driver
 * (ImpulseRC Driver Fixer or Zadig), exactly as Betaflight Configurator does.
 */
import { DFU_PID, DFU_VID, DfuDevice } from '../core/dfu';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyDev = any;

async function webusb(): Promise<AnyDev> {
  const { WebUSB } = await import('usb');
  return new WebUSB({ allowAllDevices: true });
}

export async function findDfu(): Promise<AnyDev | undefined> {
  const devices: AnyDev[] = await (await webusb()).getDevices();
  return devices.find((d) => d.vendorId === DFU_VID && d.productId === DFU_PID);
}

/** Open the bootloader and wrap it as a DfuDevice. Call close() when done. */
export async function openDfu(dev: AnyDev): Promise<DfuDevice & { close(): Promise<void>; name: string }> {
  try {
    await dev.open();
  } catch (e) {
    throw new Error(
      `Found the board in bootloader mode but couldn't open it (${(e as Error).message}). On Windows this usually means the WinUSB driver isn't installed for "STM32 BOOTLOADER". Run ImpulseRC Driver Fixer (or Zadig), then try again.`,
    );
  }
  if (dev.configuration === null) await dev.selectConfiguration(1);
  await dev.claimInterface(0);
  const setup = (request: number, value: number) => ({ requestType: 'class', recipient: 'interface', request, value, index: 0 });
  return {
    name: dev.productName ?? 'STM32 BOOTLOADER',
    async controlIn(request, value, length) {
      const r = await dev.controlTransferIn(setup(request, value), length);
      if (r.status !== 'ok' || !r.data) throw new Error(`USB read failed (${r.status})`);
      return new Uint8Array(r.data.buffer, r.data.byteOffset, r.data.byteLength).slice();
    },
    async controlOut(request, value, data) {
      const buf = data ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) : new ArrayBuffer(0);
      const r = await dev.controlTransferOut(setup(request, value), buf);
      if (r.status !== 'ok') throw new Error(`USB write failed (${r.status})`);
    },
    async altNames() {
      const iface = dev.configuration?.interfaces?.[0];
      return (iface?.alternates ?? []).map((a: AnyDev) => String(a.interfaceName ?? '')).filter(Boolean);
    },
    async transferSize() {
      try {
        const r = await dev.controlTransferIn({ requestType: 'standard', recipient: 'interface', request: 6, value: 0x2100, index: 0 }, 255);
        if (r.status !== 'ok' || !r.data || r.data.byteLength < 7) return undefined;
        const b = new Uint8Array(r.data.buffer, r.data.byteOffset, r.data.byteLength);
        return b[5] | (b[6] << 8);
      } catch {
        return undefined;
      }
    },
    async close() {
      await dev.releaseInterface(0).catch(() => undefined);
      await dev.close().catch(() => undefined);
    },
  };
}
