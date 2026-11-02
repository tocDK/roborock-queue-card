import { LitElement, html, css, CSSResultGroup, nothing } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import type { HomeAssistant } from 'custom-card-helpers';
import { RoborockQueueCardConfig, AvailableRoom, QueueStep } from '../types';
import { t } from '../localize';
import {
  ROOM_AREA,
  CONTEXT_ROOMS,
  FLOOR_PLAN_AREAS,
  freshnessClass,
  effectiveCadence,
  daysSince,
} from '../floor-plan-model';

/**
 * Plantegning (floor-plan) room picker — rooms laid out in the house's real
 * shape, coloured by freshness (days-since vs. cadence). Drop-in replacement
 * for rqc-room-grid in the Rengør view; emits the same `room-selected` event.
 */
@customElement('rqc-floor-plan-grid')
export class RqcFloorPlanGrid extends LitElement {
  @property({ attribute: false }) public hass!: HomeAssistant;
  @property({ attribute: false }) public config!: RoborockQueueCardConfig;
  @property({ type: Array }) public selectedRooms: string[] = [];
  @property({ type: Array }) public queueSteps: QueueStep[] = [];

  private _sensor() {
    return this.hass?.states[this.config?.queue_sensor];
  }
  private _availableRooms(): AvailableRoom[] {
    return (this._sensor()?.attributes?.available_rooms as AvailableRoom[]) || [];
  }
  private _lastCleaned(): Record<string, string> {
    return (this._sensor()?.attributes?.room_last_cleaned as Record<string, string>) || {};
  }
  private _cadence(): { global_days?: number; overrides?: Record<string, number> } | undefined {
    return this._sensor()?.attributes?.cadence as
      | { global_days?: number; overrides?: Record<string, number> }
      | undefined;
  }

  private _tap(room: string): void {
    this.dispatchEvent(
      new CustomEvent('room-selected', { detail: { room }, bubbles: true, composed: true })
    );
  }

  private _agoLabel(days: number | null): string {
    if (days === null) return t('floorplan.never');
    if (days <= 0) return t('rooms.today');
    if (days === 1) return t('rooms.yesterday');
    return t('rooms.ago_days').replace('{0}', String(days));
  }

  private _activeRoom(): string | undefined {
    return this.queueSteps.find((s) => s.status === 'in_progress')?.room;
  }
  private _isDone(room: string): boolean {
    return this.queueSteps.some((s) => s.room === room && s.status === 'completed');
  }

  private _roomCell(r: AvailableRoom, area?: string) {
    const now = new Date();
    const days = daysSince(this._lastCleaned()[r.name], now);
    const fresh = freshnessClass(days, effectiveCadence(r.name, this._cadence()));
    const selected = this.selectedRooms.includes(r.name);
    const cleaning = this._activeRoom() === r.name;
    const done = this._isDone(r.name);
    const pos = this.selectedRooms.indexOf(r.name) + 1;
    const badge = selected || cleaning || done;
    return html`
      <button
        class="room ${fresh} ${selected ? 'sel' : ''} ${cleaning ? 'cleaning' : ''} ${done ? 'done' : ''}"
        style=${area ? `grid-area:${area}` : ''}
        @click=${() => this._tap(r.name)}
        title=${r.name}
      >
        <span class="rn">${r.name}</span>
        <span class="rd">${this._agoLabel(days)}</span>
        ${badge
          ? html`<span class="chk">${cleaning ? '▶' : done ? '✓' : pos}</span>`
          : nothing}
      </button>
    `;
  }

  protected render() {
    if (!this.hass || !this.config) return nothing;
    const rooms = this._availableRooms();
    const inPlan = rooms.filter((r) => ROOM_AREA[r.name]);
    const other = rooms.filter((r) => !ROOM_AREA[r.name]);

    return html`
      <div class="planscroll">
        <div class="plan" style="grid-template-areas:${FLOOR_PLAN_AREAS}">
          ${inPlan.map((r) => this._roomCell(r, ROOM_AREA[r.name]))}
          ${Object.entries(CONTEXT_ROOMS).map(
            ([name, area]) => html`
              <div class="room ctx" style="grid-area:${area}">
                <span class="rn">${name}</span>
                <span class="rd">${t('floorplan.not_cleaned')}</span>
              </div>
            `
          )}
        </div>
      </div>
      ${other.length
        ? html`
            <div class="other">
              <div class="other-h">${t('floorplan.other_rooms')}</div>
              <div class="other-grid">${other.map((r) => this._roomCell(r))}</div>
            </div>
          `
        : nothing}
    `;
  }

  static get styles(): CSSResultGroup {
    return css`
      :host {
        display: block;
      }
      .planscroll {
        overflow-x: auto;
        padding-bottom: 4px;
      }
      .plan {
        display: grid;
        gap: 7px;
        min-width: 540px;
        grid-template-columns: repeat(6, 1fr);
        grid-auto-rows: minmax(54px, 1fr);
      }
      .room {
        position: relative;
        border-radius: 12px;
        padding: 10px 12px;
        cursor: pointer;
        min-height: 72px;
        border: 2px solid transparent;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        font: inherit;
        text-align: left;
        color: var(--primary-text-color);
        transition: transform 0.08s ease;
      }
      .room:active {
        transform: scale(0.98);
      }
      .room .rn {
        font-size: 12.5px;
        font-weight: 700;
        line-height: 1.2;
      }
      .room .rd {
        font-size: 11px;
        font-weight: 600;
        opacity: 0.85;
        color: var(--secondary-text-color);
      }
      .room.ok {
        background: color-mix(in srgb, var(--label-badge-green, #43a047) 14%, var(--card-background-color, #fff));
        border-color: color-mix(in srgb, var(--label-badge-green, #43a047) 25%, transparent);
      }
      .room.warn {
        background: color-mix(in srgb, var(--warning-color, #ff9800) 15%, var(--card-background-color, #fff));
        border-color: color-mix(in srgb, var(--warning-color, #ff9800) 28%, transparent);
      }
      .room.bad {
        background: color-mix(in srgb, var(--error-color, #f44336) 15%, var(--card-background-color, #fff));
        border-color: color-mix(in srgb, var(--error-color, #f44336) 32%, transparent);
      }
      .room.sel {
        outline: 2.5px solid var(--primary-color, #2196f3);
        outline-offset: 1px;
      }
      .room.done {
        opacity: 0.55;
      }
      .room.ctx {
        background: var(--secondary-background-color);
        border: 1px dashed var(--divider-color, rgba(0, 0, 0, 0.12));
        color: var(--secondary-text-color);
        cursor: default;
        align-items: center;
        justify-content: center;
        text-align: center;
      }
      .room.ctx:active {
        transform: none;
      }
      .chk {
        position: absolute;
        top: 7px;
        right: 7px;
        min-width: 20px;
        height: 20px;
        padding: 0 5px;
        border-radius: 10px;
        background: var(--primary-color, #2196f3);
        color: #fff;
        font-size: 12px;
        font-weight: 800;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .room.cleaning .chk {
        background: var(--label-badge-green, #43a047);
      }
      .room.done .chk {
        background: var(--label-badge-green, #43a047);
      }
      .other {
        margin-top: 12px;
      }
      .other-h {
        font-size: 11px;
        font-weight: 700;
        letter-spacing: 0.5px;
        color: var(--secondary-text-color);
        margin-bottom: 8px;
      }
      .other-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
        gap: 7px;
      }
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'rqc-floor-plan-grid': RqcFloorPlanGrid;
  }
}
