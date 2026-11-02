import { LitElement, html, css, CSSResultGroup, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type { HomeAssistant } from 'custom-card-helpers';
import { setLanguage, t } from '../localize';
import { effectiveCadence, daysSince } from '../floor-plan-model';

interface RoomReminderConfig {
  type: string;
  queue_sensor: string;
  room: string;
  language?: string;
  navigate_path?: string;
  cadence_days?: number;
}

/**
 * A gentle "your room could use a clean" card for a child's own dashboard.
 * Renders nothing until the room is over its cadence; then a mild nudge with a
 * link to the vacuum card (it never starts the robot itself).
 */
@customElement('roborock-room-reminder')
export class RoborockRoomReminder extends LitElement {
  @property({ attribute: false }) public hass!: HomeAssistant;
  @state() private _config!: RoomReminderConfig;

  public setConfig(config: RoomReminderConfig): void {
    if (!config.queue_sensor) throw new Error('Please define a queue_sensor');
    if (!config.room) throw new Error('Please define a room');
    this._config = config;
  }

  public getCardSize(): number {
    return 1;
  }

  private _navigate(): void {
    const path = this._config.navigate_path ?? '/dashboard-vacum/rengor';
    history.pushState(null, '', path);
    this.dispatchEvent(
      new CustomEvent('location-changed', { bubbles: true, composed: true, detail: { replace: false } })
    );
  }

  protected render() {
    if (!this._config || !this.hass) return nothing;
    setLanguage(this._config.language ?? this.hass?.language ?? 'da');

    const sensor = this.hass.states[this._config.queue_sensor];
    // During a sensor outage (restart/reload) room_last_cleaned is empty, which
    // would otherwise show a false "never cleaned" nudge — stay quiet instead.
    if (!sensor || sensor.state === 'unavailable' || sensor.state === 'unknown') return nothing;
    const last = (sensor?.attributes?.room_last_cleaned as Record<string, string>) || {};
    const cadenceAttr = sensor?.attributes?.cadence as
      | { global_days?: number; overrides?: Record<string, number> }
      | undefined;

    const days = daysSince(last[this._config.room], new Date());
    const cadence = this._config.cadence_days ?? effectiveCadence(this._config.room, cadenceAttr);

    // Only nudge when actually over cadence (or never cleaned).
    if (days !== null && days < cadence) return nothing;

    return html`
      <ha-card>
        <div class="wrap">
          <ha-icon icon="mdi:robot-vacuum" class="icon"></ha-icon>
          <div class="text">
            <div class="title">${t('reminder.title')}</div>
            <div class="ago">
              ${days === null
                ? t('reminder.never')
                : t('reminder.ago').replace('{0}', String(days))}
            </div>
          </div>
          <button class="btn" @click=${this._navigate}>${t('reminder.button')}</button>
        </div>
      </ha-card>
    `;
  }

  static get styles(): CSSResultGroup {
    return css`
      :host {
        display: block;
      }
      ha-card {
        padding: 14px 16px;
        background: color-mix(in srgb, var(--warning-color, #ff9800) 10%, var(--card-background-color, #fff));
      }
      .wrap {
        display: flex;
        align-items: center;
        gap: 12px;
      }
      .icon {
        --mdc-icon-size: 32px;
        color: var(--warning-color, #ff9800);
        flex-shrink: 0;
      }
      .text {
        flex: 1;
        min-width: 0;
      }
      .title {
        font-size: 15px;
        font-weight: 700;
      }
      .ago {
        font-size: 13px;
        color: var(--secondary-text-color);
        margin-top: 2px;
      }
      .btn {
        border: none;
        border-radius: 10px;
        padding: 10px 16px;
        font-size: 14px;
        font-weight: 600;
        cursor: pointer;
        flex-shrink: 0;
        background: var(--warning-color, #ff9800);
        color: #fff;
      }
      .btn:active {
        transform: scale(0.97);
      }
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'roborock-room-reminder': RoborockRoomReminder;
  }
  interface Window {
    customCards?: any[];
  }
}

window.customCards = window.customCards || [];
window.customCards.push({
  type: 'roborock-room-reminder',
  name: 'Roborock Room Reminder',
  description: 'A gentle reminder when a room is over its cleaning cadence',
});
