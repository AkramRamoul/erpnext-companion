import type { OnInit } from '@angular/core';
import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import type { RefresherCustomEvent } from '@ionic/angular';
import {
  AlertController,
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonRefresher,
  IonRefresherContent,
  IonSkeletonText,
  IonTitle,
  IonToolbar,
  NavController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { alertCircleOutline, callOutline, cartOutline, logoWhatsapp, mailOutline } from 'ionicons/icons';

import { initials } from '../../components/initials';
import { StateTagComponent } from '../../components/marks';
import { bandVar, statusBand } from '../../core/bands';
import { CompanyService } from '../../core/company.service';
import type { Customer, CustomerStats, SalesOrder, SalesOrderStatus } from '../../core/erpnext.service';
import { ErpnextService } from '../../core/erpnext.service';
import { errorMessage } from '../../core/errors';
import { formatMoney, formatMoneyCompact, formatNumber, formatRelativeDate } from '../../core/format';
import { OrderDraftService } from '../../core/order-draft.service';
import { SessionService } from '../../core/session.service';
import { TAB_BANDS } from '../tabs/tabs.page';

@Component({
  selector: 'app-customer-detail',
  standalone: true,
  imports: [
    IonHeader,
    IonToolbar,
    IonTitle,
    IonButtons,
    IonBackButton,
    IonButton,
    IonIcon,
    IonContent,
    IonRefresher,
    IonRefresherContent,
    IonSkeletonText,
    StateTagComponent,
  ],
  host: { '[style.--tab-band]': 'tabBand' },
  template: `
    <ion-header class="carton-bar">
      <ion-toolbar>
        <ion-buttons slot="start"
          ><ion-back-button defaultHref="/tabs/customers" text=""></ion-back-button
        ></ion-buttons>
        <ion-title>Patient</ion-title>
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
      } @else if (!customer()) {
        <article class="face" aria-busy="true">
          <div class="face-band">&nbsp;</div>
          <div class="face-body"><ion-skeleton-text animated style="width: 70%; height: 24px"></ion-skeleton-text></div>
        </article>
      } @else {
        @let c = customer()!;
        <article class="face" [style.--band]="tabBand">
          <div class="face-band">
            <span>{{ c.customer_group === 'All Customer Groups' ? 'Patient' : c.customer_group }}</span>
            <span>{{ initials(c.customer_name) }}</span>
          </div>
          <div class="face-body">
            <h1>{{ c.customer_name }}</h1>
            <p class="sub">{{ c.territory === 'All Territories' ? 'No territory set' : c.territory }}</p>

            <dl class="figures">
              <div>
                <dt>Lifetime sales</dt>
                <dd class="num">
                  @if (stats(); as s) {
                    {{ compact(s.orderTotal) }}
                  } @else {
                    <ion-skeleton-text animated></ion-skeleton-text>
                  }
                </dd>
              </div>
              <div>
                <dt>Orders</dt>
                <dd class="num">
                  @if (stats(); as s) {
                    {{ fmt(s.orderCount) }}
                  } @else {
                    <ion-skeleton-text animated></ion-skeleton-text>
                  }
                </dd>
              </div>
              <div [class.due]="(stats()?.outstanding ?? 0) > 0">
                <dt>Unpaid invoices</dt>
                <dd class="num">
                  @if (stats(); as s) {
                    {{ compact(s.outstanding) }}
                  } @else {
                    <ion-skeleton-text animated></ion-skeleton-text>
                  }
                </dd>
              </div>
            </dl>

            @if (phone(c) || c.email_id) {
              <div class="contact">
                @if (phone(c); as p) {
                  <a [href]="'tel:' + p" class="contact-btn"><ion-icon name="call-outline"></ion-icon> Call</a>
                  <a [href]="'https://wa.me/' + p.replace('+', '')" target="_blank" rel="noopener" class="contact-btn">
                    <ion-icon name="logo-whatsapp"></ion-icon> WhatsApp
                  </a>
                }
                @if (c.email_id) {
                  <a [href]="'mailto:' + c.email_id" class="contact-btn"
                    ><ion-icon name="mail-outline"></ion-icon> Email</a
                  >
                }
              </div>
            }
          </div>
        </article>

        <div class="cta">
          <ion-button expand="block" (click)="newOrder()">
            <ion-icon slot="start" name="cart-outline"></ion-icon> New order for {{ firstWord(c.customer_name) }}
          </ion-button>
        </div>

        <section class="panel orders" aria-labelledby="recent">
          <h2 id="recent">Recent orders</h2>
        </section>
        @if (orders() === null) {
          <div class="carton ghost" aria-hidden="true">
            <div><i></i><i></i></div>
            <b></b>
          </div>
        } @else {
          @for (so of orders()!; track so.name) {
            <button
              class="carton"
              type="button"
              [class.inactive]="so.status === 'Cancelled' || so.status === 'Closed'"
              [style.--band]="band(so.status)"
              (click)="openOrder(so)"
            >
              <div>
                <h3 class="num">{{ so.name }}</h3>
                <p class="facts">{{ relDate(so.transaction_date) }}</p>
              </div>
              <div class="end">
                <span class="amount num">{{ formatMoney(so.grand_total, so.currency) }}</span>
                <app-state-tag [status]="so.status"></app-state-tag>
              </div>
            </button>
          } @empty {
            <p class="none">No orders yet.</p>
          }
        }
      }
    </ion-content>
  `,
  styles: [
    `
      .face {
        margin-top: 8px;
      }
      .figures {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 12px;
        margin: 16px 0 0;
        padding-top: 12px;
        border-top: 1px solid var(--rule);
      }
      .figures dt {
        font-size: 0.75rem;
        color: var(--ink-3);
      }
      .figures dd {
        margin: 4px 0 0;
        font-size: 1.25rem;
        font-weight: 900;
        letter-spacing: -0.01em;
      }
      .figures .due dd {
        color: var(--out);
      }
      .contact {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin-top: 14px;
      }
      .contact-btn {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-height: 44px;
        padding: 0 14px;
        border: 1.5px solid var(--rule-ink);
        border-radius: 3px;
        color: var(--ink);
        text-decoration: none;
        font-size: 0.875rem;
        font-weight: 800;
      }
      .cta {
        padding: 0 16px 8px;
      }
      .panel.orders {
        margin-bottom: 8px;
      }
      .amount {
        font-size: 1rem;
        font-weight: 900;
      }
      .none {
        margin: 0 16px 24px;
        color: var(--ink-3);
      }
    `,
  ],
})
export class CustomerDetailPage implements OnInit {
  private readonly erp = inject(ErpnextService);
  private readonly session = inject(SessionService);
  private readonly nav = inject(NavController);
  private readonly alerts = inject(AlertController);
  private readonly draft = inject(OrderDraftService);
  private readonly company = inject(CompanyService);

  readonly tabBand = TAB_BANDS.customers;
  readonly name = inject(ActivatedRoute).snapshot.paramMap.get('name') ?? '';
  readonly customer = signal<Customer | null>(null);
  readonly stats = signal<CustomerStats | null>(null);
  readonly orders = signal<SalesOrder[] | null>(null);
  readonly error = signal<string | null>(null);

  readonly initials = initials;
  readonly formatMoney = formatMoney;
  readonly relDate = formatRelativeDate;
  readonly fmt = formatNumber;

  constructor() {
    addIcons({ alertCircleOutline, callOutline, cartOutline, logoWhatsapp, mailOutline });
  }

  band(status: SalesOrderStatus): string {
    return bandVar(statusBand(status).band);
  }

  ngOnInit(): void {
    void this.load();
    this.company.ensure().catch(() => undefined);
  }

  async load(): Promise<void> {
    this.error.set(null);
    try {
      this.customer.set(await this.erp.getCustomer(this.name));
      // Secondary data: failures leave placeholders rather than hiding the customer.
      this.erp.getCustomerStats(this.name).then(
        (s) => this.stats.set(s),
        () => this.stats.set({ orderCount: 0, orderTotal: 0, outstanding: 0 }),
      );
      this.erp.getSalesOrders({ customer: this.name }, 0, 10).then(
        (o) => this.orders.set(o),
        () => this.orders.set([]),
      );
    } catch (e) {
      if (await this.session.handleAuthError(e)) return;
      this.error.set(errorMessage(e, 'this customer'));
    }
  }

  async onRefresh(ev: RefresherCustomEvent): Promise<void> {
    this.stats.set(null);
    this.orders.set(null);
    await this.load();
    await ev.target.complete();
  }

  /** Digits-only phone, keeping a leading "+", or null for ERPNext's "0"/blank placeholders. */
  phone(c: Customer): string | null {
    const p = (c.mobile_no ?? '').replace(/[^\d+]/g, '');
    return p.replace(/\D/g, '').length >= 6 ? p : null;
  }

  async newOrder(): Promise<void> {
    const c = this.customer();
    if (!c) return;
    const current = this.draft.draft().customer;
    if (this.draft.lineCount() > 0 && current && current.name !== c.name) {
      const a = await this.alerts.create({
        header: 'Switch patient?',
        message: `You have an order in progress for ${current.customer_name}. Its items will move to ${c.customer_name}.`,
        buttons: [
          { text: 'Cancel', role: 'cancel' },
          { text: 'Switch', role: 'confirm' },
        ],
      });
      await a.present();
      if ((await a.onDidDismiss()).role !== 'confirm') return;
    }
    this.draft.setCustomer({ name: c.name, customer_name: c.customer_name });
    void this.nav.navigateForward('/tabs/sales-orders/new');
  }

  openOrder(so: SalesOrder): void {
    void this.nav.navigateForward(['/tabs/sales-orders', so.name]);
  }

  compact(v: number): string {
    return formatMoneyCompact(v, this.company.currency());
  }

  firstWord(s: string): string {
    return s.split(/\s+/)[0] ?? s;
  }
}
