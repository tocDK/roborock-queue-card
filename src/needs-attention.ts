/**
 * Pure ranking logic for the kiosk "Trænger" (needs-attention) list.
 * No Lit / DOM dependency — unit-tested in isolation.
 */

export interface NeedsAttentionRoom {
  room: string;
  lastCleaned: string;
  days: number;
}

const MS_PER_DAY = 86_400_000;

/** Per-room cleaning cadence, as exposed on the sensor's `cadence` attribute. */
export interface CadenceAttr {
  global_days?: number;
  overrides?: Record<string, number>;
}

/**
 * Rank rooms by how long since they were last cleaned.
 * Each room's threshold is its own cadence: per-room override, else the global
 * goal, else `thresholdDays`. Skips unparseable timestamps, keeps rooms at or
 * over their threshold, sorts worst (most days) first, and caps at `limit`.
 */
export function computeNeedsAttention(
  roomLastCleaned: Record<string, string>,
  now: Date,
  opts: { thresholdDays: number; limit: number; cadence?: CadenceAttr },
): NeedsAttentionRoom[] {
  const rows: NeedsAttentionRoom[] = [];
  for (const [room, lastCleaned] of Object.entries(roomLastCleaned)) {
    const parsed = new Date(lastCleaned);
    if (Number.isNaN(parsed.getTime())) continue;
    const days = Math.floor((now.getTime() - parsed.getTime()) / MS_PER_DAY);
    const threshold =
      opts.cadence?.overrides?.[room] ?? opts.cadence?.global_days ?? opts.thresholdDays;
    if (days < threshold) continue;
    rows.push({ room, lastCleaned, days });
  }
  rows.sort((a, b) => (b.days - a.days) || a.room.localeCompare(b.room));
  return rows.slice(0, opts.limit);
}

/** Format a whole-day age using the card's existing localize keys. */
export function daysSinceLabel(
  days: number,
  t: (key: string, ...args: (string | number)[]) => string,
): string {
  if (days <= 0) return t('rooms.today');
  if (days === 1) return t('rooms.yesterday');
  return t('rooms.ago_days', days);
}
