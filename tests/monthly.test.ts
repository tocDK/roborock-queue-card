import { describe, it, expect } from 'vitest';
import { monthlySeries } from '../src/monthly';

describe('monthlySeries', () => {
  it('empty input', () => {
    expect(monthlySeries(undefined)).toEqual({ months: [], byType: {} });
    expect(monthlySeries({})).toEqual({ months: [], byType: {} });
  });
  it('sorted months, zero-filled rows, only present types, fixed order', () => {
    const r = monthlySeries({ '2026-11': { vacuum: 1, combo: 3 }, '2026-10': { vacuum: 2 } });
    expect(r.months).toEqual(['2026-10', '2026-11']);
    expect(r.byType.vacuum).toEqual([2, 1]);
    expect(r.byType.combo).toEqual([0, 3]);
    expect(r.byType.mop).toBeUndefined();
    expect(Object.keys(r.byType)).toEqual(['vacuum', 'combo']); // palette order, not insertion
  });
});
