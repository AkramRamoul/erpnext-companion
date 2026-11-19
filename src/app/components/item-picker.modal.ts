import type { OnInit } from '@angular/core';
import { Component, inject, signal } from '@angular/core';
import type { InfiniteScrollCustomEvent, SearchbarCustomEvent } from '@ionic/angular';
import {
  IonBadge,
  IonButton,
  IonButtons,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonInfiniteScroll,
  IonInfiniteScrollContent,
  IonItem,
  IonLabel,
  IonList,
  IonNote,
  IonSearchbar,
  IonSpinner,
  IonThumbnail,
  IonTitle,
  IonToolbar,
  ModalController,
  ToastController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { addCircle, barcodeOutline, checkmarkCircle, cubeOutline } from 'ionicons/icons';

import type { Item, ItemPrice } from '../core/erpnext.service';
import { ErpnextService } from '../core/erpnext.service';
import { errorMessage } from '../core/errors';
import { formatMoney, formatNumber } from '../core/format';
import { tap, warn } from '../core/haptics';
import { OrderDraftService } from '../core/order-draft.service';
import { stockColor } from '../core/status';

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
    IonList,
    IonItem,
    IonLabel,
    IonNote,
    IonBadge,
    IonThumbnail,
    IonSpinner,
    IonInfiniteScroll,
    IonInfiniteScrollContent,
  ],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-buttons slot="start">
          <ion-button (click)="scan()" aria-label="Scan barcode">
            <ion-icon slot="icon-only" name="barcode-outline"></ion-icon>
          </ion-button>
        </ion-buttons>
        <ion-title>Add items</ion-title>
        <ion-buttons slot="end"><ion-button strong (click)="close()">Done</ion-button></ion-buttons>
      </ion-toolbar>
      <ion-toolbar>
        <ion-searchbar placeholder="Search items" [debounce]="350" (ionInput)="onSearch($event)"></ion-searchbar>
      </ion-toolbar>
    </ion-header>

    <ion-content>
      @if (error()) {
        <div class="state">
          <p>{{ error() }}</p>
        </div>
      } @else if (loading() && items().length === 0) {
        <div class="state"><ion-spinner name="crescent"></ion-spinner></div>
      } @else if (items().length === 0) {
        <div class="state"><p>No items found.</p></div>
      }

      <ion-list>
        @for (item of items(); track item.item_code) {
          @let inOrder = qtyInOrder(item.item_code);
          <ion-item button [detail]="false" (click)="add(item)">
            <ion-thumbnail slot="start">
              @if (item.image) {
                <img [src]="fileUrl(item.image)" alt="" (error)="item.image = null" />
              } @else {
                <div class="ph"><ion-icon name="cube-outline"></ion-icon></div>
              }
            </ion-thumbnail>
            <ion-label>
              <h2>{{ item.item_name }}</h2>
              <p class="num">
                @if (prices().get(item.item_code); as p) {
                  {{ money(p.price_list_rate, p.currency) }}
                } @else {
                  No price
                }
                ·
                <ion-note [color]="stockColor(item.stockQty)"
                  >{{ fmt(item.stockQty ?? 0) }} {{ item.stock_uom }}</ion-note
                >
              </p>
            </ion-label>
            @if (inOrder > 0) {
              <ion-badge slot="end" class="pill" color="primary">{{ fmt(inOrder) }}</ion-badge>
            }
            <ion-icon
              slot="end"
              [name]="inOrder > 0 ? 'checkmark-circle' : 'add-circle'"
              color="primary"
              class="add"
            ></ion-icon>
          </ion-item>
        }
      </ion-list>
      <ion-infinite-scroll [disabled]="done() || loading()" (ionInfinite)="more($event)">
        <ion-infinite-scroll-content></ion-infinite-scroll-content>
      </ion-infinite-scroll>
    </ion-content>

    @if (draft.lineCount() > 0) {
      <ion-footer>
        <ion-toolbar>
          <div class="summary num">
            <span>{{ draft.lineCount() }} {{ draft.lineCount() === 1 ? 'line' : 'lines' }}</span>
            <strong>{{ money(draft.total(), currency) }}</strong>
          </div>
        </ion-toolbar>
      </ion-footer>
    }
  `,
  styles: [
    `
      ion-thumbnail {
        --size: 44px;
        --border-radius: 8px;
      }
      ion-thumbnail img {
        object-fit: cover;
      }
      .ph {
        width: 100%;
        height: 100%;
        display: flex;
        align-items: center;
        justify-content: center;
        background: var(--ion-color-light);
        border-radius: 8px;
        color: var(--ion-color-medium);
        font-size: 20px;
      }
      .add {
        font-size: 26px;
        margin-inline-start: 8px;
      }
      ion-label h2 {
        font-weight: 500;
      }
      .summary {
        display: flex;
        justify-content: space-between;
        padding: 0 16px;
        font-size: 15px;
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

  readonly stockColor = stockColor;
  readonly fmt = formatNumber;
  private search = '';
  private req = 0;

  constructor() {
    addIcons({ addCircle, checkmarkCircle, barcodeOutline, cubeOutline });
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
