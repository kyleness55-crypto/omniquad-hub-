import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseBlackboxFile } from '../src/core/blackbox';
import { analyzeLog } from '../src/core/analysis';

// First 400 KB of Kyle's LOG00005 (Betaflight 4.5.5). Values checked against orangebox / Blackbox Explorer.
const buf = new Uint8Array(readFileSync(new URL('./fixtures/LOG00005_head.BFL', import.meta.url)));

describe('blackbox decoder', () => {
  it('reads headers and frames like Blackbox Explorer', () => {
    const [log] = parseBlackboxFile(buf);
    expect(log.headers['Firmware revision']).toMatch(/Betaflight 4\.5\.5/);
    expect(log.fields.slice(0, 3)).toEqual(['loopIteration', 'time', 'axisP[0]']);
    expect(Array.from(log.frames[0].slice(0, 6))).toEqual([0, 48422195, 1, 5, 2, 0]);
    expect(log.frames.length).toBeGreaterThan(5000);
    // loop iterations only go up, in P-interval steps
    for (let i = 1; i < log.frames.length; i++) expect(log.frames[i][0]).toBeGreaterThan(log.frames[i - 1][0]);
  });

  it('survives a truncated or damaged file', () => {
    const damaged = buf.slice();
    for (let i = 200000; i < 200400; i++) damaged[i] = (i * 37) & 0xff;
    const [log] = parseBlackboxFile(damaged);
    expect(log.stats.corrupt).toBeGreaterThan(0);
    expect(log.frames.length).toBeGreaterThan(5000);
  });

  it('builds the Ideal vs Recorded report', () => {
    const [log] = parseBlackboxFile(buf);
    const r = analyzeLog(log, 'LOG00005');
    expect(r.sampleHz).toBeGreaterThan(900);
    expect(r.axes.map((a) => a.axis)).toEqual(['Roll', 'Pitch', 'Yaw']);
    expect(r.axes[0].full.t.length).toBeGreaterThan(100);
    expect(r.checks.length).toBeGreaterThan(0);
  });
});
