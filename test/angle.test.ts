import { describe, it, expect } from 'vitest';
import { SECTIONS, TUNING_SETTINGS, editsToLines, optionsFor } from '../src/core/tuning';

describe('Angle & Horizon section', () => {
  it('lists the self-level settings on the PID tab', () => {
    const names = SECTIONS.filter((s) => s.tab === 'pid').flatMap((s) => s.fields.map((f) => f.name));
    for (const n of ['angle_limit', 'angle_p_gain', 'horizon_level_strength', 'acro_trainer_angle_limit', 'acc_trim_pitch', 'small_angle']) {
      expect(names).toContain(n);
      expect(TUNING_SETTINGS).toContain(n);
    }
  });
  it('checks ranges, negatives and OFF/ON', () => {
    const r = editsToLines({ angle_limit: '60', acc_trim_roll: '0', horizon_ignore_sticks: 'OFF' }, { angle_limit: '55', acc_trim_roll: '-4', horizon_ignore_sticks: 'on' }, 0);
    expect(r.errors).toEqual([]);
    expect(r.lines).toEqual(['set angle_limit = 55', 'set acc_trim_roll = -4', 'set horizon_ignore_sticks = ON']);
    expect(editsToLines({}, { angle_limit: '90' }, 0).errors.length).toBe(1);
    expect(optionsFor('horizon_ignore_sticks')).toEqual(['OFF', 'ON']);
  });
});
