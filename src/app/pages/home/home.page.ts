import { Component, computed, inject, signal } from '@angular/core';
import type { RefresherCustomEvent, SegmentCustomEvent, ViewWillEnter } from '@ionic/angular';
import {
  ActionSheetController,
  IonAvatar,
  IonBadge,
  IonButton,
  IonButtons,
  IonCard,
  IonCardContent,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonRefresher,
  IonRefresherContent,
  IonSegment,
  IonSegmentButton,
  IonSkeletonText,
  IonSpinner,
  IonTitle,
  IonToolbar,
  ModalController,
  NavController,
  ToastController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  addOutline,
  alertCircleOutline,
  arrowDown,
  arrowUp,
  barcodeOutline,
  businessOutline,
  cartOutline,
  chevronDown,
  documentTextOutline,
  timeOutline,
} from 'ionicons/icons';

import { initials } from '../../components/initials';
import type { ChartBucket } from '../../components/sales-chart.component';
import { SalesChartComponent } from '../../components/sales-chart.component';
import { ScannerComponent } from '../../components/scanner.modal';
import { CompanyService } from '../../core/company.service';
import type { SalesOrder, SalesPoint, UserProfile } from '../../core/erpnext.service';
import { ErpnextService, isoDate } from '../../core/erpnext.service';
import { errorMessage } from '../../core/errors';
import { formatDate, formatMoney, formatMoneyCompact, formatNumber, formatRelativeDate } from '../../core/format';
import { warn } from '../../core/haptics';
import { OrderDraftService } from '../../core/order-draft.service';
import { SessionService } from '../../core/session.service';
import { statusColor } from '../../core/status';

type Range = '7' | '30' | '90';

