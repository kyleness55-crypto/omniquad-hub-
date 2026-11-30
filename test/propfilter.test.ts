import { describe, expect, it } from 'vitest';
import { editsToLines, propFilterSuggestion, TUNING_SETTINGS } from '../src/core/tuning';

describe('tri-blade RPM filter weights', () => {
  it('suggests 100,0,80 for tri-blades and the default otherwise', () => {
    expect(propFilterSuggestion(3).values).toEqual({ rpm_filter_harmonics: '3', rpm_filter_weights: '100,0,80' });
    expect(propFilterSuggestion(2).values.rpm_filter_weights).toBe('100,100,100');
  });
  it('is on the filter tab and turns into a checked set line', () => {
    expect(TUNING_SETTINGS).toContain('rpm_filter_weights');
    const cur = { rpm_filter_weights: '100,100,100', rpm_filter_harmonics: '3' };
    expect(editsToLines(cur, { rpm_filter_weights: '100, 0, 80' }, 0)).toMatchObject({ lines: ['set rpm_filter_weights = 100,0,80'], errors: [] });
    expect(editsToLines(cur, { rpm_filter_weights: '100,0' }, 0).errors).toHaveLength(1);
    expect(editsToLines(cur, { rpm_filter_weights: '100,0,180' }, 0).errors).toHaveLength(1);
  });
});
