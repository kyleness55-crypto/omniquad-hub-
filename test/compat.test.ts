import { describe, expect, it } from 'vitest';
import { COMPAT, COMPAT_LABELS, TAB_COMPAT } from '../src/core/compat';

describe('compatibility table', () => {
  it('every tab points at a group, every row has a known status', () => {
    for (const id of Object.values(TAB_COMPAT)) expect(COMPAT.some((g) => g.id === id)).toBe(true);
    for (const g of COMPAT) for (const r of g.rows) expect(COMPAT_LABELS[r.status]).toBeTruthy();
  });
});
