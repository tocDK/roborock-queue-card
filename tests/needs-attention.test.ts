import { describe, it, expect } from 'vitest';
import { computeNeedsAttention, daysSinceLabel } from '../src/needs-attention';

const NOW = new Date('2026-11-02T12:00:00+01:00');
const iso = (d: string) => new Date(d).toISOString();

describe('computeNeedsAttention', () => {
  it('test_ranks_worst_first', () => {
    const out = computeNeedsAttention(
      { A: iso('2026-10-20T12:00:00+01:00'), B: iso('2026-10-10T12:00:00+01:00') },
      NOW, { thresholdDays: 7, limit: 5 });
    expect(out.map(r => r.room)).toEqual(['B', 'A']); // B older → first
  });
  it('test_filters_below_threshold', () => {
    const out = computeNeedsAttention(
      { Fresh: iso('2026-11-01T12:00:00+01:00'), Old: iso('2026-10-01T12:00:00+01:00') },
      NOW, { thresholdDays: 7, limit: 5 });
    expect(out.map(r => r.room)).toEqual(['Old']);
  });
  it('test_caps_at_limit', () => {
    const input: Record<string, string> = {};
    for (let i = 0; i < 10; i++) input['R' + i] = iso('2026-09-0' + (i % 9 + 1) + 'T12:00:00+01:00');
    expect(computeNeedsAttention(input, NOW, { thresholdDays: 7, limit: 3 })).toHaveLength(3);
  });
  it('test_skips_invalid_timestamp', () => {
    const out = computeNeedsAttention(
      { Good: iso('2026-10-01T12:00:00+01:00'), Bad: 'not-a-date' },
      NOW, { thresholdDays: 7, limit: 5 });
    expect(out.map(r => r.room)).toEqual(['Good']);
  });
  it('test_empty_input_returns_empty', () => {
    expect(computeNeedsAttention({}, NOW, { thresholdDays: 7, limit: 5 })).toEqual([]);
  });
  it('test_respects_per_room_override', () => {
    // Both cleaned 8 days ago. Depot override 21 → not due; Køkken default 7 → due.
    const out = computeNeedsAttention(
      { Depot: iso('2026-10-25T12:00:00+01:00'), 'Køkken': iso('2026-10-25T12:00:00+01:00') },
      NOW, { thresholdDays: 7, limit: 5, cadence: { overrides: { Depot: 21 } } });
    expect(out.map(r => r.room)).toEqual(['Køkken']);
  });
  it('test_respects_global_cadence', () => {
    // 8 days since, global goal 14 → nothing flagged.
    const out = computeNeedsAttention(
      { A: iso('2026-10-25T12:00:00+01:00') },
      NOW, { thresholdDays: 7, limit: 5, cadence: { global_days: 14 } });
    expect(out).toEqual([]);
  });
  it('test_override_below_default_flags_sooner', () => {
    // 4 days since; default 7 not due, override 3 → due.
    const out = computeNeedsAttention(
      { B: iso('2026-10-29T12:00:00+01:00') },
      NOW, { thresholdDays: 7, limit: 5, cadence: { overrides: { B: 3 } } });
    expect(out.map(r => r.room)).toEqual(['B']);
  });
});

describe('daysSinceLabel', () => {
  const t = (k: string, ...a: (string | number)[]) =>
    k === 'rooms.ago_days' ? `${a[0]}d siden` : k === 'rooms.yesterday' ? 'I går' : 'I dag';
  it('test_days_since_boundaries', () => {
    expect(daysSinceLabel(0, t)).toBe('I dag');
    expect(daysSinceLabel(1, t)).toBe('I går');
    expect(daysSinceLabel(5, t)).toBe('5d siden');
  });
});
