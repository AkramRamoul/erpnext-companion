import { Component, computed, input } from '@angular/core';

import { bandVar, statusBand, statusShort } from '../core/bands';
import type { SalesOrderStatus } from '../core/erpnext.service';

/** A Sales Order state as a small printed band; drafts are hollow, cancelled is struck. */
@Component({
  selector: 'app-state-tag',
  standalone: true,
  template: `<span
    class="state-tag"
    [class.hollow]="look().form === 'hollow'"
    [class.struck]="look().form === 'struck'"
    [style.--band]="bandColor()"
    >{{ full() ? status() : short() }}</span
  >`,
})
export class StateTagComponent {
  readonly status = input.required<SalesOrderStatus>();
  /** Show the full ERPNext status instead of the short one. */
  readonly full = input(false);

  readonly look = computed(() => statusBand(this.status()));
  readonly bandColor = computed(() => bandVar(this.look().band));
  readonly short = computed(() => statusShort(this.status()));
}

/** Low threshold for the stock mark; below it the count gets the three-dot mark. */
export const LOW_STOCK = 10;

/** Stock state by form: nothing for plenty, three dots for low, struck "Out" for none. */
@Component({
  selector: 'app-stock-mark',
  standalone: true,
  template: `
    @if (qty() <= 0) {
      <span class="mark out">Out</span>
    } @else if (qty() < low()) {
      <span class="mark low">Low</span>
    } @else if (showOk()) {
      <span class="mark ok">In stock</span>
    }
  `,
})
export class StockMarkComponent {
  readonly qty = input(0);
  readonly low = input(LOW_STOCK);
  readonly showOk = input(false);
}
