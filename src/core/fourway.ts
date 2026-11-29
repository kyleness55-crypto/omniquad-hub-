/**
 * BLHeli 4-way interface, reached through Betaflight's MSP passthrough (MSP 245).
 * Frame (PC -> FC): 0x2F cmd addrHi addrLo paramLen params... crcHi crcLo   (paramLen 0 means 256)
 * Frame (FC -> PC): 0x2E cmd addrHi addrLo paramLen params... ack crcHi crcLo
 * CRC is CRC16-XMODEM over everything before it. Constants match esc-configurator.
 */

export const FOURWAY = {
  InterfaceTestAlive: 0x30,
  ProtocolGetVersion: 0x31,
  InterfaceGetName: 0x32,
  InterfaceGetVersion: 0x33,
  InterfaceExit: 0x34,
  DeviceReset: 0x35,
  DeviceInitFlash: 0x37,
  DevicePageErase: 0x39,
  DeviceRead: 0x3a,
  DeviceWrite: 0x3b,
  DeviceReadEEprom: 0x3d,
  InterfaceSetMode: 0x3f,
} as const;

export const FOURWAY_ACK_OK = 0x00;

export function crc16Xmodem(data: Uint8Array): number {
  let crc = 0;
  for (const byte of data) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc;
}

export function encodeFourWay(cmd: number, params: Uint8Array = new Uint8Array([0]), address = 0): Uint8Array {
  if (params.length === 0 || params.length > 256) throw new Error('4-way params must be 1..256 bytes');
  const body = new Uint8Array(5 + params.length);
  body.set([0x2f, cmd, (address >> 8) & 0xff, address & 0xff, params.length & 0xff]);
  body.set(params, 5);
  const crc = crc16Xmodem(body);
  const out = new Uint8Array(body.length + 2);
  out.set(body);
  out[body.length] = crc >> 8;
  out[body.length + 1] = crc & 0xff;
  return out;
}

export interface FourWayReply {
  cmd: number;
  address: number;
  params: Uint8Array;
  ack: number;
}

export function decodeFourWay(buf: Uint8Array): { reply?: FourWayReply; used: number } {
  const start = buf.indexOf(0x2e);
  if (start < 0 || buf.length - start < 8) return { used: 0 };
  const len = buf[start + 4] === 0 ? 256 : buf[start + 4];
  const total = 5 + len + 1 + 2;
  if (buf.length - start < total) return { used: 0 };
  const frame = buf.slice(start, start + total);
  const crc = crc16Xmodem(frame.slice(0, total - 2));
  if (crc !== ((frame[total - 2] << 8) | frame[total - 1])) throw new Error('4-way reply failed its checksum');
  return {
    reply: {
      cmd: frame[1],
      address: (frame[2] << 8) | frame[3],
      params: frame.slice(5, 5 + len),
      ack: frame[5 + len],
    },
    used: start + total,
  };
}
