import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildModel, chooseParts } from '../src/core/build3d';
import { validateLibrary } from '../src/core/parts';

const lib = JSON.parse(readFileSync(new URL('./fixtures/parts.json', import.meta.url), 'utf8'));

describe('3D build viewer model', () => {
  it('library stays valid', () => expect(validateLibrary(lib)).toEqual([]));
  it('builds Kyle\'s quad from owned parts', () => {
    const parts = chooseParts(lib.parts, undefined);
    expect(parts.find((p) => p.category === 'frame')?.id).toBe('readytosky-250-5in');
    const m = buildModel(parts);
    expect(m.shapes.filter((s) => s.label.includes('51499') && s.kind === 'box')).toHaveLength(12); // 4 props x 3 blades
    expect(m.shapes.every((s) => s.pos.every(Number.isFinite) && s.size.every((v) => v > 0))).toBe(true);
    expect(m.estimate?.allUpWeightG).toBeGreaterThan(400);
    expect(m.estimate?.thrustToWeight).toBeGreaterThan(5);
    expect(m.spanMm).toBeGreaterThan(250);
  });
  it('swapping the frame updates fit checks and shows the camera adapter', () => {
    const parts = chooseParts(lib.parts, ['hglrc-nblade-max']);
    const m = buildModel(parts);
    expect(m.fits.some((f) => /14 mm camera/.test(f.message) && f.level === 'check')).toBe(true);
    expect(m.shapes.some((s) => s.label.startsWith('Adapter bracket'))).toBe(true);
    expect(m.notes.some((x) => x.includes('wheelbase not known'))).toBe(true);
    expect(m.fits.filter((f) => f.level === 'no')).toEqual([]);
  });
});

describe('build stats', () => {
  it('gives thrust, hover and flight time for Kyle\'s quad', () => {
    const m = buildModel(chooseParts(lib.parts, undefined));
    const get = (l: string) => m.stats.find((s) => s.label === l);
    expect(get('Max thrust')?.value).toBe('6.81 kg');
    expect(get('Hover throttle')?.estimate).toBe(true);
    const hover = Number(get('Hover throttle')!.value.replace(/\D/g, ''));
    expect(hover).toBeGreaterThan(20);
    expect(hover).toBeLessThan(35);
    expect(get('Peak current')?.level).toBe('check'); // 154 A vs 143 A pack label
    expect(get('Flight time, freestyle')?.value).toMatch(/^~\d+-\d+ min$/);
  });
});
