import type { OnInit } from '@angular/core';
import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import type { RefresherCustomEvent } from '@ionic/angular';
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonRefresher,
  IonRefresherContent,
  IonSkeletonText,
  IonTitle,
  IonToolbar,
  NavController,
  ToastController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { alertCircleOutline, cartOutline } from 'ionicons/icons';

import { StockMarkComponent } from '../../components/marks';
import { bandVar, categoryBand, categoryLabel } from '../../core/bands';
import type { ItemDetail, ItemPrice, WarehouseStock } from '../../core/erpnext.service';
import { ErpnextService } from '../../core/erpnext.service';
import { errorMessage } from '../../core/errors';
import { formatMoney, formatNumber } from '../../core/format';
import { success } from '../../core/haptics';
import { OrderDraftService } from '../../core/order-draft.service';
import { SessionService } from '../../core/session.service';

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
    IonIcon,
    IonSkeletonText,
    StockMarkComponent,
  ],
  host: { '[style.--tab-band]': 'band()' },
  template: `
    <ion-header class="carton-bar">
      <ion-toolbar>
        <ion-buttons slot="start">
          <ion-back-button defaultHref="/tabs/items" text=""></ion-back-button>
        </ion-buttons>
        <ion-title>Item</ion-title>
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
          <ion-button fill="outline" (click)="load()">Try again</ion-button>
        </div>
      } @else if (!item()) {
        <article class="face" aria-busy="true">
          <div class="face-band">&nbsp;</div>
          <div class="face-body">
            <ion-skeleton-text animated style="width: 80%; height: 24px"></ion-skeleton-text>
            <ion-skeleton-text animated style="width: 40%; height: 14px"></ion-skeleton-text>
            <ion-skeleton-text animated style="width: 30%; height: 56px; margin-top: 18px"></ion-skeleton-text>
          </div>
        </article>
      } @else {
        @let it = item()!;
        <article class="face" [class.inactive]="it.disabled" [style.--band]="band()">
          <div class="face-band">
            <span>{{ label(it.item_group) }}</span>
            <span>{{ it.disabled ? 'Disabled' : it.is_stock_item ? 'Stock item' : 'Service' }}</span>
          </div>
          <div class="face-body">
            <div class="head">
              <div>
                <h1>{{ it.item_name }}</h1>
                <p class="sub">
                  {{ it.item_code !== it.item_name ? it.item_code + ' · ' : '' }}Sold per {{ it.stock_uom }}
                </p>
              </div>
              @if (it.image && !imageFailed()) {
                <img [src]="imageUrl(it.image)" alt="" (error)="imageFailed.set(true)" />
              }
            </div>
            @if (it.is_stock_item) {
              <div class="face-count">
                <span class="count num" [class.out]="(it.stockQty ?? 0) <= 0">{{ fmt(it.stockQty ?? 0) }}</span>
                <span class="unit">{{ it.stock_uom }} on hand</span>
                <app-stock-mark [qty]="it.stockQty ?? 0" [showOk]="true"></app-stock-mark>
              </div>
            }
            <p class="price num">
              @if (price(); as p) {
                <strong>{{ formatMoney(p.price_list_rate, p.currency) }}</strong>
                <span>per {{ p.uom || it.stock_uom }} · {{ p.price_list }}</span>
              } @else if (priceError()) {
                <span>Selling price unavailable to this user</span>
              } @else if (priceLoaded()) {
                <span>No selling price set</span>
              } @else {
                <span>Loading price…</span>
              }
            </p>
          </div>
        </article>

        @if (it.is_stock_item) {
          <section class="panel" aria-labelledby="where">
            <h2 id="where">Where it is</h2>
            @if (warehouses() === null) {
              <div class="line"><ion-skeleton-text animated style="width: 60%"></ion-skeleton-text></div>
            } @else {
              @for (w of warehouses()!; track w.warehouse) {
                <div class="line wh">
                  <div class="wh-name">
                    <span>{{ whName(w.warehouse) }}</span>
                    @if (w.reserved_qty || w.projected_qty !== w.actual_qty) {
                      <small class="num"
                        >{{ fmt(w.reserved_qty) }} reserved · {{ fmt(w.projected_qty) }} projected</small
                      >
                    }
                    <div class="qty-bar" aria-hidden="true">
                      <span [style.width.%]="share(w)"></span>
                    </div>
                  </div>
                  <span class="num wh-qty" [class.neg]="w.actual_qty < 0">{{ fmt(w.actual_qty) }}</span>
                </div>
              } @empty {
                <div class="line"><span>Not in any warehouse right now.</span><span></span></div>
              }
            }
          </section>
        }

        <section class="panel" aria-labelledby="details">
          <h2 id="details">Details</h2>
          <div class="line">
            <span>Category</span><span>{{ it.item_group }}</span>
          </div>
          <div class="line">
            <span>Unit</span><span>{{ it.stock_uom }}</span>
          </div>
          @if (it.brand) {
            <div class="line">
              <span>Brand</span><span>{{ it.brand }}</span>
            </div>
          }
          <div class="line">
            <span>Valuation rate</span><span class="num">{{ fmt(it.valuation_rate) }}</span>
          </div>
        </section>

        @if (hasDescription(it)) {
          <section class="panel" aria-labelledby="desc">
            <h2 id="desc">Description</h2>
            <div class="description" [innerHTML]="it.description"></div>
          </section>
        }
      }
    </ion-content>

    @if (item(); as it) {
      @if (!it.disabled) {
        <ion-footer class="ion-no-border">
          <div class="footer">
            @if (inOrder() > 0) {
              <span class="num in-order">{{ fmt(inOrder()) }} on the order in progress</span>
            }
            <ion-button expand="block" class="grow" (click)="addToOrder()">
              <ion-icon slot="start" name="cart-outline"></ion-icon>
              {{ inOrder() > 0 ? 'Add one more' : 'Add to order' }}
            </ion-button>
          </div>
        </ion-footer>
      }
    }
  `,
  styles: [
    `
      .face {
        margin-top: 8px;
      }
      .head {
        display: flex;
        gap: 14px;
        align-items: flex-start;
        justify-content: space-between;
      }
      .head img {
        width: 72px;
        height: 72px;
        flex: none;
        border-radius: 3px;
        object-fit: cover;
        border: 1px solid var(--rule);
      }
      .price {
        display: flex;
        flex-wrap: wrap;
        align-items: baseline;
        gap: 4px 10px;
        margin: 16px 0 0;
        padding-top: 12px;
        border-top: 1px solid var(--rule);
        font-size: 0.8125rem;
        color: var(--ink-3);
      }
      .price strong {
        font-size: 1.25rem;
        font-weight: 900;
        color: var(--ink);
      }
      .wh {
        align-items: center;
      }
      .wh-name {
        flex: 1;
        min-width: 0;
        font-size: 0.9375rem;
      }
      .wh-name > span {
        font-weight: 700;
        color: var(--ink);
      }
      .wh-name small {
        display: block;
        margin-top: 2px;
        font-size: 0.75rem;
        color: var(--ink-3);
      }
      .wh-qty {
        font-size: 1.375rem;
        font-weight: 900 !important;
      }
      .wh-qty.neg {
        color: var(--out);
      }
      .panel .qty-bar {
        --band: var(--tab-band);
      }
      .description {
        padding: 8px 0 16px;
        font-size: 0.9375rem;
        line-height: 1.5;
        color: var(--ink-2);
      }
      .face.inactive {
        filter: grayscale(1);
      }
      .footer {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 10px 16px calc(10px + var(--ion-safe-area-bottom, 0px));
        border-top: 1.5px solid var(--rule);
        background: var(--board);
      }
      .in-order {
        font-size: 0.8125rem;
        color: var(--ink-3);
        max-width: 40%;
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

  readonly band = computed(() => bandVar(categoryBand(this.item()?.item_group)));
  readonly inOrder = computed(() => this.draft.draft().lines.find((l) => l.item_code === this.code)?.qty ?? 0);
  /** Bars share one scale: each warehouse's part of everything on hand. */
  private readonly total = computed(() => (this.warehouses() ?? []).reduce((s, w) => s + Math.max(0, w.actual_qty), 0));

  readonly formatMoney = formatMoney;
  readonly fmt = formatNumber;
  readonly label = categoryLabel;

  constructor() {
    addIcons({ alertCircleOutline, cartOutline });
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

  /** "PHARMACIE CENTRAL - DC" -> "Pharmacie central" (the suffix is the company). */
  whName(w: string): string {
    const name = w.replace(/\s+-\s+[A-Z]{2,5}$/, '');
    return name.charAt(0).toUpperCase() + name.slice(1).toLowerCase();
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
    const t = this.total();
    return t > 0 ? Math.max(0, (w.actual_qty / t) * 100) : 0;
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
      message: `Added. ${formatNumber(this.inOrder())} on the order.`,
      duration: 2500,
      position: 'bottom',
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
