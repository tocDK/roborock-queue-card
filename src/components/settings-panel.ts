import { LitElement, html, css, CSSResultGroup, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type { HomeAssistant } from 'custom-card-helpers';
import { RoborockQueueCardConfig, AvailableRoom } from '../types';
import { t } from '../localize';
import { resolveRoomCadence } from '../floor-plan-model';

const MIN_DAYS = 1;
const MAX_DAYS = 90;
const GLOBAL_KEY = '__global__';

/**
 * Settings view — lets the user change the cleaning cadence goal (how many days
 * between cleans) globally and per room. Writes go to the roborock_mcp cadence
 * store via set_cadence / set_room_cadence; the sensor's `cadence` attribute is
 * the source of truth. Changes are shown optimistically and reconciled when the
 * attribute updates.
 */
@customElement('rqc-settings-panel')
export class RqcSettingsPanel extends LitElement {
  @property({ attribute: false }) public hass!: HomeAssistant;
  @property({ attribute: false }) public config!: RoborockQueueCardConfig;

  // Optimistic in-flight values keyed by GLOBAL_KEY or room name.
  @state() private _pending: Record<string, number> = {};

  private _sensor() {
    return this.hass?.states[this.config?.queue_sensor];
  }
  private _cadence(): { global_days?: number; overrides?: Record<string, number> } | undefined {
    return this._sensor()?.attributes?.cadence as
      | { global_days?: number; overrides?: Record<string, number> }
      | undefined;
  }
  private _availableRooms(): AvailableRoom[] {
    return (this._sensor()?.attributes?.available_rooms as AvailableRoom[]) || [];
  }

  private _globalDays(): number {
    return this._pending[GLOBAL_KEY] ?? this._cadence()?.global_days ?? 7;
  }

  private _clamp(n: number): number {
    return Math.max(MIN_DAYS, Math.min(MAX_DAYS, n));
  }

  // Drop optimistic entries once the live attribute has caught up.
  protected willUpdate(): void {
    const cadence = this._cadence();
    if (!cadence) return;
    for (const key of Object.keys(this._pending)) {
      const live = key === GLOBAL_KEY ? cadence.global_days : cadence.overrides?.[key];
      if (live === this._pending[key]) {
        const next = { ...this._pending };
        delete next[key];
        this._pending = next;
      }
    }
  }

  private async _setGlobal(days: number): Promise<void> {
    const v = this._clamp(days);
    this._pending = { ...this._pending, [GLOBAL_KEY]: v };
    await this.hass.callService('roborock_mcp', 'set_cadence', { global_days: v });
  }

  private async _setRoom(room: string, days: number): Promise<void> {
    const v = this._clamp(days);
    this._pending = { ...this._pending, [room]: v };
    await this.hass.callService('roborock_mcp', 'set_room_cadence', { room, days: v });
  }

  private async _resetRoom(room: string): Promise<void> {
    // Clearing the override: show the global value optimistically.
    this._pending = { ...this._pending, [room]: this._globalDays() };
    await this.hass.callService('roborock_mcp', 'set_room_cadence', { room, days: null });
  }

  private _stepper(value: number, onChange: (next: number) => void, atDefault: boolean) {
    return html`
      <div class="stepper">
        <button
          class="step"
          ?disabled=${value <= MIN_DAYS}
          @click=${() => onChange(value - 1)}
          aria-label="-1"
        >
          <ha-icon icon="mdi:minus"></ha-icon>
        </button>
        <span class="step-val ${atDefault ? 'inherited' : 'custom'}">${value} d</span>
        <button
          class="step"
          ?disabled=${value >= MAX_DAYS}
          @click=${() => onChange(value + 1)}
          aria-label="+1"
        >
          <ha-icon icon="mdi:plus"></ha-icon>
        </button>
      </div>
    `;
  }

  protected render() {
    if (!this.hass || !this.config) return nothing;
    const cadence = this._cadence();
    const globalDays = this._globalDays();
    const rooms = [...this._availableRooms()].sort((a, b) =>
      a.name.localeCompare(b.name, 'da')
    );

    return html`
      <div class="settings-section">
        <div class="settings-header">
          <h3>
            <ha-icon icon="mdi:cog" style="--mdc-icon-size: 18px;"></ha-icon>
            ${t('settings.title')}
          </h3>
        </div>

        <div class="settings-body">
          <div class="sub-title">${t('settings.cadence_title')}</div>
          <p class="note">${t('settings.cadence_desc')}</p>

          <!-- Global default -->
          <div class="row card global-row">
            <div class="row-label">
              <ha-icon icon="mdi:home-group" style="--mdc-icon-size: 18px;"></ha-icon>
              <span>${t('settings.all_rooms')}</span>
            </div>
            ${this._stepper(globalDays, (n) => this._setGlobal(n), true)}
          </div>

          <!-- Per-room overrides -->
          ${rooms.length === 0
            ? html`<p class="note">${t('settings.no_rooms')}</p>`
            : html`
                <div class="rooms-grid">
                  ${rooms.map((r) => {
                    const { days, isOverride } = resolveRoomCadence(r.name, cadence);
                    const shown = this._pending[r.name] ?? days;
                    const overridden = isOverride || this._pending[r.name] != null;
                    return html`
                      <div class="row card ${overridden ? 'is-override' : ''}">
                        <div class="row-label">
                          <span>${r.name}</span>
                          ${overridden
                            ? html`<span class="tag">${t('settings.custom')}</span>`
                            : nothing}
                        </div>
                        <div class="row-controls">
                          ${overridden
                            ? html`
                                <button
                                  class="reset-btn"
                                  @click=${() => this._resetRoom(r.name)}
                                  title=${t('settings.reset_to_default')}
                                >
                                  <ha-icon icon="mdi:backup-restore"></ha-icon>
                                </button>
                              `
                            : nothing}
                          ${this._stepper(
                            shown,
                            (n) => this._setRoom(r.name, n),
                            !overridden
                          )}
                        </div>
                      </div>
                    `;
                  })}
                </div>
              `}
        </div>
      </div>
    `;
  }

  static get styles(): CSSResultGroup {
    return css`
      :host {
        display: block;
      }
      .settings-section {
        border-top: 1px solid var(--divider-color, rgba(0, 0, 0, 0.08));
      }
      .settings-header {
        padding: 14px 20px;
        min-height: 48px;
        display: flex;
        align-items: center;
      }
      .settings-header h3 {
        font-size: 14px;
        font-weight: 600;
        margin: 0;
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .settings-body {
        padding: 0 20px 16px;
      }
      .sub-title {
        font-size: 13px;
        font-weight: 700;
        margin-bottom: 2px;
      }
      .note {
        font-size: 12px;
        color: var(--secondary-text-color);
        margin: 0 0 12px;
      }
      .rooms-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
        gap: 12px;
        margin-top: 12px;
      }
      .row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        min-height: 44px;
      }
      .row.card {
        background: var(--secondary-background-color);
        border-radius: 14px;
        padding: 10px 14px;
        box-sizing: border-box;
      }
      .global-row {
        font-weight: 700;
      }
      .row.is-override {
        box-shadow: inset 0 0 0 1.5px
          color-mix(in srgb, var(--primary-color, #2196f3) 45%, transparent);
      }
      .row-label {
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: 13px;
        min-width: 0;
      }
      .row-label span {
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .tag {
        flex-shrink: 0;
        font-size: 10px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.4px;
        color: var(--primary-color, #2196f3);
        background: color-mix(in srgb, var(--primary-color, #2196f3) 14%, transparent);
        padding: 2px 6px;
        border-radius: 6px;
      }
      .row-controls {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
      }
      .divider {
        height: 1px;
        background: var(--divider-color, rgba(0, 0, 0, 0.08));
        margin: 10px 0;
      }
      .stepper {
        display: flex;
        align-items: center;
        gap: 4px;
      }
      .step {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 34px;
        height: 34px;
        border-radius: 8px;
        border: 1px solid var(--divider-color, rgba(0, 0, 0, 0.14));
        background: var(--card-background-color, #fff);
        color: var(--primary-text-color);
        cursor: pointer;
        --mdc-icon-size: 18px;
        transition: background 0.15s, transform 0.1s;
      }
      .step:hover:not(:disabled) {
        background: var(--secondary-background-color);
      }
      .step:active:not(:disabled) {
        transform: scale(0.92);
      }
      .step:disabled {
        opacity: 0.35;
        cursor: default;
      }
      .step-val {
        min-width: 46px;
        text-align: center;
        font-size: 14px;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
      }
      .step-val.custom {
        color: var(--primary-color, #2196f3);
      }
      .step-val.inherited {
        color: var(--secondary-text-color);
      }
      .reset-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 30px;
        height: 30px;
        border-radius: 8px;
        border: none;
        background: transparent;
        color: var(--secondary-text-color);
        cursor: pointer;
        --mdc-icon-size: 18px;
        transition: color 0.15s, background 0.15s;
      }
      .reset-btn:hover {
        color: var(--primary-color, #2196f3);
        background: var(--secondary-background-color);
      }
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'rqc-settings-panel': RqcSettingsPanel;
  }
}
