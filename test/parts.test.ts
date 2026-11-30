import { describe, it, expect } from 'vitest';
import lib from './fixtures/parts.json';
import { PartsLibrary, validateLibrary, parseMotorSize, parsePropCode, parseMountPattern, checkFit, buildTotals, Part } from '../src/core/parts';

const L = lib as PartsLibrary;
const get = (id: string) => L.parts.find((p) => p.id === id)!;

describe('parts library', () => {
  it('is valid', () => {
    expect(validateLibrary(L)).toEqual([]);
  });
  it('holds Kyle\'s current quad and the frame candidates', () => {
    expect(L.parts.filter((p) => p.owned).map((p) => p.category).sort()).toEqual(['antenna', 'battery', 'battery', 'camera', 'esc', 'fc', 'frame', 'motor', 'prop', 'radio', 'receiver', 'vtx']);
    expect(L.parts.filter((p) => p.category === 'frame' && !p.owned)).toHaveLength(5);
  });
  it('catches bad entries', () => {
    const bad = { version: 1, updated: '', parts: [{ id: 'X', category: 'wing', brand: '', model: '', specs: {}, source: '', verified: false, links: [{ store: 'a', url: 'http://x', priceUsd: [1, 2] }] }] } as unknown as PartsLibrary;
    expect(validateLibrary(bad).length).toBeGreaterThanOrEqual(5);
  });
});

describe('reading sizes from names', () => {
  it('reads motor sizes', () => {
    expect(parseMotorSize('AE 2207 V2 1960KV')).toEqual({ statorDiameterMm: 22, statorHeightMm: 7 });
    expect(parseMotorSize('2306.5')).toEqual({ statorDiameterMm: 23, statorHeightMm: 6.5 });
  });
  it('reads prop codes', () => {
    expect(parsePropCode('Gemfan 51499')).toEqual({ diameterIn: 5.1, pitchIn: 4.99 });
    expect(parsePropCode('5143')).toEqual({ diameterIn: 5.1, pitchIn: 4.3 });
  });
  it('reads mount patterns', () => {
    expect(parseMountPattern('30.5x30.5')).toBe(30.5);
    expect(parseMountPattern('16x16 M3')).toBe(16);
  });
});

describe('fit checks', () => {
  const mine = ['ae-2207-v2-1960kv', 'gemfan-51499-tri', 'speedybee-f405-v4-fc', 'aero-selfie-60a-4in1', 'runcam-robin-3'].map(get);
  it('Kyle\'s parts fit the Mark5; camera adapter and ESC mount to check', () => {
    const r = checkFit(get('geprc-mark5-standard'), mine);
    expect(r.filter((i) => i.level === 'no')).toEqual([]);
    const checks = r.filter((i) => i.level === 'check').map((i) => i.message);
    expect(checks.some((m) => /14 mm camera in a 19 mm mount needs an adapter/.test(m))).toBe(true);
    expect(checks.some((m) => /AERO SELFIE.*stack mount unknown/.test(m))).toBe(true);
  });
  it('flags a camera that is too wide', () => {
    const big: Part = { ...get('runcam-robin-3'), specs: { widthMm: 28 } };
    expect(checkFit(get('geprc-mark5-standard'), [big])[0].level).toBe('no');
  });
  it('flags a stack that does not fit', () => {
    const fc20: Part = { ...get('speedybee-f405-v4-fc'), specs: { mountPatternMm: 20 } };
    expect(checkFit(get('geprc-mark5-standard'), [fc20])[0].level).toBe('no');
  });
});

describe('build totals', () => {
  it('counts 4 motors and reports what is missing', () => {
    const t = buildTotals([get('ae-2207-v2-1960kv'), get('speedybee-f405-v4-fc')]);
    expect(t.knownWeightG).toBe(140.8);
    expect(t.missingWeight).toEqual(['SpeedyBee F405 V4 flight controller']);
    expect(t.allUpWeightG).toBeUndefined();
    expect(t.maxThrustG).toBe(6812);
  });
  it('computes thrust-to-weight when all weights are known', () => {
    const t = buildTotals([get('ae-2207-v2-1960kv'), { ...get('ovonic-6s-1100-130c'), weightG: 659.2 }]);
    expect(t.allUpWeightG).toBe(800);
    expect(t.thrustToWeight).toBe(8.5);
  });
});
