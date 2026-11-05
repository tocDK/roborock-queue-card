import type { MonthlyCounts } from './types';

/** Fixed categorical order (matches the validated palette slots 1-4). */
export const MONTHLY_TYPE_ORDER = ['vacuum', 'mop', 'combo', 'deep'];

export interface MonthlySeries {
  months: string[];
  byType: Record<string, number[]>;
}

/**
 * Turn the sensor's monthly attribute into sorted month keys and one
 * zero-filled count row per present type (fixed order; absent types omitted).
 */
export function monthlySeries(attr: MonthlyCounts | undefined): MonthlySeries {
  const months = Object.keys(attr ?? {}).sort();
  const byType: Record<string, number[]> = {};
  for (const type of MONTHLY_TYPE_ORDER) {
    const row = months.map((m) => attr![m]?.[type] ?? 0);
    if (row.some((n) => n > 0)) byType[type] = row;
  }
  return { months, byType };
}
