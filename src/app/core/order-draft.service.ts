import { Injectable, computed, signal } from '@angular/core';
import { Preferences } from '@capacitor/preferences';

import { isoDate, today } from './erpnext.service';

export interface DraftLine {
  item_code: string;
  item_name: string;
  uom: string;
  image: string | null;
  qty: number;
  rate: number;
  /** Stock on hand when the line was added; shown as a hint, not enforced. */
  stockQty?: number;
}

export interface OrderDraft {
  customer: { name: string; customer_name: string } | null;
  deliveryDate: string;
  lines: DraftLine[];
  warehouse: string | null;
}

const KEY = 'order_draft';

function empty(): OrderDraft {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return { customer: null, deliveryDate: isoDate(d), lines: [], warehouse: null };
}

/**
 * The order being built on this device. Kept in Preferences so it survives
 * leaving the screen or restarting the app, like a shopping cart.
 */
@Injectable({ providedIn: 'root' })
export class OrderDraftService {
  readonly draft = signal<OrderDraft>(empty());
  readonly lineCount = computed(() => this.draft().lines.length);
  readonly total = computed(() => this.draft().lines.reduce((s, l) => s + l.qty * l.rate, 0));
  private loaded = false;

  async load(): Promise<void> {
    if (this.loaded) return;
    this.loaded = true;
    const { value } = await Preferences.get({ key: KEY });
    if (!value) return;
    try {
      const d = { ...empty(), ...JSON.parse(value) } as OrderDraft;
      // A delivery date that has passed would be rejected by ERPNext.
      if (d.deliveryDate < today()) d.deliveryDate = empty().deliveryDate;
      this.draft.set(d);
    } catch {
      await Preferences.remove({ key: KEY });
    }
  }

  setCustomer(customer: OrderDraft['customer']): void {
    this.update((d) => ({ ...d, customer }));
  }

  setDeliveryDate(date: string): void {
    this.update((d) => ({ ...d, deliveryDate: date }));
  }

  setWarehouse(warehouse: string | null): void {
    this.update((d) => ({ ...d, warehouse }));
  }
  /** Adds the item, or bumps its quantity if it's already on the order. */
  addLine(line: Omit<DraftLine, 'qty'>, qty = 1): void {
    this.update((d) => {
      const existing = d.lines.find((l) => l.item_code === line.item_code);
      const lines = existing
        ? d.lines.map((l) => (l === existing ? { ...l, qty: l.qty + qty } : l))
        : [...d.lines, { ...line, qty }];
      return { ...d, lines };
    });
  }

  setQty(code: string, qty: number): void {
    if (qty <= 0) return this.removeLine(code);
    this.update((d) => ({ ...d, lines: d.lines.map((l) => (l.item_code === code ? { ...l, qty } : l)) }));
  }

  setRate(code: string, rate: number): void {
    this.update((d) => ({
      ...d,
      lines: d.lines.map((l) => (l.item_code === code ? { ...l, rate: Math.max(0, rate) } : l)),
    }));
  }

  removeLine(code: string): void {
    this.update((d) => ({ ...d, lines: d.lines.filter((l) => l.item_code !== code) }));
  }

  clear(): void {
    this.update(() => empty());
  }

  private update(fn: (d: OrderDraft) => OrderDraft): void {
    this.draft.update(fn);
    void Preferences.set({ key: KEY, value: JSON.stringify(this.draft()) });
  }
}
