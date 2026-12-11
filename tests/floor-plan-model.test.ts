import { describe, it, expect } from 'vitest';
import { freshnessClass, effectiveCadence, daysSince, resolveRoomCadence } from '../src/floor-plan-model';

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

describe('resolveRoomCadence', () => {
  it('test_inherits_global_when_no_override', () => {
    expect(resolveRoomCadence('Stue', { global_days: 7, overrides: {} })).toEqual({
      days: 7,
      isOverride: false,
    });
  });
  it('test_reports_override', () => {
    expect(resolveRoomCadence('Depot', { global_days: 7, overrides: { Depot: 20 } })).toEqual({
      days: 20,
      isOverride: true,
    });
  });
  it('test_defaults_to_7_when_cadence_missing', () => {
    expect(resolveRoomCadence('Stue', undefined)).toEqual({ days: 7, isOverride: false });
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
  it('test_days_since_counts_calendar_days_not_24h_blocks', () => {
    // Cleaned yesterday evening, viewed this morning: under 24 h, but "yesterday".
    const morning = new Date(2026, 11, 11, 9, 0);
    expect(daysSince(new Date(2026, 11, 10, 20, 0).toISOString(), morning)).toBe(1);
    // Two calendar days back, 40 h ago → 2, not 1.
    expect(daysSince(new Date(2026, 11, 9, 17, 0).toISOString(), morning)).toBe(2);
    // Earlier the same day → 0.
    expect(daysSince(new Date(2026, 11, 11, 1, 0).toISOString(), morning)).toBe(0);
  });
});
