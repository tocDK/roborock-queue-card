/**
 * Pure model for the plantegning (floor-plan) room picker + heatmap.
 * Layout, room↔area map, and freshness logic — no Lit / DOM dependency.
 */

export type Freshness = 'ok' | 'warn' | 'bad';

/** HA room name → CSS grid-area id (the house's real layout, locked from the mock). */
export const ROOM_AREA: Record<string, string> = {
  'Tokes værelse': 'toke',
  'Idas værelse': 'ida',
  'Køkken': 'kokken',
  'Walk in': 'walkin',
  'Voksenbad': 'voksen',
  'Soveværelse': 'sove',
  'Entre': 'entre',
  'Depot': 'depot',
  'Børnebad': 'bornebad',
  'Kontor': 'kontor',
  'Multirum': 'multi',
  'Spise stue': 'spise',
  'Stue': 'stue',
};

/** Rooms shown for context but never cleaned (grey, non-selectable). */
export const CONTEXT_ROOMS: Record<string, string> = {
  'Garage': 'garage',
  'Terrasse': 'terrasse',
};

/** grid-template-areas for the floor plan (6 columns). */
export const FLOOR_PLAN_AREAS = [
  '"garage garage entre depot voksen sove"',
  '"garage garage kokken kokken walkin kontor"',
  '"toke bornebad kokken kokken walkin kontor"',
  '"toke multi spise spise stue stue"',
  '"ida multi spise spise stue stue"',
  '"ida multi terrasse terrasse stue stue"',
].join('\n');

const MS_PER_DAY = 86_400_000;

/** Whole days since an ISO timestamp, or null if missing/unparseable. */
export function daysSince(lastCleanedIso: string | undefined, now: Date): number | null {
  if (!lastCleanedIso) return null;
  const t = new Date(lastCleanedIso).getTime();
  if (Number.isNaN(t)) return null;
  // Calendar days in local time: cleaned last night counts as "yesterday"
  // even when less than 24 h have passed. Round absorbs DST 23/25 h days.
  const then = new Date(t);
  const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return Math.round((dayStart(now) - dayStart(then)) / MS_PER_DAY);
}

/** Effective cadence (days) for a room: per-room override, else global, else 7. */
export function effectiveCadence(
  room: string,
  cadenceAttr: { global_days?: number; overrides?: Record<string, number> } | undefined,
): number {
  return cadenceAttr?.overrides?.[room] ?? cadenceAttr?.global_days ?? 7;
}

/**
 * Resolve a room's cleaning cadence for the settings UI: the effective number
 * of days, plus whether it comes from a per-room override (vs. the global default).
 */
export function resolveRoomCadence(
  room: string,
  cadenceAttr: { global_days?: number; overrides?: Record<string, number> } | undefined,
): { days: number; isOverride: boolean } {
  const override = cadenceAttr?.overrides?.[room];
  return {
    days: override ?? cadenceAttr?.global_days ?? 7,
    isOverride: override != null,
  };
}

/** Freshness bucket from days-since vs. cadence. Never-cleaned (null) is worst. */
export function freshnessClass(days: number | null, cadence: number): Freshness {
  if (days === null) return 'bad';
  if (days >= cadence) return 'bad';
  if (days >= cadence / 2) return 'warn';
  return 'ok';
}
