/** Serial port as listed by the OS (shape matches serialport's list()). */
export interface PortInfo {
  path: string;
  vendorId?: string;
  productId?: string;
  manufacturer?: string;
  friendlyName?: string;
  pnpId?: string;
}

/** STMicroelectronics Virtual COM Port, used by Betaflight on STM32 boards (SpeedyBee F405 V4 included). */
export const STM32_VCP = { vendorId: '0483', productId: '5740' };

export type PortPick =
  | { kind: 'found'; port: PortInfo }
  | { kind: 'none'; message: string }
  | { kind: 'ambiguous'; candidates: PortInfo[]; message: string };

const norm = (s?: string) => (s ?? '').toLowerCase().replace(/^0x/, '');

export function isFlightController(p: PortInfo): boolean {
  if (norm(p.vendorId) === STM32_VCP.vendorId && norm(p.productId) === STM32_VCP.productId) return true;
  // Windows sometimes only exposes the IDs inside the PnP id string.
  const pnp = norm(p.pnpId);
  return pnp.includes(`vid_${STM32_VCP.vendorId}`) && pnp.includes(`pid_${STM32_VCP.productId}`);
}

/** Pick the flight controller's port from the OS list. */
export function pickFcPort(ports: PortInfo[]): PortPick {
  const fcs = ports.filter(isFlightController);
  if (fcs.length === 1) return { kind: 'found', port: fcs[0] };
  if (fcs.length > 1) {
    return {
      kind: 'ambiguous',
      candidates: fcs,
      message: `Found ${fcs.length} flight controllers (${fcs.map((p) => p.path).join(', ')}). Unplug the ones you don't want, or pick one.`,
    };
  }
  return {
    kind: 'none',
    message:
      'No flight controller found on USB. Check that the cable is a data cable (not charge-only), that it is fully plugged in, and that the FC lights are on.',
  };
}
