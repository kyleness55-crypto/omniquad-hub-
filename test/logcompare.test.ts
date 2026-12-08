import { describe, expect, it } from 'vitest';
import { compareFlights } from '../src/core/logcompare';
import type { LogReport } from '../src/core/analysis';

function rep(name: string, over: number, delay: number, miss: number, noise: number, settings: Record<string, string>): LogReport {
  const axis = (a: 'Roll' | 'Pitch' | 'Yaw') => ({
    axis: a, trackingErrRms: miss, setpointRms: 100,
    step: { t: [0, 1, 2], y: [0, 1 + over / 100, 1], windows: 10, overshootPct: over, delayMs: delay, riseMs: delay * 2, settled: 1 },
    noise: { unfiltered: noise * 4, filtered: noise }, full: { t: [], ideal: [], recorded: [] },
  });
  return { name, logIndex: 0, firmware: 'BF 4.5.5', durationS: 60, sampleHz: 2000, flyingS: 50, frames: 1, corrupt: 0, axes: [axis('Roll'), axis('Pitch'), axis('Yaw')], checks: [], headlines: {}, settings,
    motors: { avgPct: [30, 30, 30, 30], saturatedPct: 0, jitterPct: [1, 1, 1, 1] },
    spectrum: { freqs: [0, 100, 200], axes: [{ axis: 'Roll', filtered: [1, 2, 3] }, { axis: 'Pitch', filtered: [3, 2, 1] }, { axis: 'Yaw', filtered: [9, 9, 9] }], peaks: [], nyquist: 500 } };
}

describe('compare flights', () => {
  it('lists changed header settings and plain-words differences', () => {
    const c = compareFlights([
      rep('A', 20, 15, 10, 2, { rollPID: '47,85,48', rc_rates: '20,20,20' }),
      rep('B', 12, 12, 8, 1, { rollPID: '51,85,52', rc_rates: '20,20,20' }),
    ]);
    expect(c.changed.map((x) => x.key)).toEqual(['rollPID']);
    expect(c.changed[0].values).toEqual(['47,85,48', '51,85,52']);
    expect(c.summary.join(' ')).toMatch(/Roll: overshoot down 20% → 12%/);
    expect(c.summary.join(' ')).toMatch(/quicker/);
    expect(c.flights[0].spectrum!.amp).toEqual([2, 2, 2]);
  });
  it('says when the tune is the same', () => {
    const s = { rollPID: '47,85,48' };
    const c = compareFlights([rep('A', 20, 15, 10, 2, s), rep('B', 20, 15, 10, 2, s)]);
    expect(c.changed).toHaveLength(0);
    expect(c.summary.join(' ')).toMatch(/same/);
  });
});
