import { LitElement, html, css, CSSResultGroup, nothing } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import type { HomeAssistant } from 'custom-card-helpers';
import {
  RoborockQueueCardConfig,
  AvailableRoom,
  RoomOutcome,
  RoomCounts,
  RoomReliability,
  RoomEstimate,
  MonthlyCounts,
  CountWindow,
} from '../types';
import { t } from '../localize';
import { outcomeBadge } from '../clean-outcome';
import { countsFor, reliabilityFor, estimateChips } from '../clean-log';
import './monthly-bars';
import {
  ROOM_AREA,
  CONTEXT_ROOMS,
  FLOOR_PLAN_AREAS,
  freshnessClass,
  effectiveCadence,
  daysSince,
} from '../floor-plan-model';

/**
 * Statistik view — honest about what data exists:
 *  ✓ KPIs from the robot's total sensors, freshness heatmap, last-cleaned +
 *    estimate table (from room_last_cleaned + room_history).
 *  ⚙ per-month / per-room frequency need long-term logging (a later phase).
 */
@customElement('rqc-stats-panel')
export class RqcStatsPanel extends LitElement {
  @property({ attribute: false }) public hass!: HomeAssistant;
  @property({ attribute: false }) public config!: RoborockQueueCardConfig;

  private _sensor() {
    return this.hass?.states[this.config?.queue_sensor];
  }
  private _lastCleaned(): Record<string, string> {
    return (this._sensor()?.attributes?.room_last_cleaned as Record<string, string>) || {};
  }
  private _lastOutcome(): Record<string, RoomOutcome> {
    return (this._sensor()?.attributes?.room_last_outcome as Record<string, RoomOutcome>) || {};
  }
  private _roomCounts(): RoomCounts {
    return (this._sensor()?.attributes?.room_counts as RoomCounts) || {};
  }
  private _roomReliability(): RoomReliability {
    return (this._sensor()?.attributes?.room_reliability as RoomReliability) || {};
  }
  private _roomEstimate(): RoomEstimate {
    return (this._sensor()?.attributes?.room_estimate as RoomEstimate) || {};
  }
  private _monthly(): MonthlyCounts {
    return (this._sensor()?.attributes?.monthly as MonthlyCounts) || {};
  }
  private _cadence(): { global_days?: number; overrides?: Record<string, number> } | undefined {
    return this._sensor()?.attributes?.cadence as
      | { global_days?: number; overrides?: Record<string, number> }
      | undefined;
  }
  private _roomHistory(): Record<string, Record<string, any>> {
    return (this._sensor()?.attributes?.room_history as Record<string, Record<string, any>>) || {};
  }
  private _availableRooms(): AvailableRoom[] {
    return (this._sensor()?.attributes?.available_rooms as AvailableRoom[]) || [];
  }

  private _stat(entityId: string): { value: string; unit: string } | null {
    const st = this.hass?.states[entityId];
    if (!st || st.state === 'unknown' || st.state === 'unavailable') return null;
    return { value: st.state, unit: (st.attributes?.unit_of_measurement as string) ?? '' };
  }

  private _agoLabel(days: number | null): string {
    if (days === null) return t('floorplan.never');
    if (days <= 0) return t('rooms.today');
    if (days === 1) return t('rooms.yesterday');
    return t('rooms.ago_days').replace('{0}', String(days));
  }

  private _estimateMinutes(room: string): number | null {
    const data = this._roomHistory()[room];
    if (!data) return null;
    let best = 0;
    for (const entry of Object.values(data) as any[]) {
      if (entry?.avg_duration_s && (entry.clean_count || 0) >= 3) {
        best = Math.max(best, entry.avg_duration_s);
      }
    }
    return best > 0 ? Math.round(best / 60) : null;
  }

  private _formatDuration(totalSeconds: number): string {
    const d = Math.floor(totalSeconds / 86400);
    const h = Math.floor((totalSeconds % 86400) / 3600);
    const m = Math.floor((totalSeconds % 3600) / 60);
    const s = Math.floor(totalSeconds % 60);
    const hourUnit = t('stats.hours_short'); // 't' (da) / 'h' (en)
    const parts: string[] = [];
    if (d) parts.push(`${d}d`);
    if (h) parts.push(`${h}${hourUnit}`);
    if (m) parts.push(`${m}m`);
    parts.push(`${s}s`);
    return parts.join(' ');
  }

  private _kpi(labelKey: string, entityId: string, isDuration = false) {
    const s = this._stat(entityId);
    let display = '–';
    if (s) {
      if (isDuration) {
        const secs = parseFloat(s.value);
        display = Number.isNaN(secs) ? s.value : this._formatDuration(secs);
      } else {
        display = `${s.value}${s.unit ? ' ' + s.unit : ''}`;
      }
    }
    return html`
      <div class="kpi">
        <div class="kpi-value">${display}</div>
        <div class="kpi-label">${t(labelKey)}</div>
        <span class="avail have">✓</span>
      </div>
    `;
  }

