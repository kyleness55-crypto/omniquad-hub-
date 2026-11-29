import { SerialPort } from 'serialport';
import { Transport } from '../core/transport';
import { PortInfo } from '../core/ports';

export async function listPorts(): Promise<PortInfo[]> {
  const ports = await SerialPort.list();
  return ports.map((p) => ({
    path: p.path,
    vendorId: p.vendorId,
    productId: p.productId,
    manufacturer: p.manufacturer,
    friendlyName: (p as { friendlyName?: string }).friendlyName,
    pnpId: p.pnpId,
  }));
}

export function openPort(path: string): Promise<Transport> {
  return new Promise((resolve, reject) => {
    const port = new SerialPort({ path, baudRate: 115200, autoOpen: false });
    port.open((err) => {
      if (err) return reject(err);
      resolve({
        write: (data) =>
          new Promise((res, rej) => {
            port.write(typeof data === 'string' ? Buffer.from(data, 'latin1') : Buffer.from(data), (e) => (e ? rej(e) : port.drain(() => res())));
          }),
        onData: (cb) => {
          const handler = (chunk: Buffer) => cb(new Uint8Array(chunk));
          port.on('data', handler);
          return () => port.off('data', handler);
        },
        close: () => new Promise((res) => (port.isOpen ? port.close(() => res()) : res())),
        isOpen: () => port.isOpen,
      });
    });
  });
}
