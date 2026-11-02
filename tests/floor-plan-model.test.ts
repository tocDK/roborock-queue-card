import { describe, it, expect } from 'vitest';
import { freshnessClass, effectiveCadence, daysSince } from '../src/floor-plan-model';

describe('freshnessClass', () => {
  it('test_freshness_bad_at_or_over_cadence', () => {
    expect(freshnessClass(7, 7)).toBe('bad');
    expect(freshnessClass(10, 7)).toBe('bad');
  });
  it('test_freshness_warn_at_half', () => {
    expect(freshnessClass(4, 7)).toBe('warn'); // half of 7 = 3.5 → 4 is warn
    expect(freshnessClass(5, 10)).toBe('warn');
  });
  it('test_freshness_ok_below_half', () => {
    expect(freshnessClass(2, 7)).toBe('ok');
    expect(freshnessClass(0, 7)).toBe('ok');
  });
  it('test_never_cleaned_is_bad', () => {
    expect(freshnessClass(null, 7)).toBe('bad');
  });
});

describe('effectiveCadence', () => {
  it('test_missing_cadence_defaults_7', () => {
    expect(effectiveCadence('Stue', undefined)).toBe(7);
    expect(effectiveCadence('Stue', {})).toBe(7);
  });
  it('test_override_beats_global', () => {
    expect(effectiveCadence('Toke', { global_days: 10, overrides: { Toke: 3 } })).toBe(3);
    expect(effectiveCadence('Stue', { global_days: 10, overrides: { Toke: 3 } })).toBe(10);
  });
});

describe('daysSince', () => {
  const now = new Date('2026-11-02T12:00:00+01:00');
  it('test_days_since_null_on_missing', () => {
    expect(daysSince(undefined, now)).toBe(null);
    expect(daysSince('not-a-date', now)).toBe(null);
  });
  it('test_days_since_whole_days', () => {
    expect(daysSince(new Date('2026-10-26T12:00:00+01:00').toISOString(), now)).toBe(7);
  });
});