  private _heatmap() {
    const now = new Date();
    const last = this._lastCleaned();
    const outcome = this._lastOutcome();
    const cadence = this._cadence();
    const rooms = this._availableRooms().filter((r) => ROOM_AREA[r.name]);
    return html`
      <div class="planscroll">
        <div class="plan" style="grid-template-areas:${FLOOR_PLAN_AREAS}">
          ${rooms.map((r) => {
            const days = daysSince(last[r.name], now);
            const fresh = freshnessClass(days, effectiveCadence(r.name, cadence));
            const badge = outcomeBadge(outcome, r.name);
            return html`
              <div class="hroom ${fresh}" style="grid-area:${ROOM_AREA[r.name]}">
                <span class="hrn">${r.name}</span>
                <span class="hrd">${this._agoLabel(days)}</span>
                ${badge?.kind === 'error'
                  ? html`<span class="herr" title=${badge.detail || t('stats.outcome_error')}>⚠</span>`
                  : nothing}
              </div>
            `;
          })}
          ${Object.entries(CONTEXT_ROOMS).map(
            ([name, area]) => html`
              <div class="hroom ctx" style="grid-area:${area}">${name}</div>
            `
          )}
        </div>
      </div>
    `;
  }

  private _modeLabel(type: string): string {
    return t(`mode.${type}`) || type;
  }

  private _estimateCell(room: string) {
    const chips = estimateChips(this._roomEstimate(), room);
    if (chips.length > 0) {
      return html`<span class="echips"
        >${chips.map(
          (c) => html`<span class="echip">${this._modeLabel(c.type)} ~${c.minutes}</span>`
        )}</span
      >`;
    }
    const fallback = this._estimateMinutes(room);
    return fallback != null ? `~${fallback} min` : '–';
  }

