import type { OnInit } from '@angular/core';
import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import type { RefresherCustomEvent } from '@ionic/angular';
import {
  IonBackButton,
  IonBadge,
  IonButton,
  IonButtons,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonNote,
  IonRefresher,
  IonRefresherContent,
  IonSpinner,
  IonTitle,
  IonToolbar,
  NavController,
  ToastController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { alertCircleOutline, cartOutline, cubeOutline, storefrontOutline } from 'ionicons/icons';

import type { ItemDetail, ItemPrice, WarehouseStock } from '../../core/erpnext.service';
import { ErpnextService } from '../../core/erpnext.service';
import { errorMessage } from '../../core/errors';
import { formatMoney, formatNumber } from '../../core/format';
import { success } from '../../core/haptics';
import { OrderDraftService } from '../../core/order-draft.service';
import { SessionService } from '../../core/session.service';
import { stockColor } from '../../core/status';

@Component({
  selector: 'app-item-detail',
  standalone: true,
  imports: [
    IonHeader,
    IonToolbar,
    IonTitle,
    IonButtons,
    IonBackButton,
    IonButton,
    IonContent,
    IonFooter,
    IonRefresher,
    IonRefresherContent,
    IonList,
    IonListHeader,
    IonItem,
    IonLabel,
    IonNote,
    IonBadge,
    IonIcon,
    IonSpinner,
  ],
  template: `
    <ion-header>
      <ion-toolbar color="primary">
        <ion-buttons slot="start">
          <ion-back-button defaultHref="/tabs/items"></ion-back-button>
        </ion-buttons>
        <ion-title>{{ item()?.item_name ?? code }}</ion-title>
      </ion-toolbar>
    </ion-header>

    <ion-content>
      <ion-refresher slot="fixed" (ionRefresh)="onRefresh($event)">
        <ion-refresher-content></ion-refresher-content>
      </ion-refresher>

      @if (error()) {
        <div class="state">
          <ion-icon class="state-icon" name="alert-circle-outline"></ion-icon>
          <p>{{ error() }}</p>
          <ion-button fill="outline" (click)="load()">Retry</ion-button>
        </div>
      } @else if (!item()) {
        <div class="state"><ion-spinner name="crescent"></ion-spinner></div>
      } @else {
        @let it = item()!;
        <div class="hero">
          @if (it.image && !imageFailed()) {
            <img [src]="imageUrl(it.image)" alt="" (error)="imageFailed.set(true)" />
          } @else {
            <div class="placeholder"><ion-icon name="cube-outline"></ion-icon></div>
          }
          <h1>{{ it.item_name }}</h1>
          <p>{{ it.item_code }}</p>
          @if (it.disabled) {
            <ion-badge class="pill" color="medium">Disabled</ion-badge>
          }
        </div>

        <div class="facts">
          <div>
            <span>In stock</span>
            <strong class="num">
              <ion-badge class="pill" [color]="stockColor(it.stockQty)"
                >{{ fmt(it.stockQty ?? 0) }} {{ it.stock_uom }}</ion-badge
              >
            </strong>
          </div>
          <div>
            <span>Selling price</span>
            <strong class="num">
              @if (price(); as p) {
                {{ formatMoney(p.price_list_rate, p.currency) }}
              } @else if (priceError()) {
                Unavailable
              } @else if (priceLoaded()) {
                Not set
              } @else {
                …
              }
            </strong>
          </div>
          <div>
            <span>Valuation</span>
            <strong class="num">{{ fmt(it.valuation_rate) }}</strong>
          </div>
        </div>

        @if (it.is_stock_item) {
          <ion-list inset>
            <ion-list-header><ion-label>Stock by warehouse</ion-label></ion-list-header>
            @if (warehouses() === null) {
              <ion-item lines="none"><ion-spinner name="dots"></ion-spinner></ion-item>
            } @else {
              @for (w of warehouses()!; track w.warehouse) {
                <ion-item>
                  <ion-icon slot="start" name="storefront-outline" color="medium"></ion-icon>
                  <ion-label class="ion-text-wrap">
                    <h3>{{ w.warehouse }}</h3>
                    @if (w.reserved_qty || w.projected_qty !== w.actual_qty) {
                      <p class="num">{{ fmt(w.reserved_qty) }} reserved · {{ fmt(w.projected_qty) }} projected</p>
                    }
                    <div class="bar"><span [style.width.%]="share(w)"></span></div>
                  </ion-label>
                  <ion-note slot="end" class="num qty" [class.neg]="w.actual_qty < 0">{{ fmt(w.actual_qty) }}</ion-note>
                </ion-item>
              } @empty {
                <ion-item lines="none"><ion-label color="medium">No stock in any warehouse.</ion-label></ion-item>
              }
            }
          </ion-list>
        }

        <ion-list inset>
          <ion-list-header><ion-label>Details</ion-label></ion-list-header>
          <ion-item>
            <ion-label>Category</ion-label>
            <ion-note slot="end">{{ it.item_group }}</ion-note>
          </ion-item>
          <ion-item>
            <ion-label>Unit</ion-label>
            <ion-note slot="end">{{ it.stock_uom }}</ion-note>
          </ion-item>
          @if (it.brand) {
            <ion-item>
              <ion-label>Brand</ion-label>
              <ion-note slot="end">{{ it.brand }}</ion-note>
            </ion-item>
          }
          <ion-item lines="none">
            <ion-label>Stock item</ion-label>
            <ion-note slot="end">{{ it.is_stock_item ? 'Yes' : 'No' }}</ion-note>
          </ion-item>
        </ion-list>

        @if (hasDescription(it)) {
          <ion-list inset>
            <ion-list-header><ion-label>Description</ion-label></ion-list-header>
            <ion-item lines="none">
              <ion-label class="ion-text-wrap description" [innerHTML]="it.description"></ion-label>
            </ion-item>
          </ion-list>
        }
      }
    </ion-content>

    @if (item(); as it) {
      @if (!it.disabled) {
        <ion-footer>
          <ion-toolbar>
            <div class="footer">
              @if (inOrder() > 0) {
                <span class="num in-order">{{ fmt(inOrder()) }} on current order</span>
              }
              <ion-button expand="block" class="grow" (click)="addToOrder()">
                <ion-icon slot="start" name="cart-outline"></ion-icon>
                {{ inOrder() > 0 ? 'Add another' : 'Add to order' }}
              </ion-button>
            </div>
          </ion-toolbar>
        </ion-footer>
      }
    }
  `,
  styles: [
    `
      .hero {
        display: flex;
        flex-direction: column;
        align-items: center;
        padding: 24px 16px 8px;
        text-align: center;
      }
      .hero img,
      .hero .placeholder {
        width: 140px;
        height: 140px;
        border-radius: 20px;
        object-fit: cover;
      }
      .hero .placeholder {
        display: flex;
        align-items: center;
        justify-content: center;
        background: var(--ion-color-light);
        color: var(--ion-color-medium);
        font-size: 56px;
      }
      .hero h1 {
        margin: 16px 0 4px;
        font-size: 22px;
        font-weight: 700;
      }
      .hero p {
        margin: 0 0 8px;
        color: var(--ion-color-medium);
      }
      .facts {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 8px;
        margin: 8px 16px;
        padding: 14px;
        border-radius: 14px;
        background: var(--ion-color-light);
      }
      .facts div {
        display: flex;
        flex-direction: column;
        gap: 6px;
        min-width: 0;
      }
      .facts span {
        font-size: 12px;
        color: var(--ion-color-medium);
      }
      .facts strong {
        font-size: 15px;
        overflow-wrap: anywhere;
      }
      h3 {
        font-weight: 500;
        font-size: 15px;
      }
      .bar {
        height: 4px;
        border-radius: 2px;
        background: var(--ion-background-color-step-150, #eee);
        margin-top: 6px;
        overflow: hidden;
      }
      .bar span {
        display: block;
        height: 100%;
        background: var(--ion-color-primary);
        border-radius: 2px;
      }
      .qty {
        color: var(--ion-text-color);
        font-weight: 700;
        font-size: 16px;
      }
      .qty.neg {
        color: var(--ion-color-danger);
      }
      .description {
        font-size: 15px;
        line-height: 1.5;
      }
      .footer {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 4px 12px;
      }
      .in-order {
        font-size: 13px;
        color: var(--ion-color-medium);
      }
      .grow {
        flex: 1;
      }
    `,
  ],
})
export class ItemDetailPage implements OnInit {
  private readonly erp = inject(ErpnextService);
  private readonly session = inject(SessionService);
  private readonly nav = inject(NavController);
  private readonly toasts = inject(ToastController);
  private readonly draft = inject(OrderDraftService);

  readonly code = inject(ActivatedRoute).snapshot.paramMap.get('code') ?? '';

  readonly item = signal<ItemDetail | null>(null);
  readonly error = signal<string | null>(null);
  readonly price = signal<ItemPrice | null>(null);
  readonly priceLoaded = signal(false);
  readonly priceError = signal(false);
  readonly imageFailed = signal(false);
  readonly warehouses = signal<WarehouseStock[] | null>(null);

  readonly inOrder = computed(() => this.draft.draft().lines.find((l) => l.item_code === this.code)?.qty ?? 0);
  private readonly maxQty = computed(() => Math.max(1, ...(this.warehouses() ?? []).map((w) => w.actual_qty)));

  readonly formatMoney = formatMoney;
  readonly fmt = formatNumber;
  readonly stockColor = stockColor;

  constructor() {
    addIcons({ alertCircleOutline, cartOutline, cubeOutline, storefrontOutline });
  }

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.error.set(null);
    void this.loadPrice();
    void this.loadWarehouses();
    try {
      this.item.set(await this.erp.getItem(this.code));
      this.imageFailed.set(false);
    } catch (e) {
      if (await this.session.handleAuthError(e)) return;
      this.error.set(errorMessage(e, 'this item'));
    }
  }

  async onRefresh(ev: RefresherCustomEvent): Promise<void> {
    await this.load();
    await ev.target.complete();
  }

  imageUrl(path: string): string {
    return this.erp.fileUrl(path);
  }

  /** ERPNext often stores an empty <div> or just the item name as the description. */
  hasDescription(it: ItemDetail): boolean {
    const text = (it.description ?? '')
      .replace(/<[^>]*>/g, '')
      .replace(/&nbsp;/g, ' ')
      .trim();
    return text !== '' && text !== it.item_name.trim();
  }

  share(w: WarehouseStock): number {
    return Math.max(0, (w.actual_qty / this.maxQty()) * 100);
  }

  async addToOrder(): Promise<void> {
    const it = this.item();
    if (!it) return;
    success();
    this.draft.addLine({
      item_code: it.item_code,
      item_name: it.item_name,
      uom: it.stock_uom,
      image: it.image,
      rate: this.price()?.price_list_rate ?? 0,
      stockQty: it.stockQty,
    });
    const t = await this.toasts.create({
      message: `Added to order (${formatNumber(this.inOrder())})`,
      duration: 2500,
      buttons: [{ text: 'View order', handler: () => void this.nav.navigateForward('/tabs/sales-orders/new') }],
    });
    await t.present();
  }

  /** Price is secondary: a failure (e.g. no Item Price permission) shouldn't hide the item. */
  private async loadPrice(): Promise<void> {
    this.priceError.set(false);
    try {
      this.price.set(await this.erp.getItemPrice(this.code));
    } catch {
      this.priceError.set(true);
    } finally {
      this.priceLoaded.set(true);
    }
  }

  private async loadWarehouses(): Promise<void> {
    try {
      this.warehouses.set(await this.erp.getItemStock(this.code));
    } catch {
      this.warehouses.set([]);
    }
  }
}
