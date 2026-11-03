import { LitElement, html, css, CSSResultGroup, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type { HomeAssistant } from 'custom-card-helpers';
import { RoborockQueueCardConfig } from '../types';
import { t } from '../localize';

interface ConsumableItem {
  labelKey: string;
  sensorSuffix: string;
  resetSuffix: string | null;
  maxHours: number;
}

const CONSUMABLES: ConsumableItem[] = [
  { labelKey: 'maintenance.main_brush', sensorSuffix: 'main_brush_time_left', resetSuffix: 'reset_main_brush_consumable', maxHours: 300 },
  { labelKey: 'maintenance.side_brush', sensorSuffix: 'side_brush_time_left', resetSuffix: 'reset_side_brush_consumable', maxHours: 300 },
  { labelKey: 'maintenance.filter', sensorSuffix: 'filter_time_left', resetSuffix: 'reset_air_filter_consumable', maxHours: 300 },
  { labelKey: 'maintenance.sensors', sensorSuffix: 'sensor_time_left', resetSuffix: 'reset_sensor_consumable', maxHours: 300 },
  { labelKey: 'maintenance.dock_strainer', sensorSuffix: 'dock_strainer_time_left', resetSuffix: null, maxHours: 300 },
];

interface StatusIndicator {
  labelKey: string;
  entitySuffix: string;
  domain: string;
  warnWhenOn?: boolean;
}

const STATUS_INDICATORS: StatusIndicator[] = [
  { labelKey: 'maintenance.mop_attached', entitySuffix: 'mop_attached', domain: 'binary_sensor' },
  { labelKey: 'maintenance.water_shortage', entitySuffix: 'water_shortage', domain: 'binary_sensor', warnWhenOn: true },
  { labelKey: 'maintenance.dirty_water', entitySuffix: 'dock_dirty_water_box', domain: 'binary_sensor', warnWhenOn: true },
  { labelKey: 'maintenance.clean_water', entitySuffix: 'dock_clean_water_box', domain: 'binary_sensor' },
];

@customElement('rqc-maintenance-panel')
export class RqcMaintenancePanel extends LitElement {
  @property({ attribute: false }) public hass!: HomeAssistant;
  @property({ attribute: false }) public config!: RoborockQueueCardConfig;
  @property({ type: Boolean }) public startExpanded: boolean = false;
  @state() private _expanded: boolean = false;

  private _getDeviceName(): string {
    return this.config.entity.replace('vacuum.', '');
  }

  private _getEntityState(entityId: string): string | undefined {
    return this.hass.states[entityId]?.state;
  }

  private _toggleExpanded(): void {
    if (this.startExpanded) return; // static in dedicated view — no toggle
    this._expanded = !this._expanded;
  }

  private _getConsumableHoursLeft(sensorSuffix: string): number | null {
    const name = this._getDeviceName();
    const entityId = `sensor.${name}_${sensorSuffix}`;
    const stateObj = this.hass.states[entityId];
    if (!stateObj || stateObj.state === 'unavailable' || stateObj.state === 'unknown') return null;
    const val = parseFloat(stateObj.state);
    if (isNaN(val)) return null;
    // Convert based on unit — most sensors report seconds, dock_strainer reports hours
    const unit = stateObj.attributes?.unit_of_measurement || '';
    if (unit === 's') return val / 3600;
    return val; // already in hours
  }

  private _getBarColor(pct: number): string {
    if (pct > 50) return 'green';
    if (pct > 20) return 'yellow';
    return 'red';
  }

  private async _handleReset(resetSuffix: string): Promise<void> {
    const name = this._getDeviceName();
    await this.hass.callService('button', 'press', {
      entity_id: `button.${name}_${resetSuffix}`,
    });
  }

  private _getIndicatorState(indicator: StatusIndicator): boolean {
    const name = this._getDeviceName();
    return this._getEntityState(`${indicator.domain}.${name}_${indicator.entitySuffix}`) === 'on';
  }

  private _getStatValue(sensorSuffix: string): string {
    const name = this._getDeviceName();
    const val = this._getEntityState(`sensor.${name}_${sensorSuffix}`);
    return val ?? '-';
  }

  // --- Dock diagnostic helpers ---

  private _getDockCleanWaterOk(): boolean | null {
    const name = this._getDeviceName();
    const val = this._getEntityState(`binary_sensor.${name}_dock_clean_water_box`);
    if (val === undefined || val === 'unavailable' || val === 'unknown') return null;
    return val === 'on';
  }

  private _getDockDirtyWaterOk(): boolean | null {
    const name = this._getDeviceName();
    const val = this._getEntityState(`binary_sensor.${name}_dock_dirty_water_box`);
    if (val === undefined || val === 'unavailable' || val === 'unknown') return null;
    // on = problem (dirty water box full/issue), off = ok
    return val === 'on';
  }

  private _getDockError(): string | null {
    const name = this._getDeviceName();
    const val = this._getEntityState(`sensor.${name}_dock_dock_error`);
    if (val === undefined || val === 'unavailable' || val === 'unknown') return null;
    return val;
  }

  private _getMopDrying(): boolean | null {
    const name = this._getDeviceName();
    const val = this._getEntityState(`binary_sensor.${name}_dock_mop_drying`);
    if (val === undefined || val === 'unavailable' || val === 'unknown') return null;
    return val === 'on';
  }

  private _getMopDryingTime(): number | null {
    const name = this._getDeviceName();
    const val = this._getEntityState(`sensor.${name}_dock_mop_drying_remaining_time`);
    if (val === undefined || val === 'unavailable' || val === 'unknown') return null;
    const num = parseFloat(val);
    if (isNaN(num)) return null;
    return num;
  }

  private _getDockStrainerHours(): number | null {
    const name = this._getDeviceName();
    const val = this._getEntityState(`sensor.${name}_dock_strainer_time_left`);
    if (val === undefined || val === 'unavailable' || val === 'unknown') return null;
    const num = parseFloat(val);
    if (isNaN(num)) return null;
    return num;
  }

  protected render() {
    if (!this.hass || !this.config) return nothing;

    // In a dedicated view the panel is always open (no accordion); elsewhere it
    // stays a collapsible section.
    const open = this.startExpanded || this._expanded;

    return html`
      <div class="maintenance-section">
        <div
          class="maintenance-header ${this.startExpanded ? 'static' : ''}"
          @click=${this._toggleExpanded}
        >
          <h3>
            <ha-icon icon="mdi:wrench" style="--mdc-icon-size: 18px;"></ha-icon>
            ${t('maintenance.title')}
          </h3>
          ${this.startExpanded
            ? nothing
            : html`
                <ha-icon
                  .icon=${this._expanded ? 'mdi:chevron-up' : 'mdi:chevron-down'}
                  style="--mdc-icon-size: 18px; color: var(--secondary-text-color);"
                ></ha-icon>
              `}
        </div>

        ${open
          ? html`
              <div class="maintenance-body">
                <div class="mgrid">
                  <!-- Consumables (one card each) -->
                  ${(CONSUMABLES || []).map((c) => this._renderConsumable(c))}

                  <!-- Status indicators -->
                  ${this._renderStatusCard()}

                  <!-- Dock diagnostics -->
                  ${this._renderDockSection()}
                </div>

                <!-- Stats -->
                <div class="stats-grid">
                  <div class="stat">
                    <div class="stat-value">${this._getStatValue('total_cleaning_count')}</div>
                    <div class="stat-label">${t('maintenance.total_cleanings')}</div>
                  </div>
                  <div class="stat">
                    <div class="stat-value">${this._formatArea(this._getStatValue('total_cleaning_area'))}</div>
                    <div class="stat-label">${t('maintenance.total_area')}</div>
                  </div>
                  <div class="stat">
                    <div class="stat-value">${this._formatTime(this._getStatValue('total_cleaning_time'))}</div>
                    <div class="stat-label">${t('maintenance.total_time')}</div>
                  </div>
                </div>
              </div>
            `
          : nothing}
      </div>
    `;
  }

  private _renderDockSection() {
    const cleanWater = this._getDockCleanWaterOk();
    const dirtyWater = this._getDockDirtyWaterOk();
    const dockError = this._getDockError();
    const mopDrying = this._getMopDrying();
    const mopDryingTime = this._getMopDryingTime();
    const strainerHours = this._getDockStrainerHours();

    // If all entities are unavailable, skip the section
    if (cleanWater === null && dirtyWater === null && dockError === null && mopDrying === null && strainerHours === null) {
      return nothing;
    }

    const hasError = dockError !== null && dockError !== 'ok';
    const hasDirtyWaterProblem = dirtyWater === true;
    const hasCleanWaterProblem = cleanWater === false;

    return html`
      <div class="mcard dock-section">
        <div class="dock-header">
          <ha-icon icon="mdi:robot-vacuum-variant" style="--mdc-icon-size: 16px;"></ha-icon>
          <span>${t('dock.title')}</span>
        </div>
        <div class="dock-grid">
          ${cleanWater !== null
            ? html`
                <div class="dock-item">
                  <div class="dock-label">${t('dock.clean_water')}</div>
                  <div class="dock-value ${hasCleanWaterProblem ? 'dock-error' : 'dock-ok'}">
                    ${hasCleanWaterProblem ? t('dock.problem') : t('dock.ok')}
                  </div>
                </div>
              `
            : nothing}
          ${dirtyWater !== null
            ? html`
                <div class="dock-item">
                  <div class="dock-label">${t('dock.dirty_water')}</div>
                  <div class="dock-value ${hasDirtyWaterProblem ? 'dock-error' : 'dock-ok'}">
                    ${hasDirtyWaterProblem ? t('dock.problem') : t('dock.ok')}
                  </div>
                </div>
              `
            : nothing}
          ${dockError !== null
            ? html`
                <div class="dock-item">
                  <div class="dock-label">${t('dock.error')}</div>
                  <div class="dock-value ${hasError ? 'dock-error' : 'dock-ok'}">
                    ${hasError ? dockError : t('dock.ok')}
                  </div>
                </div>
              `
            : nothing}
          ${mopDrying !== null
            ? html`
                <div class="dock-item">
                  <div class="dock-label">${t('dock.mop_drying')}</div>
                  <div class="dock-value ${mopDrying ? 'dock-active' : 'dock-idle'}">
                    ${mopDrying ? t('dock.running') : t('dock.idle')}
                  </div>
                </div>
              `
            : nothing}
          ${mopDryingTime !== null && mopDrying
            ? html`
                <div class="dock-item">
                  <div class="dock-label">${t('dock.mop_drying_time')}</div>
                  <div class="dock-value dock-active">
                    ${Math.round(mopDryingTime / 60)} min
                  </div>
                </div>
              `
            : nothing}
          ${strainerHours !== null
            ? html`
                <div class="dock-item">
                  <div class="dock-label">${t('dock.strainer')}</div>
                  <div class="dock-value ${strainerHours < 0 ? 'dock-error' : strainerHours < 50 ? 'dock-warn' : 'dock-ok'}">
                    ${strainerHours < 0
                      ? `${Math.abs(Math.round(strainerHours))}h OVERSKREDET`
                      : `${Math.round(strainerHours)}h`}
                  </div>
                </div>
              `
            : nothing}
        </div>
      </div>
    `;
  }

  private _formatArea(val: string): string {
    if (val === '-') return val;
    const num = parseFloat(val);
    if (isNaN(num)) return val;
    return `${Math.round(num).toLocaleString('da-DK')} m\u00B2`;
  }

  private _formatTime(val: string): string {
    if (val === '-') return val;
    const num = parseInt(val, 10);
    if (isNaN(num)) return val;
    // total_cleaning_time is in seconds — convert to hours
    const hours = Math.round(num / 3600);
    return `${hours.toLocaleString('da-DK')} t`;
  }

  private _renderConsumable(consumable: ConsumableItem) {
    const hoursLeft = this._getConsumableHoursLeft(consumable.sensorSuffix);
    if (hoursLeft === null) return nothing;

    const pct = Math.max(0, Math.min(100, (hoursLeft / consumable.maxHours) * 100));
    const isOverdue = hoursLeft < 0;
    const barColor = isOverdue ? 'red' : this._getBarColor(pct);
    const barWidth = isOverdue ? 100 : pct;

    return html`
      <div class="mcard consumable-card">
        <div class="mcard-head">
          <span class="mcard-title">${t(consumable.labelKey)}</span>
          ${consumable.resetSuffix
            ? html`
                <button
                  class="reset-btn"
                  @click=${() => this._handleReset(consumable.resetSuffix!)}
                >
                  ${t('maintenance.reset')}
                </button>
              `
            : nothing}
        </div>
        <div class="consumable-bar">
          <div class="consumable-fill ${barColor}" style="width: ${barWidth}%"></div>
        </div>
        <div class="consumable-sub ${isOverdue ? 'overdue-text' : ''}">
          ${isOverdue
            ? `${Math.abs(Math.round(hoursLeft))}h — ${t('maintenance.overdue')}`
            : `${Math.round(hoursLeft)}h / ${consumable.maxHours}h`}
        </div>
      </div>
    `;
  }

  private _renderStatusCard() {
    return html`
      <div class="mcard">
        <div class="mcard-head">
          <span class="mcard-title">${t('maintenance.status')}</span>
        </div>
        <div class="indicators">
          ${(STATUS_INDICATORS || []).map((ind) => this._renderIndicator(ind))}
        </div>
      </div>
    `;
  }

  private _renderIndicator(indicator: StatusIndicator) {
    const isOn = this._getIndicatorState(indicator);
    const isWarning = indicator.warnWhenOn && isOn;

    return html`
      <div class="indicator">
        <div class="indicator-label">
          <div class="indicator-dot ${isWarning ? 'warn' : isOn ? 'on' : 'off'}"></div>
          <span>${t(indicator.labelKey)}</span>
        </div>
        <span class="indicator-value">${isOn ? t('common.on') : t('common.off')}</span>
      </div>
    `;
  }

  static get styles(): CSSResultGroup {
    return css`
      :host {
        display: block;
      }
      .maintenance-section {
        border-top: 1px solid var(--divider-color, rgba(0,0,0,0.08));
      }
      .maintenance-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 14px 20px;
        cursor: pointer;
        min-height: 48px;
        transition: background 0.15s;
      }
      .maintenance-header:hover {
        background: var(--secondary-background-color);
      }
      .maintenance-header.static {
        cursor: default;
      }
      .maintenance-header.static:hover {
        background: transparent;
      }
      .maintenance-header h3 {
        font-size: 14px;
        font-weight: 600;
        margin: 0;
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .maintenance-body {
        padding: 0 20px 16px;
      }
      .mgrid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
        gap: 12px;
        margin-bottom: 12px;
      }
      .mcard {
        background: var(--secondary-background-color);
        border-radius: 14px;
        padding: 14px 16px;
        box-sizing: border-box;
      }
      .mcard-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-bottom: 10px;
        min-height: 24px;
      }
      .mcard-title {
        font-size: 13px;
        font-weight: 700;
      }
      .consumable-sub {
        font-size: 12px;
        color: var(--secondary-text-color);
        font-variant-numeric: tabular-nums;
        margin-top: 6px;
      }
      .consumable-item {
        margin-bottom: 12px;
      }
      .consumable-item:last-of-type {
        margin-bottom: 0;
      }
      .consumable-row {
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .consumable-content {
        flex: 1;
      }
      .consumable-label {
        display: flex;
        justify-content: space-between;
        font-size: 12px;
        margin-bottom: 4px;
      }
      .consumable-label span:first-child {
        font-weight: 500;
      }
      .consumable-label span:last-child {
        color: var(--secondary-text-color);
      }
      .overdue-text {
        color: var(--error-color, #ef5350) !important;
      }
      .consumable-bar {
        height: 6px;
        background: var(--secondary-background-color);
        border-radius: 3px;
        overflow: hidden;
      }
      .consumable-fill {
        height: 100%;
        border-radius: 3px;
        transition: width 0.3s;
      }
      .consumable-fill.green {
        background: var(--label-badge-green, #43a047);
      }
      .consumable-fill.yellow {
        background: var(--label-badge-yellow, #fbc02d);
      }
      .consumable-fill.red {
        background: var(--error-color, #ef5350);
      }
      .overdue-warning {
        font-size: 12px;
        font-weight: 600;
        color: var(--error-color, #ef5350);
        padding: 4px 0;
      }
      .reset-btn {
        background: transparent;
        border: 1px solid var(--primary-color, #2196f3);
        color: var(--primary-color, #2196f3);
        font-size: 11px;
        font-weight: 600;
        padding: 4px 10px;
        border-radius: 6px;
        cursor: pointer;
        white-space: nowrap;
        transition: all 0.15s;
        min-height: 28px;
      }
      .reset-btn:hover {
        background: color-mix(in srgb, var(--primary-color, #2196f3) 12%, var(--card-background-color, #fff));
      }
      .reset-btn:active {
        transform: scale(0.95);
      }
      .divider {
        height: 1px;
        background: var(--divider-color, rgba(0,0,0,0.08));
        margin: 14px 0;
      }
      .indicators {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .indicator {
        display: flex;
        align-items: center;
        justify-content: space-between;
        font-size: 12px;
        font-weight: 500;
      }
      .indicator-label {
        display: flex;
        align-items: center;
        gap: 6px;
      }
      .indicator-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        flex-shrink: 0;
      }
      .indicator-dot.on {
        background: var(--label-badge-green, #43a047);
      }
      .indicator-dot.off {
        background: var(--secondary-text-color);
        opacity: 0.3;
      }
      .indicator-dot.warn {
        background: var(--error-color, #ef5350);
      }
      .indicator-value {
        font-size: 11px;
        color: var(--secondary-text-color);
      }
      .stats-grid {
        display: grid;
        grid-template-columns: 1fr 1fr 1fr;
        gap: 8px;
      }
      .stats-grid {
        gap: 12px;
      }
      .stat {
        text-align: center;
        padding: 16px 8px;
        background: var(--secondary-background-color);
        border-radius: 14px;
      }
      .stat-value {
        font-size: 20px;
        font-weight: 800;
        margin-bottom: 2px;
      }
      .stat-label {
        font-size: 10px;
        color: var(--secondary-text-color);
        font-weight: 500;
      }

      /* Dock diagnostics */
      .dock-section {
        margin: 0;
      }
      .dock-header {
        display: flex;
        align-items: center;
        gap: 6px;
        font-size: 12px;
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.5px;
        color: var(--secondary-text-color);
        margin-bottom: 10px;
      }
      .dock-grid {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .dock-item {
        display: flex;
        align-items: center;
        justify-content: space-between;
        font-size: 12px;
        font-weight: 500;
      }
      .dock-label {
        color: var(--primary-text-color);
      }
      .dock-value {
        font-size: 11px;
        font-weight: 600;
        padding: 2px 8px;
        border-radius: 4px;
      }
      .dock-ok {
        color: var(--label-badge-green, #43a047);
        background: rgba(67, 160, 71, 0.1);
      }
      .dock-warn {
        color: var(--label-badge-yellow, #f9a825);
        background: color-mix(in srgb, var(--label-badge-yellow, #f9a825) 12%, var(--card-background-color, #fff));
      }
      .dock-error {
        color: var(--error-color, #ef5350);
        background: color-mix(in srgb, var(--error-color, #ef5350) 12%, var(--card-background-color, #fff));
      }
      .dock-active {
        color: var(--primary-color, #2196f3);
        background: color-mix(in srgb, var(--primary-color, #2196f3) 12%, var(--card-background-color, #fff));
      }
      .dock-idle {
        color: var(--secondary-text-color);
        background: var(--secondary-background-color);
      }
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'rqc-maintenance-panel': RqcMaintenancePanel;
  }
}
