import type { OnInit } from '@angular/core';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import type {
  InfiniteScrollCustomEvent,
  RefresherCustomEvent,
  SearchbarCustomEvent,
  ViewWillEnter,
} from '@ionic/angular';
import {
  IonButton,
  IonContent,
  IonFab,
  IonFabButton,
  IonHeader,
  IonIcon,
  IonInfiniteScroll,
  IonInfiniteScrollContent,
  IonRefresher,
  IonRefresherContent,
  IonSearchbar,
  IonToolbar,
  NavController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { add, alertCircleOutline, receiptOutline, searchOutline } from 'ionicons/icons';

import { StateTagComponent } from '../../components/marks';
import { bandVar, statusBand } from '../../core/bands';
import { CompanyService } from '../../core/company.service';
import type { SalesOrder, SalesOrderFilters, SalesOrderStatus } from '../../core/erpnext.service';
import { ErpnextService, today } from '../../core/erpnext.service';
import { errorMessage } from '../../core/errors';
import { formatMoney, formatRelativeDate } from '../../core/format';
import { OrderDraftService } from '../../core/order-draft.service';
import { SessionService } from '../../core/session.service';
import { isOpen } from '../../core/status';
import { TAB_BANDS } from '../tabs/tabs.page';

const PAGE_SIZE = 20;

const STATUS_FILTERS: { label: string; value: SalesOrderStatus | '' }[] = [
  { label: 'All', value: '' },
  { label: 'Deliver & bill', value: 'To Deliver and Bill' },
  { label: 'To deliver', value: 'To Deliver' },
  { label: 'To bill', value: 'To Bill' },
  { label: 'Drafts', value: 'Draft' },
  { label: 'Completed', value: 'Completed' },
  { label: 'Cancelled', value: 'Cancelled' },
];

@Component({
  selector: 'app-sales-orders',
  standalone: true,
  imports: [
    IonHeader,
    IonToolbar,
    IonSearchbar,
    IonContent,
    IonRefresher,
    IonRefresherContent,
    IonButton,
    IonIcon,
    IonFab,
    IonFabButton,
    IonInfiniteScroll,
    IonInfiniteScrollContent,
    StateTagComponent,
  ],
  host: { '[style.--tab-band]': 'tabBand' },
  template: `
    <ion-header class="carton-bar slim">
      <ion-toolbar></ion-toolbar>
    </ion-header>

    <ion-content>
      <ion-refresher slot="fixed" (ionRefresh)="onRefresh($event)">
        <ion-refresher-content></ion-refresher-content>
      </ion-refresher>

      <header class="page-title">
        <h1>Orders</h1>
        <p>Sales orders · newest first</p>
      </header>

      <div class="ruled-field" role="search">
        <ion-searchbar
          placeholder="Patient or order number"
          [debounce]="400"
          [searchIcon]="'search-outline'"
          (ionInput)="onSearch($event)"
          aria-label="Search orders by patient or order number"
        ></ion-searchbar>
      </div>

      <nav class="chip-row" aria-label="Filter by status">
        @for (f of filtersList; track f.value) {
          <button
            class="chip"
            type="button"
            [attr.aria-pressed]="status === f.value"
            [style.--band]="f.value ? band(f.value) : null"
            (click)="setStatus(f.value)"
          >
            @if (f.value) {
              <span class="swatch" aria-hidden="true"></span>
            }
            {{ f.label }}
          </button>
        }
      </nav>

      @if (draft.lineCount()) {
        <button class="carton resume" type="button" (click)="newOrder()">
          <div>
            <h2>Order in progress</h2>
            <p class="facts">
              {{ draft.draft().customer?.customer_name ?? 'No patient chosen yet' }} · {{ draft.lineCount() }}
              {{ draft.lineCount() === 1 ? 'line' : 'lines' }}
            </p>
          </div>
          <div class="end">
            <span class="count num">{{ money(draft.total()) }}</span>
            <span class="unit">Resume</span>
          </div>
        </button>
      }

      @if (error()) {
        <div class="state">
          <ion-icon class="state-icon" name="alert-circle-outline"></ion-icon>
          <p>{{ error() }}</p>
          <ion-button fill="outline" (click)="reload()">Try again</ion-button>
        </div>
      } @else if (loading() && orders().length === 0) {
        @for (g of ghosts; track g) {
          <div class="carton ghost" aria-hidden="true">
            <div><i></i><i></i></div>
            <b></b>
          </div>
        }
      } @else if (!loading() && orders().length === 0) {
        <div class="state">
          <ion-icon class="state-icon" name="receipt-outline"></ion-icon>
          <strong>No orders here</strong>
          <p>{{ search ? 'Nothing matches “' + search + '”.' : 'No orders with this status.' }}</p>
        </div>
      }

      <div role="list" class="list">
        @for (so of orders(); track so.name) {
          <button
            class="carton"
            role="listitem"
            type="button"
            [class.inactive]="so.status === 'Cancelled' || so.status === 'Closed'"
            [style.--band]="band(so.status)"
            (click)="open(so)"
          >
            <div>
              <h2>{{ so.customer_name || so.customer }}</h2>
              <p class="facts num">{{ so.name }} · {{ relDate(so.transaction_date) }}</p>
              @if (so.delivery_date && isOpen(so.status) && so.delivery_date < todayIso) {
                <p class="facts late">Due {{ relDate(so.delivery_date) }}</p>
              }
            </div>
            <div class="end">
              <span class="amount num">{{ formatMoney(so.grand_total, so.currency) }}</span>
              <app-state-tag [status]="so.status"></app-state-tag>
            </div>
          </button>
        }
      </div>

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
      .amount {
        font-size: 1rem;
        font-weight: 900;
        letter-spacing: -0.01em;
      }
      .late {
        color: var(--out);
        font-weight: 700;
      }
      .resume {
        --band: var(--ink);
        border: 1.5px dashed var(--rule-ink);
      }
      .resume .count {
        font-size: 1.125rem;
      }
      .list {
        padding-bottom: 88px;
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

  readonly tabBand = TAB_BANDS['sales-orders'];
  readonly filtersList = STATUS_FILTERS;
  readonly ghosts = [1, 2, 3, 4, 5];
  readonly orders = signal<SalesOrder[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly done = signal(false);

  readonly formatMoney = formatMoney;
  readonly relDate = formatRelativeDate;
  readonly isOpen = isOpen;
  readonly todayIso = today();

  status: SalesOrderStatus | '' = '';
  search = '';
  /** Increments on every fresh load so stale responses are ignored. */
  private requestId = 0;
  private entered = false;

  constructor() {
    addIcons({ add, alertCircleOutline, receiptOutline, searchOutline });
  }

  ngOnInit(): void {
    // Today's tiles link here with ?status=...
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((q) => {
      const s = (q.get('status') ?? '') as SalesOrderStatus | '';
      if (this.entered && s === this.status) return;
      this.status = STATUS_FILTERS.some((t) => t.value === s) ? s : '';
      this.orders.set([]);
      void this.reload();
    });
  }

  ionViewWillEnter(): void {
    // Coming back (e.g. after saving or cancelling an order): refresh quietly.
    if (this.entered) void this.reload();
    this.entered = true;
  }

  band(status: SalesOrderStatus): string {
    return bandVar(statusBand(status).band);
  }

  money(v: number): string {
    return formatMoney(v, this.company.currency());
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

  setStatus(value: SalesOrderStatus | ''): void {
    if (value === this.status) return;
    this.status = value;
    this.orders.set([]);
    void this.reload();
  }

  onSearch(ev: SearchbarCustomEvent): void {
    this.search = (ev.detail.value ?? '').trim();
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
}
