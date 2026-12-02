/** Flashing over USB (DFU) is left out of the Android app for now. */
const no = () => { throw new Error('Firmware flashing is not available on Android.'); };
export const WebUSB = class { constructor() { no(); } };
export const usb = { on() {}, getDeviceList: () => [] };
export const getDeviceList = () => [];
export const findByIds = () => undefined;
export default { WebUSB, usb, getDeviceList, findByIds };
