import { describe, it, expect } from 'vitest';
import { parseDiff } from '../src/core/diff';
import { beeperLines, beeperStates, checkResourceEdits, decodeOsdTimer, encodeOsdTimer, parseResource, setBit, bitOn, OSD_WARNINGS, OSD_STATS } from '../src/core/extras';

describe('beeper, resources, OSD extras', () => {
  const doc = parseDiff(['beeper GYRO_CALIBRATED', 'beeper -RX_LOST', 'beeper ON_USB', 'beacon RX_LOST', 'beacon -RX_SET', 'resource MOTOR 1 B06', 'resource MOTOR 2 B07', 'resource LED_STRIP 1 A08', 'resource BEEPER 1 NONE'].join('\n'));
  const entries = doc.entries;
  it('keeps one entry per beeper condition and per resource', () => {
    const b = beeperStates(entries, 'beeper');
    expect(b.map((x) => [x.name, x.on])).toEqual([['GYRO_CALIBRATED', true], ['RX_LOST', false], ['ON_USB', true]]);
    expect(beeperStates(entries, 'beacon').map((x) => x.on)).toEqual([true, false]);
    expect(entries.filter((e) => e.key.startsWith('resource MOTOR')).length).toBe(2);
  });
  it('makes beeper lines only for changes', () => {
    const b = beeperStates(entries, 'beeper');
    expect(beeperLines('beeper', b, { RX_LOST: true, ON_USB: false, GYRO_CALIBRATED: true })).toEqual({ lines: ['beeper RX_LOST', 'beeper -ON_USB'], errors: [] });
    expect(beeperLines('beeper', b, { NOPE: true }).errors.length).toBe(1);
  });
  it('checks resource edits', () => {
    const cur = entries.map((e) => parseResource(e.line)).filter((r) => !!r)!;
    expect(checkResourceEdits(cur as never, [{ fn: 'LED_STRIP', index: 1, pin: 'b05' }])).toEqual({ lines: ['resource LED_STRIP 1 B05'], errors: [] });
    expect(checkResourceEdits(cur as never, [{ fn: 'LED_STRIP', index: 1, pin: 'B06' }]).errors[0]).toMatch(/also used by MOTOR 1/);
    expect(checkResourceEdits(cur as never, [{ fn: 'MOTOR', index: 1, pin: 'NONE' }, { fn: 'LED_STRIP', index: 1, pin: 'B06' }]).errors).toEqual([]);
    expect(checkResourceEdits(cur as never, [{ fn: 'MOTOR', index: 1, pin: 'Z99' }]).errors.length).toBe(1);
  });
  it('encodes OSD timers and bitmasks like osd.h', () => {
    expect(encodeOsdTimer({ source: 2, precision: 0, alarm: 10 })).toBe(2562);
    expect(decodeOsdTimer(2562)).toEqual({ source: 2, precision: 0, alarm: 10 });
    expect(setBit(0, 31, true)).toBe(2147483648);
    expect(bitOn(setBit(5, 0, false), 2)).toBe(true);
    expect(OSD_WARNINGS.length).toBe(19);
    expect(OSD_STATS.length).toBe(31);
  });
});

describe('motor order wizard and speed limit', () => {
  it('remaps the order from what was seen', async () => {
    const m = await import('../src/core/motortest');
    // Default order, wiring swapped: motor 1 seen front right, 2 rear right, others right.
    expect(m.remapMotorOrder([0, 1, 2, 3, 4, 5, 6, 7], [1, 0, 2, 3]).order).toEqual([1, 0, 2, 3, 4, 5, 6, 7]);
    // Already remapped 2,3,0,1 and all correct -> unchanged.
    expect(m.remapMotorOrder([2, 3, 0, 1], [0, 1, 2, 3]).order).toEqual([2, 3, 0, 1]);
    // Default order on a board wired like 2,3,0,1: motor i shows at corner of the inverse map.
    expect(m.remapMotorOrder([0, 1, 2, 3], [2, 3, 0, 1]).order).toEqual([2, 3, 0, 1]);
    expect(m.remapMotorOrder([0, 1, 2, 3], [0, 0, 2, 3]).error).toMatch(/same corner/);
    expect(m.parseOrder('2,3,0,1,4,5,6,7')).toEqual([2, 3, 0, 1, 4, 5, 6, 7]);
    expect(m.expectedDirection(0, false)).toBe('clockwise');
    expect(m.expectedDirection(1, false)).toBe('counter-clockwise');
    expect(m.expectedDirection(0, true)).toBe('counter-clockwise');
  });
  it('limits motor test speed to the picked limit', async () => {
    const m = await import('../src/core/motortest');
    expect(m.limitToMax(100)).toBe(2000);
    expect(m.limitToMax(42)).toBe(1350);
    expect(m.clampMotorValues([2000, 1600], 4, m.limitToMax(50))).toEqual([1500, 1500, 1000, 1000, 1000, 1000, 1000, 1000]);
  });
});
