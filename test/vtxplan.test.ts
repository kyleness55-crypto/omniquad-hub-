import { describe, expect, it } from 'vitest';
import { STANDARD_58_BANDS, channelsFrom, checkChannel, imdScore, minGap, planChannels } from '../src/core/vtxplan';

const ch = channelsFrom(STANDARD_58_BANDS);

describe('VTX channel planner', () => {
  it('reads channels from a table', () => {
    expect(ch).toHaveLength(40);
    expect(ch.find((c) => c.band === 'R' && c.channel === 1)!.freq).toBe(5658);
  });
  it('raceband 1/2/8 style picks are spread out', () => {
    const p = planChannels(ch, { pilots: 3, preferIsm: false });
    expect(p.picks).toHaveLength(3);
    expect(p.minGapMhz).toBeGreaterThanOrEqual(37);
    expect(p.imd).toBe(0);
    expect(p.rating).toBe('great');
  });
  it('keeps to the ISM band when asked', () => {
    const p = planChannels(ch, { pilots: 3 });
    for (const x of p.picks) { expect(x.freq).toBeGreaterThanOrEqual(5725); expect(x.freq).toBeLessThanOrEqual(5875); }
  });
  it('plans around channels others already use', () => {
    const p = planChannels(ch, { pilots: 2, taken: [5800], preferIsm: false });
    for (const x of p.picks) expect(Math.abs(x.freq - 5800)).toBeGreaterThanOrEqual(30);
    expect(p.taken).toEqual([5800]);
  });
  it('handles 6 pilots with the swap search', () => {
    const p = planChannels(ch, { pilots: 6, preferIsm: false });
    expect(p.picks).toHaveLength(6);
    expect(p.minGapMhz).toBeGreaterThanOrEqual(30);
  });
  it('scores IMD and gaps', () => {
    expect(imdScore([5740, 5760, 5780])).toBeGreaterThan(0);
    expect(minGap([5800, 5658, 5880])).toBe(80);
    expect(checkChannel(5800, [5806]).ok).toBe(false);
    expect(checkChannel(5658, [5917]).ok).toBe(true);
  });
});
