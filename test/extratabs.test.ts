import { describe, it, expect } from 'vitest';
import { ConnectionManager } from '../src/core/connection';
import { PROFILE_SETTINGS } from '../src/core/settings';
import { FakeFc } from './fake-fc';
import { parseRawImu, parseAttitude, parseRawGps, parseMotorTelemetry, encodeSetMotor } from '../src/core/msp';
import { clampMotorValues, motorTestProblems, MOTOR_TEST_MAX } from '../src/core/motortest';
import { parseVtxTable, vtxFrequency, parseVtxRange, parseAdjRange, adjRangeLine, checkAdjEdits, parseLed, ledLine, ledInUse, checkLedEdits, parseColor, colorCss } from '../src/core/extratabs';
import { parseDiff } from '../src/core/diff';

function setup() {
  const fc = new FakeFc({});
  const mgr = new ConnectionManager({
    listPorts: async () => fc.listPorts(),
    openPort: async () => fc.transport(),
    sleep: async () => fc.tick(),
    now: () => new Date(2026, 10, 30, 1, 0),
    saveBackup: async (n) => n,
    profileSettings: PROFILE_SETTINGS,
    rebootTimeoutMs: 2000,
  });
  return { fc, mgr };
}

describe('MSP sensor replies', () => {
  it('reads IMU, attitude, GPS and motor telemetry like Configurator', () => {
    const imu = parseRawImu(Uint8Array.from([0, 0, 0, 0, 0, 8, 10, 0, 0xf6, 0xff, 0, 0, 0, 0, 0, 0, 0, 0]));
    expect(imu.acc[2]).toBe(1);
    expect(imu.gyro).toEqual([10, -10, 0]);
    expect(parseAttitude(Uint8Array.from([0x9c, 0xff, 50, 0, 90, 0]))).toEqual({ roll: -10, pitch: 5, yaw: 90 });
    const gps = parseRawGps(Uint8Array.from([1, 9, 0x80, 0x96, 0x98, 0, 0, 0, 0, 0, 100, 0, 200, 0, 0x10, 0x0e]));
    expect(gps).toMatchObject({ fix: true, sats: 9, lat: 1, altM: 100, speedMs: 2, courseDeg: 360 });
    const t = parseMotorTelemetry(Uint8Array.from([1, 0x10, 0x27, 0, 0, 50, 0, 40, 0, 0, 0, 0, 0, 0]));
    expect(t[0]).toEqual({ rpm: 10000, invalidPct: 0.5, tempC: 40 });
    expect(Array.from(encodeSetMotor([1100]).slice(0, 4))).toEqual([0x4c, 0x04, 0xe8, 0x03]);
  });
});

describe('motor test safety', () => {
  it('caps throttle and only drives the quad motors', () => {
    const v = clampMotorValues([2000, 900, 1200, NaN, 1500], 4);
    expect(v).toEqual([MOTOR_TEST_MAX, 1000, 1200, 1000, 1000, 1000, 1000, 1000]);
  });
  it('needs the props-off tick and a battery', () => {
    expect(motorTestProblems({ propsOff: false, voltage: 24, usbOnlyVolts: 6 })[0]).toMatch(/Props are off/);
    expect(motorTestProblems({ propsOff: true, voltage: 4.8, usbOnlyVolts: 6 })[0]).toMatch(/battery/);
    expect(motorTestProblems({ propsOff: true, voltage: 24.8, usbOnlyVolts: 6 })).toEqual([]);
  });
  it('spins only while on, and stops when the live view ends', async () => {
    const { fc, mgr } = setup();
    await mgr.connect('betaflight');
    await expect(mgr.setMotors([1100, 1100, 1100, 1100])).rejects.toThrow(/off/);
    await mgr.startLive();
    const b = await mgr.motorTestStart();
    expect(b.voltage).toBeGreaterThan(20);
    await mgr.setMotors([1100, 1999, 1000, 1000]);
    expect(fc.motorValues.slice(0, 4)).toEqual([1100, MOTOR_TEST_MAX, 1000, 1000]);
    const s = await mgr.liveSample(['motors']);
    expect(s.motors!.slice(0, 2)).toEqual([1100, MOTOR_TEST_MAX]);
    expect(s.telemetry![0].rpm).toBe(6000);
    await mgr.stopLive();
    expect(fc.motorValues.slice(0, 4)).toEqual([1000, 1000, 1000, 1000]);
    expect(mgr.motorTestOn).toBe(false);
  });
  it('reads sensors and calibrates the accelerometer in the live view', async () => {
    const { fc, mgr } = setup();
    await mgr.connect('betaflight');
    await mgr.startLive();
    const s = await mgr.liveSample(['imu', 'attitude', 'altitude', 'gps']);
    expect(Math.abs(s.imu!.acc[2] - 1)).toBeLessThan(0.01);
    expect(Math.abs(s.attitude!.roll)).toBeLessThanOrEqual(3);
    expect(s.gps!.fix).toBe(false);
    await mgr.calibrateAcc();
    expect(fc.accCalibrations).toBe(1);
  });
});

