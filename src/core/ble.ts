/**
 * Bluetooth (BLE) links to flight controllers, the same list Betaflight Configurator uses.
 * The renderer talks GATT (Web Bluetooth); bytes are passed to the main process, where the
 * connection code sees an ordinary Transport.
 */
import { Transport } from './transport';

export interface BleDevice { name: string; service: string; write: string; notify: string }

export const BLE_DEVICES: BleDevice[] = [
  { name: 'SpeedyBee (new)', service: '0000abf0-0000-1000-8000-00805f9b34fb', write: '0000abf1-0000-1000-8000-00805f9b34fb', notify: '0000abf2-0000-1000-8000-00805f9b34fb' },
  { name: 'SpeedyBee (old)', service: '00001000-0000-1000-8000-00805f9b34fb', write: '00001001-0000-1000-8000-00805f9b34fb', notify: '00001002-0000-1000-8000-00805f9b34fb' },
  { name: 'HM-10 / CC2541', service: '0000ffe0-0000-1000-8000-00805f9b34fb', write: '0000ffe1-0000-1000-8000-00805f9b34fb', notify: '0000ffe1-0000-1000-8000-00805f9b34fb' },
  { name: 'Nordic UART', service: '6e400001-b5a3-f393-e0a9-e50e24dcca9e', write: '6e400002-b5a3-f393-e0a9-e50e24dcca9e', notify: '6e400003-b5a3-f393-e0a9-e50e24dcca9e' },
];

/** The port name the app uses for "the Bluetooth link the screen opened". */
export const BLE_PATH = 'bluetooth';

/** BLE packets are small; writes are split into chunks this size. */
export const BLE_CHUNK = 20;

export function chunkBytes(data: Uint8Array, size = BLE_CHUNK): Uint8Array[] {
  const out: Uint8Array[] = [];
  for (let i = 0; i < data.length; i += size) out.push(data.subarray(i, i + size));
  return out;
}

/** Which advertised name looks like a flight controller's Bluetooth. */
export function looksLikeFcBle(name: string | undefined): boolean {
  return !!name && /speedybee|^sb[-_ ]|betaflight|^bf[-_ ]|^fc|hm-?10|nordic|flight/i.test(name);
}

/**
 * Main-process side: a Transport whose bytes travel over IPC to the screen's GATT connection.
 * `send` writes to the screen; `push` is called with bytes the screen received.
 */
export class BleBridge implements Transport {
  private listeners = new Set<(chunk: Uint8Array) => void>();
  private open = true;
  readonly slowFactor = 4;

  constructor(private send: (bytes: Uint8Array) => Promise<void>, private onClose: () => Promise<void>) {}

  push(chunk: Uint8Array) {
    if (!this.open) return;
    for (const l of this.listeners) l(chunk);
  }

  async write(data: Uint8Array | string): Promise<void> {
    if (!this.open) throw new Error('Bluetooth link is closed.');
    const bytes = typeof data === 'string' ? Uint8Array.from(Buffer.from(data, 'latin1')) : data;
    for (const c of chunkBytes(bytes)) await this.send(c);
  }

  onData(cb: (chunk: Uint8Array) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  /** The screen lost the link. */
  dropped() {
    this.open = false;
    this.listeners.clear();
  }

  async close(): Promise<void> {
    if (!this.open) return;
    this.open = false;
    this.listeners.clear();
    await this.onClose().catch(() => undefined);
  }

  isOpen(): boolean {
    return this.open;
  }
}
