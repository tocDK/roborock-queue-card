import type { RoomOutcome } from './types';

export interface OutcomeBadge {
  icon: '✓' | '⚠';
  kind: 'ok' | 'error';
  detail?: string;
}

/**
 * Map the sensor's room_last_outcome attribute to a per-room badge.
 * Returns null when there is no (valid) outcome for the room, so the
 * stats view renders nothing — robust to a sensor outage (empty attr).
 */
export function outcomeBadge(
  attr: Record<string, RoomOutcome> | undefined,
  room: string
): OutcomeBadge | null {
  const oc = attr?.[room];
  if (!oc || (oc.outcome !== 'ok' && oc.outcome !== 'error')) return null;
  if (oc.outcome === 'ok') return { icon: '✓', kind: 'ok' };
  const badge: OutcomeBadge = { icon: '⚠', kind: 'error' };
  if (oc.detail) badge.detail = oc.detail;
  return badge;
}
