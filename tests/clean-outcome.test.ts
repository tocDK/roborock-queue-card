import { describe, it, expect } from 'vitest';
import { outcomeBadge } from '../src/clean-outcome';

describe('outcomeBadge', () => {
  it('test_undefined_attr_returns_null', () => {
    expect(outcomeBadge(undefined, 'Køkken')).toBeNull();
  });
  it('test_empty_attr_returns_null', () => {
    expect(outcomeBadge({}, 'Køkken')).toBeNull();
  });
  it('test_missing_room_returns_null', () => {
    expect(outcomeBadge({ Stue: { outcome: 'ok', ts: 'x' } }, 'Køkken')).toBeNull();
  });
  it('test_ok_badge', () => {
    expect(outcomeBadge({ Køkken: { outcome: 'ok', ts: 'x' } }, 'Køkken')).toEqual({
      icon: '✓',
      kind: 'ok',
    });
  });
  it('test_error_badge_with_detail', () => {
    expect(
      outcomeBadge({ Køkken: { outcome: 'error', detail: 'fejl: stuck', ts: 'x' } }, 'Køkken')
    ).toEqual({ icon: '⚠', kind: 'error', detail: 'fejl: stuck' });
  });
  it('test_error_badge_without_detail', () => {
    expect(outcomeBadge({ Køkken: { outcome: 'error', ts: 'x' } }, 'Køkken')).toEqual({
      icon: '⚠',
      kind: 'error',
    });
  });
  it('test_unknown_outcome_returns_null', () => {
    expect(outcomeBadge({ Køkken: { outcome: 'weird' as never, ts: 'x' } }, 'Køkken')).toBeNull();
  });
});
