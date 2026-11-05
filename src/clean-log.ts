import type { CountWindow, RoomCounts, RoomReliability, RoomEstimate } from './types';

export interface RoomCountSummary {
  total: CountWindow;
  byType: Record<string, CountWindow>;
}

/** Split a room's counts into its combined _total and the per-type windows. */
export function countsFor(attr: RoomCounts | undefined, room: string): RoomCountSummary | null {
  const r = attr?.[room];
  if (!r || Object.keys(r).length === 0) return null;
  const total = r['_total'] ?? { today: 0, d7: 0, d30: 0 };
  const byType: Record<string, CountWindow> = {};
  for (const [type, v] of Object.entries(r)) {
    if (type !== '_total') byType[type] = v;
  }
  return { total, byType };
}

/** Combined reliability (ok/total) for a room, or null when there is nothing yet. */
export function reliabilityFor(
  attr: RoomReliability | undefined,
  room: string
): { ok: number; total: number } | null {
  const r = attr?.[room]?.['_total'];
  if (!r || r.total === 0) return null;
  return r;
}

/** Per-type time estimates (minutes), sorted by type; empty when none. */
export function estimateChips(
  attr: RoomEstimate | undefined,
  room: string
): Array<{ type: string; minutes: number }> {
  const r = attr?.[room];
  if (!r) return [];
  return Object.entries(r)
    .map(([type, secs]) => ({ type, minutes: Math.round(secs / 60) }))
    .sort((a, b) => a.type.localeCompare(b.type));
}
