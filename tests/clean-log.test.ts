import { describe, it, expect } from 'vitest';
import { countsFor, reliabilityFor, estimateChips } from '../src/clean-log';

describe('countsFor', () => {
  it('null when missing', () => {
    expect(countsFor(undefined, 'K')).toBeNull();
    expect(countsFor({}, 'K')).toBeNull();
  });
  it('splits _total from per-type', () => {
    const r = countsFor(
      { K: { vacuum: { today: 2, d7: 3, d30: 5 }, _total: { today: 2, d7: 3, d30: 5 } } },
      'K'
    )!;
    expect(r.total.today).toBe(2);
    expect(r.byType.vacuum.d30).toBe(5);
    expect(r.byType._total).toBeUndefined();
  });
});

describe('reliabilityFor', () => {
  it('null when missing or empty', () => {
    expect(reliabilityFor(undefined, 'K')).toBeNull();
    expect(reliabilityFor({ K: { _total: { ok: 0, total: 0 } } }, 'K')).toBeNull();
  });
  it('returns the combined _total', () => {
    expect(reliabilityFor({ K: { _total: { ok: 8, total: 10 } } }, 'K')).toEqual({ ok: 8, total: 10 });
  });
});

describe('estimateChips', () => {
  it('empty when missing', () => {
    expect(estimateChips(undefined, 'K')).toEqual([]);
    expect(estimateChips({}, 'K')).toEqual([]);
  });
  it('maps seconds to minutes, sorted by type', () => {
    expect(estimateChips({ K: { vacuum: 2760, combo: 3600 } }, 'K')).toEqual([
      { type: 'combo', minutes: 60 },
      { type: 'vacuum', minutes: 46 },
    ]);
  });
});
