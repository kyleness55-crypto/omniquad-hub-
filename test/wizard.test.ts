import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { suggestTune, wizardDefaults, feelNudge, FEEL_GOALS } from '../src/core/wizard';
import { TUNING_SETTINGS, editsToLines } from '../src/core/tuning';

const lib = JSON.parse(readFileSync(new URL('./fixtures/parts.json', import.meta.url), 'utf8'));

describe('starting tune wizard', () => {
  it('reads Kyle\'s build from the parts he owns', () => {
    const d = wizardDefaults(lib.parts);
    expect(d).toMatchObject({ propIn: 5.1, cells: 6, kv: 1960, aggressiveProps: true });
  });

  it('suggests only settings the PID tab can apply, and passes its checks on profile 0', () => {
    const s = suggestTune({ ...wizardDefaults(lib.parts), includeRates: true });
    for (const x of s) expect(TUNING_SETTINGS).toContain(x.name);
    expect(s.some((x) => x.name === 'motor_output_limit')).toBe(false);
    const r = editsToLines({}, Object.fromEntries(s.map((x) => [x.name, x.value])), 0);
    expect(r.errors).toEqual([]);
    expect(r.needsSliderApply).toBe(true);
  });

  it('scales with prop size and style', () => {
    const base = { cells: 6, aggressiveProps: false, feel: 'stock' as const, includeRates: false };
    const v = (s: ReturnType<typeof suggestTune>, n: string) => s.find((x) => x.name === n)?.value;
    const five = suggestTune({ ...base, propIn: 5, style: 'freestyle' });
    const seven = suggestTune({ ...base, propIn: 7, style: 'freestyle' });
    const cine = suggestTune({ ...base, propIn: 5, style: 'cinematic' });
    expect(v(five, 'simplified_master_multiplier')).toBe('100');
    expect(Number(v(seven, 'simplified_master_multiplier'))).toBeLessThan(100);
    expect(Number(v(cine, 'simplified_feedforward_gain'))).toBeLessThan(100);
    expect(five.every((x) => x.why.length > 5)).toBe(true);
  });
});

describe('feel nudge', () => {
  const cur = { simplified_pids_mode: 'RPY', simplified_master_multiplier: '105', simplified_d_gain: '115', simplified_feedforward_gain: '110', simplified_i_gain: '100', simplified_dmax_gain: '100', simplified_pi_gain: '100' };
  it('steps from the current values and stays on profile 0', () => {
    for (const g of FEEL_GOALS) {
      const r = feelNudge(g.id, cur);
      expect(r.errors).toEqual([]);
      expect(r.suggestions.length).toBeGreaterThan(0);
      const edits = Object.fromEntries(r.suggestions.map((s) => [s.name, s.value]));
      expect(editsToLines(cur, edits, 0).errors).toEqual([]);
    }
    expect(feelNudge('snappier', cur).suggestions[0].value).toBe('120');
  });
  it('respects limits and slider mode', () => {
    expect(feelNudge('snappier', { ...cur, simplified_feedforward_gain: '160' }).suggestions).toEqual([]);
    expect(feelNudge('locked', { ...cur, simplified_pids_mode: 'OFF' }).errors.length).toBe(1);
  });
});
