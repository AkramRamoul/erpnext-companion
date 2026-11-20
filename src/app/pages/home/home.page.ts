import { Component, computed, inject, signal } from '@angular/core';
import type { RefresherCustomEvent, ViewWillEnter } from '@ionic/angular';
import {
  ActionSheetController,
  IonButton,
  IonContent,
  IonHeader,
  IonIcon,
  IonRefresher,
  IonRefresherContent,
  IonSkeletonText,
  IonToolbar,
  NavController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { alertCircleOutline, arrowDown, arrowUp, chevronDown, chevronForward, timeOutline } from 'ionicons/icons';

import { initials } from '../../components/initials';
import { StateTagComponent } from '../../components/marks';
import type { ChartBucket } from '../../components/sales-chart.component';
import { SalesChartComponent } from '../../components/sales-chart.component';
import { bandVar, statusBand } from '../../core/bands';
import { CompanyService } from '../../core/company.service';
import type { SalesOrder, SalesOrderStatus, SalesPoint, UserProfile } from '../../core/erpnext.service';
import { ErpnextService, isoDate } from '../../core/erpnext.service';
import { errorMessage } from '../../core/errors';
import { formatDate, formatMoney, formatMoneyCompact, formatNumber, formatRelativeDate } from '../../core/format';
import { OrderDraftService } from '../../core/order-draft.service';
import { SessionService } from '../../core/session.service';
import { TAB_BANDS } from '../tabs/tabs.page';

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
    IonButton,
    IonIcon,
    IonContent,
    IonRefresher,
    IonRefresherContent,
    IonSkeletonText,
    SalesChartComponent,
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

      <header class="page-title today">
        <div>
          <h1>Today</h1>
          @if (company.companies().length > 1) {
            <button class="company" type="button" (click)="switchCompany()">
              {{ company.current()?.name }} <ion-icon name="chevron-down" aria-hidden="true"></ion-icon>
            </button>
          } @else {
            <p>{{ company.current()?.name ?? '' }}</p>
          }
        </div>
        <button class="me" type="button" (click)="openSettings()" aria-label="Settings and profile">
          {{ initials(profile()?.fullName) }}
        </button>
      </header>

      @if (error()) {
        <div class="state">
          <ion-icon class="state-icon" name="alert-circle-outline"></ion-icon>
          <p>{{ error() }}</p>
          <ion-button fill="outline" (click)="load()">Try again</ion-button>
        </div>
      } @else {
        <article class="face" [style.--band]="tabBand">
          <div class="face-band">
            <span>Sales · {{ range() }} days{{ anchor() ? ' to ' + formatDate(anchor()) : '' }}</span>
          </div>
          <div class="face-body">
            <div class="chip-row ranges" role="group" aria-label="Period">
              @for (r of ranges; track r) {
                <button class="chip" type="button" [attr.aria-pressed]="range() === r" (click)="setRange(r)">
                  {{ r }} days
                </button>
              }
            </div>

            @if (kpis(); as k) {
              <div class="count num hero">{{ money(k.total) }}</div>
              <p class="delta" [class.up]="delta(k) > 0" [class.down]="delta(k) < 0">
                @if (k.prevTotal > 0) {
                  <ion-icon [name]="delta(k) >= 0 ? 'arrow-up' : 'arrow-down'" aria-hidden="true"></ion-icon>
                  <strong>{{ pctText(delta(k)) }}</strong> {{ delta(k) >= 0 ? 'more' : 'less' }} than the {{ range() }}
                  days before
                } @else {
                  No sales in the {{ range() }} days before
                }
              </p>
              <app-sales-chart [buckets]="buckets()" [currency]="company.currency()"></app-sales-chart>
              @if (anchor()) {
                <p class="note">
                  <ion-icon name="time-outline" aria-hidden="true"></ion-icon>
                  <span>
                    Showing the {{ range() }} days up to {{ formatDate(anchor()) }}.
                    <button class="link" type="button" (click)="setAnchor(null)">Back to today</button>
                  </span>
                </p>
              } @else if (k.orders === 0 && lastSale()) {
                <p class="note">
                  <ion-icon name="time-outline" aria-hidden="true"></ion-icon>
                  <span>
                    No submitted orders in this period. The last one was {{ formatDate(lastSale()) }}.
                    <button class="link" type="button" (click)="setAnchor(lastSale())">
                      Show up to {{ formatDate(lastSale()) }}
                    </button>
                  </span>
                </p>
              }
              <dl class="figures">
                <div>
                  <dt>Orders</dt>
                  <dd class="num">{{ fmt(k.orders) }}</dd>
                </div>
                <div>
                  <dt>Average order</dt>
                  <dd class="num">{{ k.orders ? compact(k.total / k.orders) : '—' }}</dd>
                </div>
                <div>
                  <dt>Per day</dt>
                  <dd class="num">{{ compact(k.total / +range()) }}</dd>
                </div>
              </dl>
            } @else {
              <ion-skeleton-text animated class="sk-hero"></ion-skeleton-text>
              <ion-skeleton-text animated class="sk-chart"></ion-skeleton-text>
            }
          </div>
        </article>

        @if (draft.lineCount()) {
          <button class="carton resume" type="button" (click)="newOrder()">
            <div>
              <h2>Order in progress</h2>
              <p class="facts">
                {{ draft.draft().customer?.customer_name ?? 'No patient chosen yet' }} · {{ draft.lineCount() }}
                {{ draft.lineCount() === 1 ? 'line' : 'lines' }}
              </p>
            </div>
            <div class="end"><span class="unit">Resume</span></div>
          </button>
        }

        <section class="panel" aria-labelledby="orders-h">
          <h2 id="orders-h">Orders to act on</h2>
          <button class="line" type="button" (click)="openOrders('To Deliver and Bill')">
            <span>Open, to deliver and bill</span>
            <span class="big num">{{ counts() ? compactCount(counts()!.open) : '…' }}</span>
          </button>
          <button class="line" type="button" (click)="openOrders('To Deliver and Bill')">
            <span>Past their delivery date</span>
            <span class="big num" [class.late]="(counts()?.overdue ?? 0) > 0">
              {{ counts() ? compactCount(counts()!.overdue) : '…' }}
            </span>
          </button>
          <button class="line" type="button" (click)="openOrders('Draft')">
            <span>Drafts not submitted</span>
            <span class="big num">{{ counts() ? compactCount(counts()!.drafts) : '…' }}</span>
          </button>
        </section>

        <section class="panel recent-h" aria-labelledby="recent-h">
          <h2 id="recent-h">Latest orders</h2>
        </section>
        @if (recent() === null) {
          @for (g of [1, 2, 3]; track g) {
            <div class="carton ghost" aria-hidden="true">
              <div><i></i><i></i></div>
              <b></b>
            </div>
          }
        } @else {
          @for (so of recent()!; track so.name) {
            <button class="carton" type="button" [style.--band]="band(so.status)" (click)="openOrder(so)">
              <div>
                <h3>{{ so.customer_name || so.customer }}</h3>
                <p class="facts num">{{ so.name }} · {{ relDate(so.transaction_date) }}</p>
              </div>
              <div class="end">
                <span class="amount num">{{ formatMoney(so.grand_total, so.currency) }}</span>
                <app-state-tag [status]="so.status"></app-state-tag>
              </div>
            </button>
          } @empty {
            <p class="none">No orders yet.</p>
          }
          <div class="all">
            <ion-button fill="outline" expand="block" (click)="openOrders('')">All orders</ion-button>
          </div>
        }
      }
    </ion-content>
  `,
  styles: [
    `
      .today {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 12px;
      }
      .company {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        min-height: 36px;
        margin-top: 2px;
        padding: 0;
        border: 0;
        background: none;
        color: var(--ink-2);
        font: inherit;
        font-size: 0.875rem;
        font-weight: 700;
        cursor: pointer;
      }
      .me {
        flex: none;
        width: 48px;
        height: 48px;
        border: 1.5px solid var(--rule-ink);
        border-radius: 3px;
        background: var(--carton);
        color: var(--ink);
        font: inherit;
        font-weight: 900;
        cursor: pointer;
      }
      .ranges {
        padding: 0 0 12px;
      }
      .ranges .chip {
        min-height: 36px;
      }
      .hero {
        font-size: 2.25rem;
      }
      .delta {
        display: flex;
        align-items: center;
        gap: 4px;
        margin: 6px 0 4px;
        font-size: 0.8125rem;
        color: var(--ink-2);
      }
      .delta.up ion-icon {
        color: var(--ok);
      }
      .delta.down ion-icon {
        color: var(--out);
      }
      .note {
        display: flex;
        gap: 6px;
        align-items: flex-start;
        margin: 4px 0 0;
        font-size: 0.8125rem;
        color: var(--ink-2);
      }
      .note ion-icon {
        flex: none;
        margin-top: 2px;
      }
      .link {
        padding: 0;
        border: 0;
        background: none;
        color: var(--ink);
        font: inherit;
        font-weight: 800;
        text-decoration: underline;
        text-underline-offset: 3px;
        cursor: pointer;
      }
      .figures {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 12px;
        margin: 14px 0 0;
        padding-top: 12px;
        border-top: 1px solid var(--rule);
      }
      .figures dt {
        font-size: 0.75rem;
        color: var(--ink-3);
      }
      .figures dd {
        margin: 4px 0 0;
        font-size: 1.0625rem;
        font-weight: 900;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .sk-hero {
        width: 60%;
        height: 36px;
      }
      .sk-chart {
        height: 160px;
        margin-top: 12px;
      }
      .resume {
        --band: var(--ink);
        border: 1.5px dashed var(--rule-ink);
      }
      .big {
        font-size: 1.5rem;
        font-weight: 900 !important;
      }
      .big.late {
        color: var(--out);
      }
      .recent-h {
        margin-bottom: 8px;
      }
      .amount {
        font-size: 1rem;
        font-weight: 900;
      }
      .none {
        margin: 0 16px;
        color: var(--ink-3);
      }
      .all {
        padding: 4px 16px 24px;
      }
    `,
  ],
})
export class HomePage implements ViewWillEnter {
  private readonly erp = inject(ErpnextService);
  private readonly session = inject(SessionService);
  private readonly nav = inject(NavController);
  private readonly sheets = inject(ActionSheetController);
  readonly company = inject(CompanyService);
  readonly draft = inject(OrderDraftService);

  readonly tabBand = TAB_BANDS.home;
  readonly ranges: Range[] = ['7', '30', '90'];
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
    addIcons({ alertCircleOutline, arrowDown, arrowUp, chevronDown, chevronForward, timeOutline });
  }

  band(status: SalesOrderStatus): string {
    return bandVar(statusBand(status).band);
  }

  setRange(r: Range): void {
    if (r === this.range()) return;
    this.range.set(r);
    this.reloadSales();
  }

  delta(k: Kpis): number {
    return k.prevTotal > 0 ? (k.total - k.prevTotal) / k.prevTotal : 0;
  }

  compactCount(n: number): string {
    return n >= 10000 ? new Intl.NumberFormat(undefined, { notation: 'compact' }).format(n) : formatNumber(n);
  }

  ionViewWillEnter(): void {
    // Fresh numbers when coming back to the tab (e.g. after creating an order).
    void this.load(this.loadedOnce);
    this.loadedOnce = true;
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

  pctText(d: number): string {
    return `${Math.abs(d * 100).toFixed(Math.abs(d) < 0.1 ? 1 : 0)}%`;
  }
}