interface Kpis {
  total: number;
  orders: number;
  prevTotal: number;
  prevOrders: number;
}

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [
    IonHeader,
    IonToolbar,
    IonTitle,
    IonButtons,
    IonButton,
    IonIcon,
    IonAvatar,
    IonContent,
    IonRefresher,
    IonRefresherContent,
    IonSegment,
    IonSegmentButton,
    IonCard,
    IonCardContent,
    IonList,
    IonListHeader,
    IonItem,
    IonLabel,
    IonBadge,
    IonSkeletonText,
    IonSpinner,
    SalesChartComponent,
  ],
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar color="primary">
        <ion-title>Home</ion-title>
        <ion-buttons slot="end">
          <ion-button (click)="openSettings()" aria-label="Settings and profile">
            <ion-avatar class="me">{{ initials(profile()?.fullName) }}</ion-avatar>
          </ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>

    <ion-content>
      <ion-refresher slot="fixed" (ionRefresh)="onRefresh($event)">
        <ion-refresher-content></ion-refresher-content>
      </ion-refresher>

      <section class="hello">
        <h1>{{ greeting() }}{{ profile() ? ', ' + firstName() : '' }}</h1>
        @if (company.companies().length > 1) {
          <button class="company" (click)="switchCompany()">
            <ion-icon name="business-outline"></ion-icon>
            {{ company.current()?.name }}
            <ion-icon name="chevron-down"></ion-icon>
          </button>
        } @else if (company.current()) {
          <p class="company static"><ion-icon name="business-outline"></ion-icon> {{ company.current()?.name }}</p>
        }
      </section>

      <section class="actions">
        <button class="action primary" (click)="newOrder()">
          <ion-icon [name]="draft.lineCount() ? 'cart-outline' : 'add-outline'"></ion-icon>
          <span>{{ draft.lineCount() ? 'Continue order' : 'New order' }}</span>
          @if (draft.lineCount()) {
            <ion-badge color="light" class="pill">{{ draft.lineCount() }}</ion-badge>
          }
        </button>
        <button class="action" (click)="scan()">
          <ion-icon name="barcode-outline"></ion-icon>
          <span>Scan item</span>
        </button>
      </section>

      @if (error()) {
        <div class="state">
          <ion-icon class="state-icon" name="alert-circle-outline"></ion-icon>
          <p>{{ error() }}</p>
          <ion-button fill="outline" (click)="load()">Retry</ion-button>
        </div>
      } @else {
        <ion-card class="sales">
          <ion-card-content>
            <div class="sales-head">
              <span class="eyebrow">Sales</span>
              <ion-segment [value]="range()" (ionChange)="onRange($event)" class="range">
                <ion-segment-button value="7"><ion-label>7D</ion-label></ion-segment-button>
                <ion-segment-button value="30"><ion-label>30D</ion-label></ion-segment-button>
                <ion-segment-button value="90"><ion-label>90D</ion-label></ion-segment-button>
              </ion-segment>
            </div>

            @if (kpis(); as k) {
              <div class="hero num">{{ money(k.total) }}</div>
              <div
                class="delta"
                [class.up]="delta(k.total, k.prevTotal) > 0"
                [class.down]="delta(k.total, k.prevTotal) < 0"
              >
                @if (k.prevTotal > 0) {
                  <ion-icon [name]="delta(k.total, k.prevTotal) >= 0 ? 'arrow-up' : 'arrow-down'"></ion-icon>
                  {{ pctText(delta(k.total, k.prevTotal)) }} vs previous {{ range() }} days
                } @else {
                  <span>No sales in the previous {{ range() }} days</span>
                }
              </div>
              <app-sales-chart [buckets]="buckets()" [currency]="company.currency()"></app-sales-chart>
              @if (anchor()) {
                <p class="stale">
                  <ion-icon name="time-outline"></ion-icon>
                  <span>
                    Showing the {{ range() }} days up to {{ formatDate(anchor()) }}.
                    <button class="link" (click)="setAnchor(null)">Back to today</button>
                  </span>
                </p>
              } @else if (k.orders === 0 && lastSale()) {
                <p class="stale">
                  <ion-icon name="time-outline"></ion-icon>
                  <span>
                    No submitted orders in this period. The last one was {{ formatDate(lastSale()) }}.
                    <button class="link" (click)="setAnchor(lastSale())">
                      Show up to {{ formatDate(lastSale()) }}
                    </button>
                  </span>
                </p>
              }
              <div class="stats num">
                <div>
                  <span>Orders</span><strong>{{ fmt(k.orders) }}</strong>
                </div>
                <div>
                  <span>Avg. order</span><strong>{{ k.orders ? compact(k.total / k.orders) : '—' }}</strong>
                </div>
                <div>
                  <span>Per day</span><strong>{{ compact(k.total / +range()) }}</strong>
                </div>
              </div>
            } @else {
              <ion-skeleton-text animated class="sk-hero"></ion-skeleton-text>
              <ion-skeleton-text animated class="sk-chart"></ion-skeleton-text>
            }
          </ion-card-content>
        </ion-card>

        <div class="tiles">
          <button class="tile" (click)="openOrders('To Deliver and Bill')">
            <span>Open orders</span>
            <strong class="num">{{ counts() ? compact2(counts()!.open) : '…' }}</strong>
          </button>
          <button class="tile" [class.warn]="(counts()?.overdue ?? 0) > 0" (click)="openOrders('To Deliver and Bill')">
            <span>Past delivery date</span>
            <strong class="num">{{ counts() ? compact2(counts()!.overdue) : '…' }}</strong>
          </button>
          <button class="tile" (click)="openOrders('Draft')">
            <span>Drafts</span>
            <strong class="num">{{ counts() ? compact2(counts()!.drafts) : '…' }}</strong>
          </button>
        </div>

        <ion-list inset class="recent">
          <ion-list-header>
            <ion-label>Recent orders</ion-label>
            <ion-button size="small" (click)="openOrders('')">See all</ion-button>
          </ion-list-header>
          @if (recent() === null) {
            <ion-item lines="none"><ion-spinner name="dots"></ion-spinner></ion-item>
          } @else if (recent()!.length === 0) {
            <ion-item lines="none"><ion-label color="medium">No orders yet.</ion-label></ion-item>
          }
          @for (so of recent() ?? []; track so.name) {
            <ion-item button (click)="openOrder(so)" [detail]="false">
              <ion-label>
                <h3>{{ so.customer_name || so.customer }}</h3>
                <p>{{ so.name }} · {{ relDate(so.transaction_date) }}</p>
              </ion-label>
              <div slot="end" class="end">
                <span class="num amount">{{ formatMoney(so.grand_total, so.currency) }}</span>
                <ion-badge class="pill" [color]="statusColor(so.status)">{{ so.status }}</ion-badge>
              </div>
            </ion-item>
          }
        </ion-list>
      }
    </ion-content>
  `,
  styles: [
    `
      .me {
        width: 32px;
        height: 32px;
        display: flex;
        align-items: center;
        justify-content: center;
        background: rgba(255, 255, 255, 0.22);
        color: #fff;
        font-size: 13px;
        font-weight: 700;
      }
      .hello {
        padding: 20px 16px 4px;
        background: var(--ion-color-primary);
        color: var(--ion-color-primary-contrast);
        padding-bottom: 56px;
        margin-bottom: -40px;
      }
      .hello h1 {
        margin: 0 0 6px;
        font-size: 24px;
        font-weight: 700;
        letter-spacing: -0.01em;
      }
      .company {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 4px 10px 4px 8px;
        margin: 0;
        border-radius: 999px;
        border: 0;
        background: rgba(255, 255, 255, 0.16);
        color: inherit;
        font-size: 13px;
      }
      .company.static {
        background: transparent;
        padding-left: 0;
      }
      .actions {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 10px;
        padding: 0 16px;
        position: relative;
      }
      .action {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 14px;
        border: 0;
        border-radius: 14px;
        background: var(--ion-card-background, var(--ion-item-background, #fff));
        color: var(--ion-text-color);
        box-shadow: 0 2px 10px rgba(0, 0, 0, 0.08);
        font-size: 15px;
        font-weight: 600;
        text-align: left;
      }
      .action ion-icon {
        font-size: 22px;
        color: var(--ion-color-primary);
      }
      .action.primary {
        background: var(--ion-color-primary-shade);
        color: var(--ion-color-primary-contrast);
      }
      .action.primary ion-icon {
        color: inherit;
      }
      .action ion-badge {
        margin-left: auto;
      }

      ion-card.sales {
        margin: 14px 16px 0;
        border-radius: 16px;
      }
      .sales-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
      }
      .eyebrow {
        font-size: 13px;
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.06em;
        color: var(--ion-color-medium);
      }
      .range {
        width: 168px;
      }
      .link {
        padding: 0;
        border: 0;
        background: none;
        color: var(--ion-color-primary);
        font: inherit;
        font-weight: 600;
      }
      .range ion-segment-button {
        min-height: 28px;
        --padding-top: 0;
        --padding-bottom: 0;
        --padding-start: 4px;
        --padding-end: 4px;
        font-size: 12px;
        min-width: 0;
      }
      .hero {
        margin-top: 10px;
        font-size: 30px;
        font-weight: 700;
        color: var(--ion-text-color);
        letter-spacing: -0.02em;
      }
      .delta {
        display: flex;
        align-items: center;
        gap: 4px;
        font-size: 13px;
        color: var(--ion-color-medium);
        margin-bottom: 4px;
      }
      .delta.up ion-icon {
        color: var(--ion-color-success);
      }
      .delta.down ion-icon {
        color: var(--ion-color-danger);
      }
      .stale {
        display: flex;
        gap: 6px;
        align-items: flex-start;
        margin: 4px 0 0;
        font-size: 13px;
        color: var(--ion-color-medium);
      }
      .stale ion-icon {
        flex: none;
        margin-top: 2px;
      }
      .stats {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 8px;
        margin-top: 12px;
        padding-top: 12px;
        border-top: 1px solid var(--ion-background-color-step-150, #eee);
      }
      .stats div {
        display: flex;
        flex-direction: column;
        gap: 2px;
      }
      .stats span {
        font-size: 12px;
        color: var(--ion-color-medium);
      }
      .stats strong {
        font-size: 16px;
        color: var(--ion-text-color);
      }
      .sk-hero {
        width: 55%;
        height: 32px;
        margin: 12px 0;
      }
      .sk-chart {
        width: 100%;
        height: 160px;
        border-radius: 8px;
      }

      .tiles {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 10px;
        padding: 12px 16px 0;
      }
      .tile {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 6px;
        padding: 12px;
        border: 0;
        border-radius: 14px;
        background: var(--ion-card-background, var(--ion-item-background, #fff));
        box-shadow: 0 1px 4px rgba(0, 0, 0, 0.06);
        text-align: left;
        color: var(--ion-text-color);
      }
      .tile span {
        font-size: 12px;
        color: var(--ion-color-medium);
        line-height: 1.2;
        min-height: 2.4em;
      }
      .tile strong {
        font-size: 20px;
        font-weight: 700;
      }
      .tile.warn strong {
        color: var(--ion-color-danger);
      }

      .recent {
        margin-top: 16px;
      }
      .recent h3 {
        font-weight: 500;
      }
      .end {
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        gap: 4px;
      }
      .amount {
        font-weight: 600;
        font-size: 14px;
      }
    `,
  ],
})
export class HomePage implements ViewWillEnter {
  private readonly erp = inject(ErpnextService);
  private readonly session = inject(SessionService);
  private readonly nav = inject(NavController);
  private readonly modals = inject(ModalController);
  private readonly sheets = inject(ActionSheetController);
  private readonly toasts = inject(ToastController);
  readonly company = inject(CompanyService);
  readonly draft = inject(OrderDraftService);

  readonly range = signal<Range>('30');
  readonly profile = signal<UserProfile | null>(null);
  readonly kpis = signal<Kpis | null>(null);
  readonly points = signal<SalesPoint[]>([]);
  readonly counts = signal<{ open: number; overdue: number; drafts: number } | null>(null);
  readonly recent = signal<SalesOrder[] | null>(null);
  readonly lastSale = signal<string | null>(null);
  /** End of the sales window (ISO date); null = today. Lets you look at the latest data when it's old. */
  readonly anchor = signal<string | null>(null);
  readonly error = signal<string | null>(null);

  readonly initials = initials;
  readonly formatMoney = formatMoney;
  readonly formatDate = formatDate;
  readonly relDate = formatRelativeDate;
  readonly statusColor = statusColor;
  readonly fmt = formatNumber;

  readonly firstName = computed(() => (this.profile()?.fullName ?? '').split(/\s+/)[0]);

  /** Daily bars for 7/30 days, weekly bars for 90. */
  readonly buckets = computed<ChartBucket[]>(() => {
    const days = +this.range();
    const step = days > 30 ? 7 : 1;
    const end = this.windowEnd();
    const start = new Date(end);
    start.setDate(start.getDate() - days + 1);

    const out: ChartBucket[] = [];
    const index = new Map<string, number>();
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      const i = Math.floor(index.size / step);
      if (index.size % step === 0) {
        const label =
          step === 1
            ? d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
            : `Week of ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
        out.push({
          label,
          short: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
          value: 0,
          orders: 0,
        });
      }
      index.set(isoDate(d), i);
    }
    for (const p of this.points()) {
      const i = index.get(p.transaction_date);
      if (i === undefined) continue;
      out[i].value += p.base_grand_total;
      out[i].orders += 1;
    }
    return out;
  });

  private loadedOnce = false;
  private req = 0;
  /** Separate from `req` so changing the range doesn't drop in-flight tiles or recent orders. */
  private salesReq = 0;

  constructor() {
    addIcons({
      addOutline,
      alertCircleOutline,
      arrowDown,
      arrowUp,
      barcodeOutline,
      businessOutline,
      cartOutline,
      chevronDown,
      documentTextOutline,
      timeOutline,
    });
  }

  ionViewWillEnter(): void {
    // Fresh numbers when coming back to the tab (e.g. after creating an order).
    void this.load(this.loadedOnce);
    this.loadedOnce = true;
  }

  greeting(): string {
    const h = new Date().getHours();
    return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  }

  /** `quiet` keeps the current numbers on screen while refreshing. */
  async load(quiet = false): Promise<void> {
    const id = ++this.req;
    this.error.set(null);
    if (!quiet) {
      this.kpis.set(null);
      this.counts.set(null);
      this.recent.set(null);
    }
    try {
      if (!this.profile())
        void this.erp.getProfile().then(
          (p) => this.profile.set(p),
          () => undefined,
        );
      const company = await this.company.ensure();
      if (!company) {
        this.error.set('No company is set up in ERPNext yet.');
        return;
      }
      await Promise.all([
        this.loadSales(company.name),
        this.erp.getOrderCounts(company.name).then((c) => id === this.req && this.counts.set(c)),
        this.erp.getSalesOrders({ company: company.name }, 0, 5).then((r) => id === this.req && this.recent.set(r)),
      ]);
    } catch (e) {
      if (id !== this.req || (await this.session.handleAuthError(e))) return;
      this.error.set(errorMessage(e, 'the dashboard'));
    }
  }

  private windowEnd(): Date {
    const a = this.anchor();
    const end = a ? new Date(`${a}T00:00:00`) : new Date();
    end.setHours(0, 0, 0, 0);
    return end;
  }

  private async loadSales(company: string): Promise<void> {
    const id = ++this.salesReq;
    const days = +this.range();
    const end = this.windowEnd();
    const start = new Date(end);
    start.setDate(end.getDate() - days + 1);
    const prevEnd = new Date(start);
    prevEnd.setDate(prevEnd.getDate() - 1);
    const prevStart = new Date(prevEnd);
    prevStart.setDate(prevStart.getDate() - days + 1);

    const [points, prev, last] = await Promise.all([
      this.erp.getSalesPoints(company, isoDate(start), isoDate(end)),
      this.erp.getSalesTotals(company, isoDate(prevStart), isoDate(prevEnd)),
      this.lastSale() ? Promise.resolve(this.lastSale()) : this.erp.getLastSaleDate(company),
    ]);
    if (id !== this.salesReq) return;
    this.points.set(points);
    this.lastSale.set(last);
    this.kpis.set({
      total: points.reduce((s, p) => s + p.base_grand_total, 0),
      orders: points.length,
      prevTotal: prev.total,
      prevOrders: prev.orders,
    });
  }

  onRange(ev: SegmentCustomEvent): void {
    this.range.set((ev.detail.value as Range) ?? '30');
    this.reloadSales();
  }

  setAnchor(date: string | null): void {
    this.anchor.set(date);
    this.reloadSales();
  }

  private reloadSales(): void {
    this.kpis.set(null);
    const company = this.company.current();
    if (!company) return;
    this.loadSales(company.name).catch(async (e) => {
      if (!(await this.session.handleAuthError(e))) this.error.set(errorMessage(e, 'sales'));
    });
  }

  async onRefresh(ev: RefresherCustomEvent): Promise<void> {
    this.lastSale.set(null);
    await this.load(true);
    await ev.target.complete();
  }

  async switchCompany(): Promise<void> {
    const sheet = await this.sheets.create({
      header: 'Work in company',
      buttons: [
        ...this.company.companies().map((c) => ({
          text: c.name + (c.name === this.company.current()?.name ? '  ✓' : ''),
          handler: () => {
            void this.company.select(c.name).then(() => {
              this.lastSale.set(null);
              void this.load();
            });
          },
        })),
        { text: 'Cancel', role: 'cancel' },
      ],
    });
    await sheet.present();
  }

  newOrder(): void {
    void this.nav.navigateForward('/tabs/sales-orders/new');
  }

  async scan(): Promise<void> {
    const m = await this.modals.create({ component: ScannerComponent });
    await m.present();
    const { data, role } = await m.onWillDismiss<string>();
    if (role !== 'scan' || !data) return;
    try {
      const code = await this.erp.findItemByCode(data);
      if (code) {
        void this.nav.navigateForward(['/tabs/items', code]);
        return;
      }
      warn();
      const t = await this.toasts.create({ message: `No item with barcode or code “${data}”.`, duration: 2500 });
      await t.present();
    } catch (e) {
      const t = await this.toasts.create({ message: errorMessage(e, 'that item'), duration: 2500 });
      await t.present();
    }
  }

  openOrders(status: string): void {
    void this.nav.navigateRoot('/tabs/sales-orders', { queryParams: status ? { status } : {} });
  }

  openOrder(so: SalesOrder): void {
    void this.nav.navigateForward(['/tabs/sales-orders', so.name]);
  }

  openSettings(): void {
    void this.nav.navigateForward('/tabs/home/settings');
  }

  money(v: number): string {
    return formatMoney(v, this.company.currency());
  }

  compact(v: number): string {
    return formatMoneyCompact(v, this.company.currency());
  }

  compact2(n: number): string {
    return n >= 10000 ? new Intl.NumberFormat(undefined, { notation: 'compact' }).format(n) : formatNumber(n);
  }

  delta(now: number, prev: number): number {
    return prev > 0 ? (now - prev) / prev : 0;
  }

  pctText(d: number): string {
    return `${Math.abs(d * 100).toFixed(Math.abs(d) < 0.1 ? 1 : 0)}%`;
  }
}
