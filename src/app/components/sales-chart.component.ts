import { Component, computed, input, signal } from '@angular/core';

import { formatMoney, formatMoneyCompact } from '../core/format';

export interface ChartBucket {
  /** Full label for the tooltip, e.g. "Mon, Sep 1" or "Week of Aug 4". */
  label: string;
  /** Short axis label, e.g. "Sep 1". */
  short: string;
  value: number;
  orders: number;
}

/**
 * Single-series bar chart of sales over time. One hue (primary), thin bars with
 * rounded tops anchored to the baseline, a recessive gridline, and a tooltip on
 * hover / tap. No legend: the card title names the series.
 */
@Component({
  selector: 'app-sales-chart',
  standalone: true,
  template: `
    <div class="chart" role="img" [attr.aria-label]="ariaLabel()" (mouseleave)="active.set(null)">
      <div class="grid">
        <span class="grid-label num">{{ maxLabel() }}</span>
      </div>
      <div class="bars" [style.gap.px]="gap()">
        @for (b of buckets(); track $index) {
          <button
            type="button"
            class="hit"
            [class.active]="active() === $index"
            [class.dim]="active() !== null && active() !== $index"
            (mouseenter)="active.set($index)"
            (focus)="active.set($index)"
            (click)="active.set(active() === $index ? null : $index)"
            [attr.aria-label]="b.label + ': ' + money(b.value)"
          >
            <span class="bar" [style.height.%]="pct(b.value)" [class.zero]="b.value === 0"></span>
          </button>
        }
      </div>
      <div class="axis num">
        @for (t of ticks(); track t.i) {
          <span [style.left.%]="t.left">{{ t.text }}</span>
        }
      </div>

      @if (activeBucket(); as b) {
        <div class="tip" [style.left.%]="tipLeft()">
          <strong class="num">{{ money(b.value) }}</strong>
          <span>{{ b.label }}</span>
          <span>{{ b.orders }} {{ b.orders === 1 ? 'order' : 'orders' }}</span>
        </div>
      }
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
      }
      .chart {
        position: relative;
        height: 180px;
        padding: 18px 0 22px;
      }
      .grid {
        position: absolute;
        inset: 18px 0 22px;
        border-top: 1px dashed var(--ion-background-color-step-200, #ddd);
        border-bottom: 1px solid var(--ion-background-color-step-250, #ccc);
        pointer-events: none;
      }
      .grid-label {
        position: absolute;
        top: -17px;
        left: 0;
        font-size: 11px;
        color: var(--ion-color-medium);
      }
      .bars {
        position: absolute;
        inset: 18px 0 22px;
        display: flex;
        align-items: stretch;
      }
      .hit {
        flex: 1;
        min-width: 0;
        height: 100%;
        padding: 0;
        margin: 0;
        border: 0;
        background: transparent;
        display: flex;
        align-items: flex-end;
        cursor: pointer;
      }
      .bar {
        display: block;
        width: 100%;
        min-height: 2px;
        background: var(--ion-color-primary);
        border-radius: 4px 4px 0 0;
        transition:
          opacity 0.15s,
          height 0.4s cubic-bezier(0.2, 0.8, 0.2, 1);
      }
      .bar.zero {
        background: var(--ion-background-color-step-200, #ddd);
      }
      .hit.dim .bar {
        opacity: 0.35;
      }
      .axis {
        position: absolute;
        left: 0;
        right: 0;
        bottom: 0;
        height: 18px;
        font-size: 11px;
        color: var(--ion-color-medium);
      }
      .axis span {
        position: absolute;
        transform: translateX(-50%);
        white-space: nowrap;
      }
      .axis span:first-child {
        transform: none;
      }
      .axis span:last-child {
        transform: translateX(-100%);
      }
      .tip {
        position: absolute;
        top: 0;
        transform: translate(-50%, -100%);
        z-index: 2;
        pointer-events: none;
        display: flex;
        flex-direction: column;
        gap: 1px;
        padding: 6px 10px;
        border-radius: 8px;
        white-space: nowrap;
        background: var(--ion-text-color, #222);
        color: var(--ion-background-color, #fff);
        font-size: 12px;
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
      }
      .tip strong {
        font-size: 14px;
      }
      .tip span {
        opacity: 0.8;
      }
    `,
  ],
})
export class SalesChartComponent {
  readonly buckets = input.required<ChartBucket[]>();
  readonly currency = input('USD');

  readonly active = signal<number | null>(null);

  private readonly max = computed(() => Math.max(0, ...this.buckets().map((b) => b.value)));
  readonly maxLabel = computed(() => (this.max() > 0 ? formatMoneyCompact(this.max(), this.currency()) : ''));
  /** 2px surface gap between bars, shrinking to 1px when there are many. */
  readonly gap = computed(() => (this.buckets().length > 40 ? 1 : 2));
  readonly activeBucket = computed(() => {
    const i = this.active();
    return i === null ? null : (this.buckets()[i] ?? null);
  });

  /** First, middle and last labels: enough to orient without crowding. */
  readonly ticks = computed(() => {
    const n = this.buckets().length;
    if (n === 0) return [];
    const idx = n < 3 ? [...Array(n).keys()] : [0, Math.floor((n - 1) / 2), n - 1];
    return idx.map((i) => ({ i, text: this.buckets()[i].short, left: n === 1 ? 0 : ((i + 0.5) / n) * 100 }));
  });

  readonly ariaLabel = computed(() => {
    const b = this.buckets();
    if (b.length === 0) return 'No sales data';
    const total = b.reduce((s, x) => s + x.value, 0);
    return `Sales from ${b[0].label} to ${b[b.length - 1].label}, total ${this.money(total)}`;
  });

  tipLeft(): number {
    const i = this.active() ?? 0;
    const n = this.buckets().length;
    // Keep the tooltip inside the card.
    return Math.min(85, Math.max(15, ((i + 0.5) / n) * 100));
  }

  pct(v: number): number {
    const m = this.max();
    return m > 0 ? (v / m) * 100 : 0;
  }

  money(v: number): string {
    return formatMoney(v, this.currency());
  }
}
