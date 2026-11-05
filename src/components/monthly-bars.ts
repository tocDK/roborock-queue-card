import { LitElement, html, svg, css, CSSResultGroup, nothing } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { monthlySeries, MONTHLY_TYPE_ORDER } from '../monthly';
import { t } from '../localize';
import type { MonthlyCounts } from '../types';

const COLOR_VAR: Record<string, string> = {
  vacuum: '--t-vacuum',
  mop: '--t-mop',
  combo: '--t-combo',
  deep: '--t-deep',
};

/** Stacked monthly bars, one stack per month, coloured by cleaning type. */
@customElement('rqc-monthly-bars')
export class RqcMonthlyBars extends LitElement {
  @property({ attribute: false }) public monthly: MonthlyCounts = {};
  @property({ type: Boolean, reflect: true }) public dark = false;

  private _label(type: string): string {
    return t(`mode.${type}`) || type;
  }

  private _shortMonth(key: string): string {
    const [y, m] = key.split('-').map(Number);
    try {
      return new Date(y, m - 1, 1).toLocaleString(undefined, { month: 'short' });
    } catch {
      return key.slice(5);
    }
  }

  protected render() {
    const { months, byType } = monthlySeries(this.monthly);
    const present = MONTHLY_TYPE_ORDER.filter((ty) => byType[ty]);
    if (months.length === 0 || present.length === 0) {
      return html`<p class="note">${t('stats.freq_empty')}</p>`;
    }
    const totals = months.map((_, i) => present.reduce((s, ty) => s + byType[ty][i], 0));
    const max = Math.max(1, ...totals);

    const stepX = 34;
    const barW = 20;
    const padL = 4;
    const padR = 4;
    const padTop = 10;
    const plotH = 150;
    const labelH = 18;
    const gap = 2;
    const W = padL + months.length * stepX + padR;
    const H = padTop + plotH + labelH;
    const baseline = padTop + plotH;

    return html`
      <div class="mb">
        <div class="mb-legend">
          ${present.map(
            (ty) => html`<span class="mb-key"
              ><span class="mb-sw" style="background:var(${COLOR_VAR[ty]})"></span>${this._label(ty)}</span
            >`
          )}
        </div>
        <svg viewBox="0 0 ${W} ${H}" role="img" preserveAspectRatio="xMidYMid meet">
          <line class="mb-base" x1=${padL} y1=${baseline} x2=${W - padR} y2=${baseline}></line>
          ${months.map((mKey, i) => {
            const x = padL + i * stepX + (stepX - barW) / 2;
            let cum = 0;
            const segs = present.map((ty) => {
              const v = byType[ty][i];
              if (v <= 0) return nothing;
              const h = (v / max) * plotH;
              const y = baseline - cum - h;
              cum += h;
              return svg`<rect
                x=${x} y=${y + gap / 2} width=${barW} height=${Math.max(0, h - gap)}
                rx="2" fill="var(${COLOR_VAR[ty]})"
              ><title>${this._shortMonth(mKey)} · ${this._label(ty)}: ${v}</title></rect>`;
            });
            return svg`
              ${segs}
              <text class="mb-xl" x=${padL + i * stepX + stepX / 2} y=${H - 5} text-anchor="middle">
                ${this._shortMonth(mKey)}
              </text>
              ${
                totals[i] > 0
                  ? svg`<text class="mb-tot" x=${x + barW / 2} y=${baseline - cum - 3} text-anchor="middle">${totals[i]}</text>`
                  : nothing
              }`;
          })}
        </svg>
      </div>
    `;
  }

  static get styles(): CSSResultGroup {
    return css`
      :host {
        /* validated categorical palette, slots 1-4 (light surface) */
        --t-vacuum: #2a78d6;
        --t-mop: #eb6834;
        --t-combo: #1baf7a;
        --t-deep: #eda100;
      }
      /* dark steps of the same hues: HA dark theme reflects [dark]; OS dark via media */
      :host([dark]) {
        --t-vacuum: #3987e5;
        --t-mop: #d95926;
        --t-combo: #199e70;
        --t-deep: #c98500;
      }
      @media (prefers-color-scheme: dark) {
        :host {
          --t-vacuum: #3987e5;
          --t-mop: #d95926;
          --t-combo: #199e70;
          --t-deep: #c98500;
        }
      }
      .mb {
        padding: 2px 0;
      }
      .mb-legend {
        display: flex;
        flex-wrap: wrap;
        gap: 12px;
        margin-bottom: 6px;
        font-size: 12px;
        color: var(--secondary-text-color);
      }
      .mb-key {
        display: inline-flex;
        align-items: center;
        gap: 5px;
      }
      .mb-sw {
        width: 10px;
        height: 10px;
        border-radius: 3px;
        display: inline-block;
      }
      svg {
        width: 100%;
        height: auto;
        display: block;
      }
      .mb-base {
        stroke: var(--divider-color, rgba(0, 0, 0, 0.12));
        stroke-width: 1;
      }
      .mb-xl {
        font-size: 9px;
        fill: var(--secondary-text-color);
      }
      .mb-tot {
        font-size: 9px;
        font-weight: 700;
        fill: var(--primary-text-color, #0b0b0b);
      }
      rect {
        shape-rendering: crispedges;
      }
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'rqc-monthly-bars': RqcMonthlyBars;
  }
}
