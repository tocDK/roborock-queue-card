/**
 * Compact kiosk progress card for Roborock queue cleaning.
 * Shows only when queue is running. Hidden when idle.
 * Registered as custom:roborock-queue-progress
 */
import { LitElement, html, css, CSSResultGroup, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type { HomeAssistant } from 'custom-card-helpers';
import { RoborockQueueCardConfig, QueueStep, StepProgress, QueueProgress } from './types';
import { CARD_VERSION, getModeLabel, MODE_ICONS } from './const';
import { setLanguage, t } from './localize';
import { computeNeedsAttention, daysSinceLabel, NeedsAttentionRoom } from './needs-attention';

interface ProgressCardConfig {
  type: string;
  entity: string;
  queue_sensor: string;
  language?: string;
  needs_attention_days?: number;
  needs_attention_limit?: number;
  show?: 'both' | 'running' | 'needs';
}

@customElement('roborock-queue-progress')
export class RoborockQueueProgress extends LitElement {
  @property({ attribute: false }) public hass!: HomeAssistant;
  @state() private _config!: ProgressCardConfig;
  @state() private _starting = new Set<string>();

  public setConfig(config: ProgressCardConfig): void {
    if (!config.queue_sensor) {
      throw new Error('Please define a queue_sensor');
    }
    this._config = config;
  }

  public getCardSize(): number {
    return 3;
  }

  private _getQueueState(): string {
    const queueState = this.hass?.states[this._config?.queue_sensor];
    return queueState?.state ?? 'idle';
  }

  private _getSteps(): QueueStep[] {
    const queueState = this.hass?.states[this._config?.queue_sensor];
    return (queueState?.attributes?.steps as QueueStep[]) || [];
  }

  private _getProgress(): StepProgress | null {
    const queueState = this.hass?.states[this._config?.queue_sensor];
    return queueState?.attributes?.progress || null;
  }

  private _getQueueProgress(): QueueProgress | null {
    const queueState = this.hass?.states[this._config?.queue_sensor];
    return queueState?.attributes?.queue_progress || null;
  }

  private _isPaused(): boolean {
    return this._getQueueState() === 'paused';
  }

  private _getNeedsAttention(): NeedsAttentionRoom[] {
    const map = (this.hass?.states[this._config?.queue_sensor]?.attributes
      ?.room_last_cleaned as Record<string, string>) ?? {};
    return computeNeedsAttention(map, new Date(), {
      thresholdDays: this._config.needs_attention_days ?? 7,
      limit: this._config.needs_attention_limit ?? 5,
    });
  }

  private async _handleStartRoom(room: string): Promise<void> {
    if (this._starting.has(room)) return;
    this._starting = new Set(this._starting).add(room);
    try {
      await this.hass.callService('roborock_mcp', 'queue_start', {
        steps: [{ room, mode: 'vacuum' }],
      });
    } catch (_err) {
      // Start rejected (e.g. a queue is already running) — revert the row.
      const next = new Set(this._starting);
      next.delete(room);
      this._starting = next;
    }
  }

  protected updated(): void {
    // Clear optimistic "Starter…" once the start took effect: the room shows
    // up in the queue, or the queue is now running/paused.
    if (this._starting.size === 0) return;
    const running = this._isPaused() || this._getQueueState() === 'running';
    const queued = new Set(this._getSteps().map(s => s.room));
    const next = new Set(this._starting);
    let changed = false;
    for (const room of this._starting) {
      if (running || queued.has(room)) {
        next.delete(room);
        changed = true;
      }
    }
    if (changed) this._starting = next;
  }

  private _formatMinutes(seconds: number): string {
    return `${Math.round(seconds / 60)}`;
  }

  private async _handlePauseResume(): Promise<void> {
    if (this._isPaused()) {
      await this.hass.callService('roborock_mcp', 'queue_resume', {});
    } else {
      await this.hass.callService('roborock_mcp', 'queue_pause', {});
    }
  }

  protected render() {
    if (!this._config || !this.hass) return nothing;

    const lang = this._config.language ?? this.hass?.language ?? 'da';
    setLanguage(lang);

    const state = this._getQueueState();
    const show = this._config.show ?? 'both';
    const showRunning = show !== 'needs' && state !== 'idle';
    const showNeeds = show !== 'running';

    // Running-only card hides entirely when docked (its original behavior).
    if (!showRunning && !showNeeds) return nothing;

    const withHeader = show !== 'needs';

    return html`
      <ha-card>
        ${withHeader
          ? html`
              <div class="header">
                <span>${t('progress.header') || 'STØVSUGER'}</span>
                <span class="version">v${CARD_VERSION}</span>
              </div>
            `
          : nothing}
        ${showRunning ? this._renderRunning() : nothing}
        ${showNeeds ? this._renderNeedsAttention(!withHeader) : nothing}
      </ha-card>
    `;
  }

  private _renderRunning() {
    const steps = this._getSteps();
    const progress = this._getProgress();
    const queueProgress = this._getQueueProgress();
    const paused = this._isPaused();

    const totalSteps = steps.length;
    const completedSteps = steps.filter(s => s.status === 'completed').length;

    // Progress = elapsed / (elapsed + remaining)
    let progressPct: number;
    const elapsed = queueProgress?.total_elapsed_s || 0;
    const remaining = queueProgress?.estimated_remaining_s;
    if (remaining != null && (elapsed + remaining) > 0) {
      progressPct = Math.round((elapsed / (elapsed + remaining)) * 100);
    } else if (totalSteps > 0) {
      progressPct = Math.round((completedSteps / totalSteps) * 100);
    } else {
      progressPct = 0;
    }
    const clampedPct = Math.min(progressPct, 99);

    return html`
        <!-- Current step + progress -->
        ${(() => {
          const activeStep = progress
            ? { room: progress.step_room, mode: progress.step_mode }
            : steps.find(s => s.status === 'in_progress');
          return activeStep ? html`
            <div class="current-step">
              <div class="step-info">
                <ha-icon .icon=${MODE_ICONS[activeStep.mode] || 'mdi:robot-vacuum'} style="--mdc-icon-size: 20px;"></ha-icon>
                <span class="step-label">${activeStep.room} · ${getModeLabel(activeStep.mode)}</span>
              </div>
              <span class="step-pct">${clampedPct}%</span>
            </div>
          ` : html`
            <div class="current-step">
              <div class="step-info">
                <ha-icon icon="mdi:robot-vacuum" style="--mdc-icon-size: 20px;"></ha-icon>
                <span class="step-label">${paused ? t('status.paused') : t('status.cleaning')}</span>
              </div>
              <span class="step-pct">${clampedPct}%</span>
            </div>
          `;
        })()}

        <div class="progress-bar">
          <div class="progress-fill ${paused ? 'paused' : ''}" style="width: ${clampedPct}%"></div>
        </div>

        <!-- Stats rows -->
        <div class="stats">
          ${queueProgress?.battery_current != null ? html`
            <div class="stat-row">
              <ha-icon icon="mdi:battery" style="--mdc-icon-size: 18px;"></ha-icon>
              <span class="stat-label">${t('progress.battery')}</span>
              <span class="stat-value">${queueProgress.battery_current}%</span>
            </div>
          ` : nothing}

          ${queueProgress?.estimated_remaining_s != null ? html`
            <div class="stat-row">
              <ha-icon icon="mdi:clock-outline" style="--mdc-icon-size: 18px;"></ha-icon>
              <span class="stat-label">${t('progress.time_remaining') || 'Resterende'}</span>
              <span class="stat-value">~${this._formatMinutes(queueProgress.estimated_remaining_s)} min</span>
            </div>
          ` : nothing}

          <div class="stat-row">
            <ha-icon icon="mdi:format-list-checks" style="--mdc-icon-size: 18px;"></ha-icon>
            <span class="stat-label">${t('controls.step')}</span>
            <span class="stat-value">${completedSteps + 1} ${t('controls.of')} ${totalSteps}</span>
          </div>
        </div>

        <!-- Next in queue strip -->
        ${(() => {
          const pending = steps.filter(s => s.status === 'pending');
          if (pending.length === 0) return nothing;
          const next = pending[0];
          return html`
            <div class="next-strip">
              <span class="next-label">${t('queue.next')}</span>
              <ha-icon .icon=${MODE_ICONS[next.mode] || 'mdi:robot-vacuum'} style="--mdc-icon-size: 14px;"></ha-icon>
              <span class="next-room">${next.room} · ${getModeLabel(next.mode)}</span>
              ${pending.length > 1
                ? html`<span class="next-more">${t('queue.more_in_queue').replace('{0}', String(pending.length - 1))}</span>`
                : nothing}
            </div>
          `;
        })()}

        <!-- Pause/Resume button -->
        <button class="pause-btn ${paused ? 'paused' : ''}" @click=${this._handlePauseResume}>
          <ha-icon .icon=${paused ? 'mdi:play' : 'mdi:pause'} style="--mdc-icon-size: 18px;"></ha-icon>
          ${paused ? t('controls.resume') : t('controls.pause')}
        </button>
    `;
  }

  private _renderNeedsAttention(standalone = false) {
    const rooms = this._getNeedsAttention();
    const fmt = (key: string, ...args: (string | number)[]) =>
      t(key).replace('{0}', String(args[0] ?? ''));
    return html`
      <div class="needs-attention ${standalone ? 'standalone' : ''}">
        <div class="needs-header">${t('needs.title')}</div>
        ${rooms.length === 0
          ? html`<div class="needs-empty">${t('needs.all_clean')}</div>`
          : rooms.map(r => html`
              <div class="needs-row">
                <span class="needs-room">${r.room}</span>
                <span class="needs-ago">${daysSinceLabel(r.days, fmt)}</span>
                <button
                  class="needs-start"
                  ?disabled=${this._starting.has(r.room)}
                  @click=${() => this._handleStartRoom(r.room)}
                >
                  ${this._starting.has(r.room)
                    ? html`<ha-icon icon="mdi:loading" class="spin" style="--mdc-icon-size: 14px;"></ha-icon>${t('needs.starting')}`
                    : t('needs.start')}
                </button>
              </div>
            `)}
      </div>
    `;
  }

  static get styles(): CSSResultGroup {
    return css`
      :host {
        display: block;
      }
      ha-card {
        padding: 16px 20px;
      }
      .header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        font-size: 11px;
        font-weight: 700;
        letter-spacing: 0.5px;
        color: var(--secondary-text-color);
        margin-bottom: 12px;
      }
      .current-step {
        display: flex;
        justify-content: space-between;
        align-items: center;
        margin-bottom: 8px;
      }
      .step-info {
        display: flex;
        align-items: center;
        gap: 10px;
      }
      .step-label {
        font-size: 15px;
        font-weight: 600;
      }
      .step-pct {
        font-size: 15px;
        font-weight: 700;
        color: var(--primary-color, #2196f3);
      }
      .progress-bar {
        height: 8px;
        background: var(--secondary-background-color);
        border-radius: 4px;
        overflow: hidden;
        margin-bottom: 16px;
      }
      .progress-fill {
        height: 100%;
        background: linear-gradient(90deg, var(--primary-color, #2196f3), var(--label-badge-green, #43a047));
        border-radius: 4px;
        transition: width 1s ease;
      }
      .progress-fill.paused {
        background: var(--label-badge-yellow, #fbc02d);
      }
      .stats {
        display: flex;
        flex-direction: column;
        gap: 8px;
        margin-bottom: 14px;
      }
      .stat-row {
        display: flex;
        align-items: center;
        gap: 10px;
        font-size: 14px;
      }
      .stat-row ha-icon {
        color: var(--secondary-text-color);
        flex-shrink: 0;
      }
      .stat-label {
        color: var(--secondary-text-color);
        flex: 1;
      }
      .stat-value {
        font-weight: 600;
        color: var(--primary-text-color);
      }
      .next-strip {
        display: flex;
        align-items: center;
        gap: 8px;
        margin-bottom: 14px;
        font-size: 13px;
      }
      .next-strip ha-icon {
        color: var(--secondary-text-color);
        flex-shrink: 0;
      }
      .next-label {
        font-weight: 700;
        letter-spacing: 0.3px;
        color: var(--secondary-text-color);
        text-transform: uppercase;
        font-size: 11px;
      }
      .next-room {
        font-weight: 600;
        color: var(--primary-text-color);
      }
      .next-more {
        margin-left: auto;
        font-size: 12px;
        color: var(--secondary-text-color);
      }
      .version {
        font-weight: 400;
        opacity: 0.5;
      }
      .pause-btn {
        width: 100%;
        padding: 12px;
        border: none;
        border-radius: 10px;
        font-size: 14px;
        font-weight: 600;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        background: var(--secondary-background-color);
        color: var(--primary-text-color);
        transition: all 0.15s ease;
      }
      .pause-btn:active {
        transform: scale(0.97);
      }
      .pause-btn.paused {
        background: color-mix(in srgb, var(--label-badge-green, #43a047) 15%, var(--card-background-color, #fff));
        color: var(--label-badge-green, #43a047);
      }
      .needs-attention {
        margin-top: 4px;
        padding-top: 12px;
        border-top: 1px solid var(--divider-color, rgba(255, 255, 255, 0.1));
      }
      .needs-attention.standalone {
        margin-top: 0;
        padding-top: 0;
        border-top: none;
      }
      .needs-header {
        font-size: 11px;
        font-weight: 700;
        letter-spacing: 0.5px;
        color: var(--secondary-text-color);
        margin-bottom: 8px;
      }
      .needs-empty {
        font-size: 13px;
        color: var(--secondary-text-color);
      }
      .needs-row {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 6px 0;
      }
      .needs-room {
        flex: 1;
        font-size: 14px;
        font-weight: 600;
        color: var(--primary-text-color);
      }
      .needs-ago {
        font-size: 13px;
        color: var(--secondary-text-color);
      }
      .needs-start {
        border: none;
        border-radius: 8px;
        padding: 6px 14px;
        font-size: 13px;
        font-weight: 600;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        background: color-mix(in srgb, var(--primary-color, #2196f3) 15%, var(--card-background-color, #fff));
        color: var(--primary-color, #2196f3);
      }
      .needs-start:active {
        transform: scale(0.97);
      }
      .needs-start:disabled {
        opacity: 0.6;
        cursor: default;
      }
      .needs-start .spin {
        animation: needs-spin 1s linear infinite;
      }
      @keyframes needs-spin {
        to {
          transform: rotate(360deg);
        }
      }
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'roborock-queue-progress': RoborockQueueProgress;
  }
}