  private _typeChips(byType: Record<string, CountWindow>) {
    return Object.entries(byType)
      .filter(([, w]) => w.d30 > 0)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([type, w]) => html`<span class="tchip">${this._modeLabel(type)} ${w.d30}</span>`);
  }

  private _frequencyTable() {
    const counts = this._roomCounts();
    const rel = this._roomReliability();
    const rows = this._availableRooms()
      .map((r) => ({ room: r.name, c: countsFor(counts, r.name), rel: reliabilityFor(rel, r.name) }))
      .filter((r) => r.c)
      .sort((a, b) => b.c!.total.d30 - a.c!.total.d30);
    if (rows.length === 0) {
      return html`<p class="note">${t('stats.freq_empty')}</p>`;
    }
    return html`
      <table class="stbl">
        <tbody>
          ${rows.map(
            (r) => html`
              <tr>
                <td class="r-name">${r.room}</td>
                <td class="freq-types">${this._typeChips(r.c!.byType)}</td>
                <td class="freq-n">${r.c!.total.today} / ${r.c!.total.d7} / ${r.c!.total.d30}</td>
                <td class="freq-rel">${r.rel ? `${r.rel.ok}/${r.rel.total}` : ''}</td>
              </tr>
            `
          )}
        </tbody>
      </table>
    `;
  }

  private _table() {
    const now = new Date();
    const last = this._lastCleaned();
    const outcome = this._lastOutcome();
    const rows = this._availableRooms()
      .map((r) => ({ room: r.name, days: daysSince(last[r.name], now) }))
      .sort((a, b) => (b.days ?? 1e9) - (a.days ?? 1e9));
    return html`
      <table class="stbl">
        <tbody>
          ${rows.map((row) => {
            const badge = outcomeBadge(outcome, row.room);
            const title = badge
              ? badge.kind === 'error'
                ? badge.detail || t('stats.outcome_error')
                : t('stats.outcome_ok')
              : '';
            return html`
              <tr>
                <td class="r-oc">
                  ${badge
                    ? html`<span class="oc ${badge.kind}" title=${title}>${badge.icon}</span>`
                    : ''}
                </td>
                <td class="r-name">${row.room}</td>
                <td class="r-ago">${this._agoLabel(row.days)}</td>
                <td class="r-est">${this._estimateCell(row.room)}</td>
              </tr>
            `;
          })}
        </tbody>
      </table>
    `;
  }

  protected render() {
    if (!this.hass || !this.config) return nothing;
    const countEntity = this.config.stats_total_count_entity ?? 'sensor.max_total_cleaning_count';
    const areaEntity = this.config.stats_total_area_entity ?? 'sensor.max_total_cleaning_area';
    const timeEntity = this.config.stats_total_time_entity ?? 'sensor.max_total_cleaning_time';

    return html`
      <div class="stats">
        <div class="kpi-row">
          ${this._kpi('stats.total_cleanings', countEntity)}
          ${this._kpi('stats.total_area', areaEntity)}
          ${this._kpi('stats.total_time', timeEntity, true)}
        </div>

        <h3>${t('stats.heatmap_title')}</h3>
        <p class="note">${t('stats.heatmap_note')}</p>
        ${this._heatmap()}

        <h3>${t('stats.table_title')}</h3>
        <p class="note">${t('stats.outcome_note')}</p>
        ${this._table()}

        <h3>${t('stats.per_month')}</h3>
        <rqc-monthly-bars
          .monthly=${this._monthly()}
          ?dark=${(this.hass as unknown as { themes?: { darkMode?: boolean } })?.themes?.darkMode ??
          false}
        ></rqc-monthly-bars>

        <h3>${t('stats.per_room_freq')}</h3>
        <p class="note">${t('stats.freq_note')}</p>
        ${this._frequencyTable()}

        <div class="legend">
          <span><span class="avail have">✓</span> ${t('stats.legend_available')}</span>
        </div>
      </div>
    `;
  }

  static get styles(): CSSResultGroup {
    return css`
      :host {
        display: block;
      }
      .stats {
        padding: 4px 4px 16px;
      }
      h3 {
        font-size: 14px;
        font-weight: 700;
        margin: 20px 0 4px;
      }
      .note {
        font-size: 12px;
        color: var(--secondary-text-color);
        margin: 0 0 10px;
      }
      .kpi-row {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
        gap: 10px;
      }
      .kpi {
        position: relative;
        background: var(--secondary-background-color);
        border-radius: 14px;
        padding: 16px;
      }
      .kpi-value {
        font-size: 22px;
        font-weight: 800;
      }
      .kpi-label {
        font-size: 12px;
        color: var(--secondary-text-color);
        margin-top: 2px;
      }
      .avail {
        font-size: 11px;
        font-weight: 700;
      }
      .avail.have {
        color: var(--label-badge-green, #43a047);
      }
      .avail.setup {
        color: var(--warning-color, #ff9800);
      }
      .kpi .avail {
        position: absolute;
        top: 10px;
        right: 12px;
      }
      .planscroll {
        overflow-x: auto;
      }
      .plan {
        display: grid;
        gap: 6px;
        min-width: 480px;
        grid-template-columns: repeat(6, 1fr);
        grid-auto-rows: minmax(46px, 1fr);
      }
      .hroom {
        position: relative;
        border-radius: 10px;
        padding: 8px 10px;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        border: 2px solid transparent;
      }
      .herr {
        position: absolute;
        top: 4px;
        right: 6px;
        font-size: 12px;
        line-height: 1;
        color: var(--warning-color, #ff9800);
      }
      .hrn {
        font-size: 11.5px;
        font-weight: 700;
        line-height: 1.15;
      }
      .hrd {
        font-size: 10.5px;
        font-weight: 600;
        color: var(--secondary-text-color);
      }
      .hroom.ok {
        background: color-mix(in srgb, var(--label-badge-green, #43a047) 14%, var(--card-background-color, #fff));
        border-color: color-mix(in srgb, var(--label-badge-green, #43a047) 25%, transparent);
      }
      .hroom.warn {
        background: color-mix(in srgb, var(--warning-color, #ff9800) 15%, var(--card-background-color, #fff));
        border-color: color-mix(in srgb, var(--warning-color, #ff9800) 28%, transparent);
      }
      .hroom.bad {
        background: color-mix(in srgb, var(--error-color, #f44336) 15%, var(--card-background-color, #fff));
        border-color: color-mix(in srgb, var(--error-color, #f44336) 32%, transparent);
      }
      .hroom.ctx {
        background: var(--secondary-background-color);
        border: 1px dashed var(--divider-color, rgba(0, 0, 0, 0.12));
        color: var(--secondary-text-color);
        align-items: center;
        justify-content: center;
        font-size: 11px;
      }
      .stbl {
        width: 100%;
        border-collapse: collapse;
        font-size: 13px;
      }
      .stbl td {
        padding: 8px 6px;
        border-bottom: 1px solid var(--divider-color, rgba(0, 0, 0, 0.06));
      }
      .r-name {
        font-weight: 600;
      }
      .r-ago {
        color: var(--secondary-text-color);
        text-align: right;
        white-space: nowrap;
      }
      .r-est {
        color: var(--primary-color, #2196f3);
        text-align: right;
        white-space: nowrap;
        width: 70px;
      }
      .r-oc {
        width: 20px;
        text-align: center;
        padding-right: 0;
      }
      .oc {
        font-size: 13px;
        font-weight: 800;
      }
      .oc.ok {
        color: var(--label-badge-green, #43a047);
      }
      .oc.error {
        color: var(--warning-color, #ff9800);
      }
      .echips,
      .freq-types {
        display: flex;
        flex-wrap: wrap;
        gap: 4px;
        justify-content: flex-end;
      }
      .freq-types {
        justify-content: flex-start;
      }
      .echip,
      .tchip {
        font-size: 10.5px;
        font-weight: 600;
        padding: 1px 6px;
        border-radius: 8px;
        background: var(--secondary-background-color);
        color: var(--secondary-text-color);
        white-space: nowrap;
      }
      .freq-n {
        text-align: right;
        white-space: nowrap;
        color: var(--secondary-text-color);
        font-variant-numeric: tabular-nums;
      }
      .freq-rel {
        text-align: right;
        white-space: nowrap;
        color: var(--primary-color, #2196f3);
        width: 48px;
        font-variant-numeric: tabular-nums;
      }
      .legend {
        display: flex;
        gap: 18px;
        margin-top: 18px;
        font-size: 12px;
        color: var(--secondary-text-color);
      }
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'rqc-stats-panel': RqcStatsPanel;
  }
}