describe('VTX, adjustments and LED lines', () => {
  const table = [
    'vtxtable bands 2',
    'vtxtable channels 8',
    'vtxtable band 1 BOSCAM_A A FACTORY 5865 5845 5825 5805 5785 5765 5745 5725',
    'vtxtable band 2 RACEBAND R FACTORY 5658 5695 5732 5769 5806 5843 5880 5917',
    'vtxtable powerlevels 4',
    'vtxtable powervalues 14 23 27 30',
    'vtxtable powerlabels 25 200 600 1W2',
  ];
  it('reads the VTX table and keeps every band in a diff', () => {
    const t = parseVtxTable(table);
    expect(t.bands.map((b) => b.letter)).toEqual(['A', 'R']);
    expect(vtxFrequency(t, 2, 1)).toBe(5658);
    expect(t.powerLabels).toEqual(['25', '200', '600', '1W2']);
    expect(parseDiff(table.join('\n')).entries.filter((e) => /^vtxtable band \d/.test(e.key)).length).toBe(2);
    expect(parseVtxRange('vtx 0 1 0 0 1 900 1300')).toMatchObject({ auxChannel: 1, power: 1, start: 900, end: 1300 });
  });
  it('round-trips adjrange and checks edits', () => {
    const a = parseAdjRange('adjrange 0 0 3 1700 2100 6 4 0 0')!;
    expect(a).toMatchObject({ rangeChannel: 3, fn: 6, adjustChannel: 4 });
    expect(adjRangeLine(a)).toBe('adjrange 0 0 3 1700 2100 6 4 0 0');
    const cur = [parseAdjRange('adjrange 0 0 0 900 900 0 0 0 0')!];
    expect(checkAdjEdits(cur, [a]).lines).toEqual(['adjrange 0 0 3 1700 2100 6 4 0 0']);
    expect(checkAdjEdits(cur, [{ ...a, start: 1710 }]).errors[0]).toMatch(/steps of 25/);
    expect(checkAdjEdits(cur, [{ ...a, fn: 99 }]).errors[0]).toMatch(/unknown function/);
  });
  it('round-trips LED lines like Betaflight prints them', () => {
    const l = parseLed('led 3 5,2:NE:FWB:2')!;
    expect(l).toMatchObject({ x: 5, y: 2, dirs: 'NE', fn: 'F', overlays: 'WB', color: 2 });
    expect(ledLine(l)).toBe('led 3 5,2:NE:FBW:2');
    expect(ledInUse(parseLed('led 4 0,0::C:0')!)).toBe(false);
    const cur = [parseLed('led 0 0,0::C:0')!];
    expect(checkLedEdits(cur, [{ ...cur[0], x: 16 }]).errors[0]).toMatch(/0-15/);
    expect(checkLedEdits(cur, [{ ...cur[0], x: 3, color: 1 }]).lines).toEqual(['led 0 3,0::C:1']);
    expect(colorCss(parseColor('color 1 0,255,255')!)).toBe('hsl(0, 0%, 100%)');
  });
  it('applies adjustment and LED lines through the policy, unsaved', async () => {
    const { mgr } = setup();
    await mgr.connect('betaflight');
    const r = await mgr.applyConfigLines(['adjrange 0 0 3 1700 2100 6 4 0 0', 'led 0 3,0::C:1']);
    expect(r.errors).toEqual([]);
    expect(mgr.unsaved).toBe(true);
    expect((await mgr.applyConfigLines(['set motor_output_limit = 100'])).errors[0]).toMatch(/isn't a change/);
  });
});

describe('VTX switch rules and power levels', () => {
  it('edits vtx lines and power levels with checks', async () => {
    const x = await import('../src/core/extratabs');
    const t = x.parseVtxTable([
      'vtxtable bands 1', 'vtxtable channels 8', 'vtxtable band 1 RACEBAND R FACTORY 5658 5695 5732 5769 5806 5843 5880 5917',
      'vtxtable powerlevels 4', 'vtxtable powervalues 25 200 600 1000', 'vtxtable powerlabels 25 200 600 1W2',
    ]);
    const cur = ['vtx 0 1 0 0 1 900 1300', 'vtx 1 1 0 0 2 1300 1700', 'vtx 2 1 0 0 4 1700 2100', 'vtx 3 0 0 0 0 900 900'].map((l) => x.parseVtxRange(l)!);
    // High position: 1W2 -> 600 mW
    const r = x.checkVtxEdits(cur, [{ ...cur[2], power: 3 }, { ...cur[0] }], t);
    expect(r).toEqual({ lines: ['vtx 2 1 0 0 3 1700 2100'], errors: [] });
    // Locked AUX, bad band, bad range
    expect(x.checkVtxEdits(cur, [{ ...cur[3], auxChannel: 2, power: 1, start: 900, end: 1300 }], t, (c) => c === 2).errors[0]).toMatch(/locked/);
    expect(x.checkVtxEdits(cur, [{ ...cur[0], band: 5 }], t).errors[0]).toMatch(/band 5/);
    expect(x.checkVtxEdits(cur, [{ ...cur[0], end: 1310 }], t).errors[0]).toMatch(/steps of 25/);
    expect(x.checkVtxEdits(cur, [{ ...cur[0], power: 5 }], t).errors[0]).toMatch(/power must be/);
    // Power levels
    expect(x.checkVtxPowerEdits(t, [25, 200, 600, 1000], ['25', '200', '600', '1W2']).lines).toEqual([]);
    expect(x.checkVtxPowerEdits(t, [25, 200, 600], ['25', '200', '600']).lines).toEqual(['vtxtable powerlevels 3', 'vtxtable powervalues 25 200 600', 'vtxtable powerlabels 25 200 600']);
    expect(x.checkVtxPowerEdits(t, [25, 200], ['25', 'too long']).errors.length).toBeGreaterThan(0);
    // Removing level 4 while rule 2 still uses it
    const t3 = { ...t, powerValues: [25, 200, 600], powerLabels: ['25', '200', '600'] };
    expect(x.checkVtxEdits(cur, [], t3).errors[0]).toMatch(/won't exist/);
  });
});
