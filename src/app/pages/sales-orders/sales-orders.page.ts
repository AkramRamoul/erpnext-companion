import type { OnInit } from '@angular/core';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import type {
  InfiniteScrollCustomEvent,
  RefresherCustomEvent,
  SearchbarCustomEvent,
  SegmentCustomEvent,
  ViewWillEnter,
} from '@ionic/angular';
import {
  IonBadge,
  IonButton,
  IonContent,
  IonFab,
  IonFabButton,
  IonHeader,
  IonIcon,
  IonInfiniteScroll,
  IonInfiniteScrollContent,
  IonItem,
  IonLabel,
  IonList,
  IonRefresher,
  IonRefresherContent,
  IonSearchbar,
  IonSegment,
  IonSegmentButton,
  IonSpinner,
  IonTitle,
  IonToolbar,
  NavController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { add, alertCircleOutline, cartOutline, receiptOutline } from 'ionicons/icons';

import { CompanyService } from '../../core/company.service';
import type { SalesOrder, SalesOrderFilters, SalesOrderStatus } from '../../core/erpnext.service';
import { ErpnextService, today } from '../../core/erpnext.service';
import { errorMessage } from '../../core/errors';
import { formatMoney, formatRelativeDate } from '../../core/format';
import { OrderDraftService } from '../../core/order-draft.service';
import { SessionService } from '../../core/session.service';
import { isOpen, statusColor } from '../../core/status';

const PAGE_SIZE = 20;

const STATUS_TABS: { label: string; value: SalesOrderStatus | '' }[] = [
  { label: 'All', value: '' },
  { label: 'To Deliver & Bill', value: 'To Deliver and Bill' },
  { label: 'To Deliver', value: 'To Deliver' },
  { label: 'To Bill', value: 'To Bill' },
  { label: 'Draft', value: 'Draft' },
  { label: 'Completed', value: 'Completed' },
  { label: 'Cancelled', value: 'Cancelled' },
];

@Component({
  selector: 'app-sales-orders',
  standalone: true,
  imports: [
    IonHeader,
    IonToolbar,
    IonTitle,
    IonSearchbar,
    IonSegment,
    IonSegmentButton,
    IonContent,
    IonRefresher,
    IonRefresherContent,
    IonList,
    IonItem,
    IonLabel,
    IonBadge,
    IonButton,
    IonIcon,
    IonFab,
    IonFabButton,
    IonSpinner,
    IonInfiniteScroll,
    IonInfiniteScrollContent,
  ],
  template: `
    <ion-header>
      <ion-toolbar color="primary">
        <ion-title>Sales Orders</ion-title>
      </ion-toolbar>
      <ion-toolbar>
        <ion-searchbar
          placeholder="Customer or order number"
          [debounce]="400"
          (ionInput)="onSearch($event)"
        ></ion-searchbar>
      </ion-toolbar>
      <ion-toolbar>
        <ion-segment scrollable [value]="status" (ionChange)="onStatusChange($event)">
          @for (t of statusTabs; track t.value) {
            <ion-segment-button [value]="t.value">
              <ion-label>{{ t.label }}</ion-label>
            </ion-segment-button>
          }
        </ion-segment>
      </ion-toolbar>
    </ion-header>

    <ion-content>
      <ion-refresher slot="fixed" (ionRefresh)="onRefresh($event)">
        <ion-refresher-content></ion-refresher-content>
      </ion-refresher>

      @if (draft.lineCount()) {
        <button class="resume" (click)="newOrder()">
          <ion-icon name="cart-outline"></ion-icon>
          <span>
            <strong>Order in progress</strong>
            {{ draft.draft().customer?.customer_name ?? 'No customer yet' }} · {{ draft.lineCount() }}
            {{ draft.lineCount() === 1 ? 'line' : 'lines' }}
          </span>
          <span class="go">Resume</span>
        </button>
      }

      @if (error()) {
        <div class="state">
          <ion-icon class="state-icon" name="alert-circle-outline"></ion-icon>
          <p>{{ error() }}</p>
          <ion-button fill="outline" (click)="reload()">Retry</ion-button>
        </div>
      } @else if (loading() && orders().length === 0) {
        <div class="state"><ion-spinner name="crescent"></ion-spinner></div>
      } @else if (!loading() && orders().length === 0) {
        <div class="state">
          <ion-icon class="state-icon" name="receipt-outline"></ion-icon>
          <p>No sales orders found.</p>
        </div>
      }

      <ion-list>
        @for (so of orders(); track so.name) {
          <ion-item button [detail]="false" (click)="open(so)">
            <ion-label>
              <h2>{{ so.customer_name || so.customer }}</h2>
              <p>{{ so.name }} · {{ relDate(so.transaction_date) }}</p>
              @if (so.delivery_date && isOpen(so.status)) {
                <p [class.late]="so.delivery_date < todayIso">Deliver by {{ relDate(so.delivery_date) }}</p>
              }
            </ion-label>
            <div slot="end" class="end">
              <span class="total num">{{ formatMoney(so.grand_total, so.currency) }}</span>
              <ion-badge class="pill" [color]="statusColor(so.status)">{{ so.status }}</ion-badge>
            </div>
          </ion-item>
        }
      </ion-list>

      <ion-infinite-scroll [disabled]="done() || loading()" (ionInfinite)="loadMore($event)">
        <ion-infinite-scroll-content></ion-infinite-scroll-content>
      </ion-infinite-scroll>

      <ion-fab slot="fixed" vertical="bottom" horizontal="end">
        <ion-fab-button (click)="newOrder()" aria-label="New sales order">
          <ion-icon name="add"></ion-icon>
        </ion-fab-button>
      </ion-fab>
    </ion-content>
  `,
  styles: [
    `
      ion-label h2 {
        font-weight: 500;
      }
      .end {
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        gap: 6px;
      }
      .total {
        color: var(--ion-text-color);
        font-weight: 600;
        font-size: 15px;
      }
      .late {
        color: var(--ion-color-danger) !important;
      }
      .resume {
        display: flex;
        align-items: center;
        gap: 12px;
        width: calc(100% - 24px);
        margin: 12px;
        padding: 12px 14px;
        border: 0;
        border-radius: 12px;
        background: var(--ion-color-primary);
        color: var(--ion-color-primary-contrast);
        text-align: left;
        font-size: 13px;
      }
      .resume ion-icon {
        font-size: 24px;
        flex: none;
      }
      .resume span {
        display: flex;
        flex-direction: column;
        flex: 1;
        min-width: 0;
      }
      .resume strong {
        font-size: 15px;
      }
      .resume .go {
        flex: none;
        font-weight: 700;
        font-size: 14px;
      }
      ion-list {
        padding-bottom: 72px;
      }
    `,
  ],
})
export class SalesOrdersPage implements OnInit, ViewWillEnter {
  private readonly erp = inject(ErpnextService);
  private readonly session = inject(SessionService);
  private readonly nav = inject(NavController);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly company = inject(CompanyService);
  readonly draft = inject(OrderDraftService);

  readonly statusTabs = STATUS_TABS;
  readonly orders = signal<SalesOrder[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly done = signal(false);

  readonly formatMoney = formatMoney;
  readonly relDate = formatRelativeDate;
  readonly statusColor = statusColor;
  readonly isOpen = isOpen;
  readonly todayIso = today();

  status: SalesOrderStatus | '' = '';
  private search = '';
  /** Increments on every fresh load so stale responses are ignored. */
  private requestId = 0;
  private entered = false;

  ngOnInit(): void {
    // Home tiles link here with ?status=...
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((q) => {
      const s = (q.get('status') ?? '') as SalesOrderStatus | '';
      if (this.entered && s === this.status) return;
      this.status = STATUS_TABS.some((t) => t.value === s) ? s : '';
      this.orders.set([]);
      void this.reload();
    });
  }

  ionViewWillEnter(): void {
    // Coming back (e.g. after saving or cancelling an order): refresh quietly.
    if (this.entered) void this.reload();
    this.entered = true;
  }

  async reload(): Promise<void> {
    const id = ++this.requestId;
    this.loading.set(true);
    this.error.set(null);
    this.done.set(false);
    try {
      const page = await this.erp.getSalesOrders(await this.filters(), 0, PAGE_SIZE);
      if (id !== this.requestId) return;
      this.orders.set(page);
      this.done.set(page.length < PAGE_SIZE);
    } catch (e) {
      if (id === this.requestId) await this.handleError(e);
    } finally {
      if (id === this.requestId) this.loading.set(false);
    }
  }

  onStatusChange(ev: SegmentCustomEvent): void {
    this.status = (ev.detail.value ?? '') as SalesOrderStatus | '';
    this.orders.set([]);
    void this.reload();
  }

  onSearch(ev: SearchbarCustomEvent): void {
    this.search = ev.detail.value ?? '';
    void this.reload();
  }

  async onRefresh(ev: RefresherCustomEvent): Promise<void> {
    await this.reload();
    await ev.target.complete();
  }

  async loadMore(ev: InfiniteScrollCustomEvent): Promise<void> {
    const id = this.requestId;
    try {
      const page = await this.erp.getSalesOrders(await this.filters(), this.orders().length, PAGE_SIZE);
      if (id !== this.requestId) return;
      this.orders.update((list) => [...list, ...page]);
      if (page.length < PAGE_SIZE) this.done.set(true);
    } catch (e) {
      if (id === this.requestId) await this.handleError(e);
    } finally {
      await ev.target.complete();
    }
  }

  open(so: SalesOrder): void {
    void this.nav.navigateForward(['/tabs/sales-orders', so.name]);
  }

  newOrder(): void {
    void this.nav.navigateForward('/tabs/sales-orders/new');
  }

  private async filters(): Promise<SalesOrderFilters> {
    const company = await this.company.ensure().catch(() => null);
    return {
      status: this.status || undefined,
      search: this.search || undefined,
      company: company?.name,
    };
  }

  private async handleError(e: unknown): Promise<void> {
    if (await this.session.handleAuthError(e)) return;
    this.error.set(errorMessage(e, 'sales orders'));
  }

  constructor() {
    addIcons({ add, alertCircleOutline, cartOutline, receiptOutline });
  }
}
