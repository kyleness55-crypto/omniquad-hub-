/**
 * Android's WebView has no Web Bluetooth, so this gives the screens the same `navigator.bluetooth`
 * calls they use on Windows, carried out by the native Bluetooth plugin. Only the calls the app
 * makes are covered: pick a device, connect, find the serial service, write, and notifications.
 */
import { BleClient, BleService } from '@capacitor-community/bluetooth-le';

type Listener = (e: { target: unknown }) => void;

class Emitter {
  private ls = new Map<string, Set<Listener>>();
  addEventListener(t: string, cb: Listener) { if (!this.ls.has(t)) this.ls.set(t, new Set()); this.ls.get(t)!.add(cb); }
  removeEventListener(t: string, cb: Listener) { this.ls.get(t)?.delete(cb); }
  emit(t: string) { this.ls.get(t)?.forEach((cb) => { try { cb({ target: this }); } catch { /* a listener failed; keep going */ } }); }
}

const lc = (u: string) => u.toLowerCase();

class Characteristic extends Emitter {
  value?: DataView;
  constructor(private id: string, private service: string, readonly uuid: string, readonly properties: { writeWithoutResponse: boolean; write: boolean; notify: boolean }) { super(); }
  writeValueWithoutResponse(v: BufferSource) { return BleClient.writeWithoutResponse(this.id, this.service, this.uuid, toView(v)); }
  writeValueWithResponse(v: BufferSource) { return BleClient.write(this.id, this.service, this.uuid, toView(v)); }
  writeValue(v: BufferSource) { return this.properties.writeWithoutResponse ? this.writeValueWithoutResponse(v) : this.writeValueWithResponse(v); }
  async startNotifications() {
    await BleClient.startNotifications(this.id, this.service, this.uuid, (value) => { this.value = value; this.emit('characteristicvaluechanged'); });
    return this;
  }
  stopNotifications() { return BleClient.stopNotifications(this.id, this.service, this.uuid); }
}

function toView(v: BufferSource): DataView {
  if (v instanceof DataView) return v;
  if (ArrayBuffer.isView(v)) return new DataView(v.buffer, v.byteOffset, v.byteLength);
  return new DataView(v as ArrayBuffer);
}

class Device extends Emitter {
  gatt: { connected: boolean; connect: () => Promise<unknown>; disconnect: () => void };
  private services: BleService[] = [];
  constructor(readonly id: string, readonly name: string | undefined) {
    super();
    const self = this;
    this.gatt = {
      connected: false,
      async connect() {
        await BleClient.connect(self.id, () => { self.gatt.connected = false; self.emit('gattserverdisconnected'); });
        self.gatt.connected = true;
        self.services = await BleClient.getServices(self.id);
        return {
          getPrimaryService: async (uuid: string) => {
            const s = self.services.find((x) => lc(x.uuid) === lc(uuid));
            if (!s) throw new Error(`No service ${uuid}`);
            return {
              uuid: s.uuid,
              getCharacteristic: async (cu: string) => {
                const c = s.characteristics.find((x) => lc(x.uuid) === lc(cu));
                if (!c) throw new Error(`No characteristic ${cu}`);
                return new Characteristic(self.id, s.uuid, c.uuid, { writeWithoutResponse: !!c.properties.writeWithoutResponse, write: !!c.properties.write, notify: !!c.properties.notify });
              },
            };
          },
        };
      },
      disconnect() {
        self.gatt.connected = false;
        BleClient.disconnect(self.id).catch(() => undefined);
      },
    };
  }
}

let ready: Promise<void> | undefined;

export function installBluetooth() {
  (navigator as unknown as { bluetooth: unknown }).bluetooth = {
    async requestDevice(opts: { optionalServices?: string[] }) {
      ready ??= BleClient.initialize().catch((e) => { ready = undefined; throw e; });
      await ready;
      if (!(await BleClient.isEnabled())) throw new Error('Bluetooth is off. Turn it on in the phone settings, then try again.');
      // The phone shows its own list of nearby Bluetooth devices; pick the flight controller.
      const d = await BleClient.requestDevice({ optionalServices: opts?.optionalServices ?? [] });
      return new Device(d.deviceId, d.name);
    },
    getAvailability: () => Promise.resolve(true),
  };
}
