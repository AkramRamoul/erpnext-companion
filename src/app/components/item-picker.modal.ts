import type { OnInit } from '@angular/core';
import { Component, inject, signal } from '@angular/core';
import type { InfiniteScrollCustomEvent, SearchbarCustomEvent } from '@ionic/angular';
import {
  IonButton,
  IonButtons,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonInfiniteScroll,
  IonInfiniteScrollContent,
  IonSearchbar,
  IonTitle,
  IonToolbar,
  ModalController,
  ToastController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { add, barcodeOutline, checkmark, searchOutline } from 'ionicons/icons';

import { bandVar, categoryBand } from '../core/bands';
import type { Item, ItemPrice } from '../core/erpnext.service';
import { ErpnextService } from '../core/erpnext.service';
import { errorMessage } from '../core/errors';
import { formatMoney, formatNumber } from '../core/format';
import { tap, warn } from '../core/haptics';
import { OrderDraftService } from '../core/order-draft.service';

import { StockMarkComponent } from './marks';
import { ScannerComponent } from './scanner.modal';

const PAGE = 25;

/** Add items to the order draft. Stays open so several items can be added in a row. */
@Component({
  selector: 'app-item-picker',
  standalone: true,
  imports: [
    IonHeader,
    IonToolbar,
    IonTitle,
    IonButtons,
    IonButton,
    IonIcon,
    IonContent,
    IonFooter,
    IonSearchbar,
    IonInfiniteScroll,
    IonInfiniteScrollContent,
    StockMarkComponent,
  ],
  host: { style: '--tab-band: var(--band-orange)' },
  template: `
    <ion-header class="carton-bar">
      <ion-toolbar>
        <ion-title>Add items</ion-title>
        <ion-buttons slot="end"><ion-button strong (click)="close()">Done</ion-button></ion-buttons>
      </ion-toolbar>
    </ion-header>

    <ion-content>
      <div class="ruled-field search" role="search">
        <ion-searchbar
          placeholder="Search items"
          [debounce]="350"
          searchIcon="search-outline"
          (ionInput)="onSearch($event)"
          aria-label="Search items"
        ></ion-searchbar>
        <button class="field-action" type="button" (click)="scan()" aria-label="Scan a barcode">
          <ion-icon name="barcode-outline" aria-hidden="true"></ion-icon> Scan
        </button>
      </div>

      @if (error()) {
        <div class="state">
          <p>{{ error() }}</p>
        </div>
      } @else if (loading() && items().length === 0) {
        @for (g of [1, 2, 3, 4]; track g) {
          <div class="carton ghost" aria-hidden="true">
            <div><i></i><i></i></div>
            <b></b>
          </div>
        }
      } @else if (items().length === 0) {
        <div class="state"><p>No items found.</p></div>
      }

      <div role="list">
        @for (item of items(); track item.item_code) {
          @let inOrder = qtyInOrder(item.item_code);
          <button
            class="carton"
            type="button"
            role="listitem"
            [class.picked]="inOrder > 0"
            [style.--band]="band(item.item_group)"
            (click)="add(item)"
            [attr.aria-label]="'Add ' + item.item_name + (inOrder ? ', ' + inOrder + ' on order' : '')"
          >
            <div>
              <h2>{{ item.item_name }}</h2>
              <p class="facts num">
                @if (prices().get(item.item_code); as p) {
                  <strong>{{ money(p.price_list_rate, p.currency) }}</strong>
                } @else {
                  No price
                }
                · {{ fmt(item.stockQty ?? 0) }} {{ item.stock_uom }} on hand
              </p>
              <app-stock-mark [qty]="item.stockQty ?? 0"></app-stock-mark>
            </div>
            <div class="end">
              @if (inOrder > 0) {
                <span class="added num"
                  ><ion-icon name="checkmark" aria-hidden="true"></ion-icon>{{ fmt(inOrder) }}</span
                >
              } @else {
                <span class="plus" aria-hidden="true"><ion-icon name="add"></ion-icon></span>
              }
            </div>
          </button>
        }
      </div>
      <ion-infinite-scroll [disabled]="done() || loading()" (ionInfinite)="more($event)">
        <ion-infinite-scroll-content></ion-infinite-scroll-content>
      </ion-infinite-scroll>
    </ion-content>

    @if (draft.lineCount() > 0) {
      <ion-footer class="ion-no-border">
        <div class="summary">
          <span class="unit"
            >{{ draft.lineCount() }} {{ draft.lineCount() === 1 ? 'line' : 'lines' }} on the order</span
          >
          <span class="count num">{{ money(draft.total(), currency) }}</span>
        </div>
      </ion-footer>
    }
  `,
  styles: [
    `
      .search {
        margin: 12px 16px;
      }
      .facts strong {
        color: var(--ink);
        font-weight: 800;
      }
      .plus,
      .added {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 2px;
        min-width: 48px;
        height: 48px;
        border-radius: 3px;
        font-size: 1.125rem;
        font-weight: 900;
      }
      .plus {
        border: 1.5px solid var(--rule-ink);
        color: var(--ink);
        font-size: 1.5rem;
      }
      .added {
        padding: 0 8px;
        background: var(--ink);
        color: var(--board);
      }
      .carton.picked {
        border-color: var(--rule-ink);
      }
      .summary {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 12px 16px calc(12px + var(--ion-safe-area-bottom, 0px));
        border-top: 2px solid var(--rule-ink);
        background: var(--board);
      }
      .summary .count {
        font-size: 1.375rem;
      }
    `,
  ],
})
export class ItemPickerComponent implements OnInit {
  private readonly erp = inject(ErpnextService);
  private readonly modalCtrl = inject(ModalController);
  private readonly toast = inject(ToastController);
  readonly draft = inject(OrderDraftService);

  /** Currency for the running total; set by the opener. */
  currency = 'USD';

  readonly items = signal<Item[]>([]);
  readonly prices = signal(new Map<string, ItemPrice>());
  readonly loading = signal(false);
  readonly done = signal(false);
  readonly error = signal<string | null>(null);

  readonly fmt = formatNumber;
  private search = '';
  private req = 0;

  constructor() {
    addIcons({ add, barcodeOutline, checkmark, searchOutline });
  }

  band(group: string): string {
    return bandVar(categoryBand(group));
  }

  ngOnInit(): void {
    void this.reload();
  }

  onSearch(ev: SearchbarCustomEvent): void {
    this.search = ev.detail.value ?? '';
    void this.reload();
  }

  async reload(): Promise<void> {
    const id = ++this.req;
    this.loading.set(true);
    this.error.set(null);
    try {
      const page = await this.erp.getItems({ search: this.search, groups: [] }, 0, PAGE);
      if (id !== this.req) return;
      this.items.set(page);
      this.done.set(page.length < PAGE);
      void this.loadPrices(page);
    } catch (e) {
      if (id === this.req) this.error.set(errorMessage(e, 'items'));
    } finally {
      if (id === this.req) this.loading.set(false);
    }
  }

  async more(ev: InfiniteScrollCustomEvent): Promise<void> {
    const id = this.req;
    try {
      const page = await this.erp.getItems({ search: this.search, groups: [] }, this.items().length, PAGE);
      if (id !== this.req) return;
      this.items.update((l) => [...l, ...page]);
      if (page.length < PAGE) this.done.set(true);
      void this.loadPrices(page);
    } catch {
      this.done.set(true);
    } finally {
      await ev.target.complete();
    }
  }

  private async loadPrices(items: Item[]): Promise<void> {
    try {
      const found = await this.erp.getItemPrices(items.map((i) => i.item_code));
      this.prices.update((m) => new Map([...m, ...found]));
    } catch {
      // Prices are a hint; the rate can still be typed on the order.
    }
  }

  qtyInOrder(code: string): number {
    return this.draft.draft().lines.find((l) => l.item_code === code)?.qty ?? 0;
  }

  add(item: Item): void {
    tap();
    this.draft.addLine({
      item_code: item.item_code,
      item_name: item.item_name,
      uom: item.stock_uom,
      image: item.image,
      rate: this.prices().get(item.item_code)?.price_list_rate ?? 0,
      stockQty: item.stockQty,
    });
  }

  async scan(): Promise<void> {
    const m = await this.modalCtrl.create({ component: ScannerComponent });
    await m.present();
    const { data, role } = await m.onWillDismiss<string>();
    if (role !== 'scan' || !data) return;
    try {
      const code = await this.erp.findItemByCode(data);
      if (!code) {
        warn();
        await this.say(`No item with barcode or code “${data}”.`);
        return;
      }
      const item = await this.erp.getItem(code);
      const price = await this.erp.getItemPrice(code).catch(() => null);
      this.prices.update((m) => new Map(m).set(code, price ?? m.get(code)!));
      this.add(item);
      await this.say(`Added ${item.item_name}`);
    } catch (e) {
      await this.say(errorMessage(e, 'that item'));
    }
  }

  close(): void {
    void this.modalCtrl.dismiss(null, 'done');
  }

  fileUrl(p: string): string {
    return this.erp.fileUrl(p);
  }

  money(v: number, c: string): string {
    return formatMoney(v, c);
  }

  private async say(message: string): Promise<void> {
    const t = await this.toast.create({ message, duration: 1800, position: 'top' });
    await t.present();
  }
}
