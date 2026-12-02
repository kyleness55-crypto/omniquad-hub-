/** USB serial (OTG) is not wired up on Android yet: no ports are listed, so the app uses Bluetooth. */
export class SerialPort {
  static list() { return Promise.resolve([]); }
  constructor() { throw new Error('USB connection is not available on Android yet. Use Bluetooth.'); }
}
