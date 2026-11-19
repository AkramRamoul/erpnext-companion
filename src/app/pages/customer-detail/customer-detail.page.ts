import type { OnInit } from '@angular/core';
import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import type { RefresherCustomEvent } from '@ionic/angular';
import {
  AlertController,
  IonBackButton,
  IonBadge,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonRefresher,
  IonRefresherContent,
  IonSkeletonText,
  IonSpinner,
  IonTitle,
  IonToolbar,
  NavController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { alertCircleOutline, callOutline, cartOutline, logoWhatsapp, mailOutline } from 'ionicons/icons';

import { initials } from '../../components/initials';
import { CompanyService } from '../../core/company.service';
import type { Customer, CustomerStats, SalesOrder } from '../../core/erpnext.service';
import { ErpnextService } from '../../core/erpnext.service';
import { errorMessage } from '../../core/errors';
import { formatMoney, formatMoneyCompact, formatNumber, formatRelativeDate } from '../../core/format';
import { OrderDraftService } from '../../core/order-draft.service';
import { SessionService } from '../../core/session.service';
import { statusColor } from '../../core/status';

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
    IonList,
    IonListHeader,
    IonItem,
    IonLabel,
    IonBadge,
    IonSkeletonText,
    IonSpinner,
  ],
  template: `
    <ion-header>
      <ion-toolbar color="primary">
        <ion-buttons slot="start"><ion-back-button defaultHref="/tabs/customers"></ion-back-button></ion-buttons>
        <ion-title>{{ customer()?.customer_name ?? name }}</ion-title>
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
      } @else if (!customer()) {
        <div class="state"><ion-spinner name="crescent"></ion-spinner></div>
      } @else {
        @let c = customer()!;
        <section class="head">
          <div class="avatar">{{ initials(c.customer_name) }}</div>
          <h1>{{ c.customer_name }}</h1>
          <p>{{ c.customer_group }} · {{ c.territory }}</p>
          <div class="contact">
            @if (phone(c); as p) {
              <a [href]="'tel:' + p" class="chip"><ion-icon name="call-outline"></ion-icon> Call</a>
              <a [href]="'https://wa.me/' + p.replace('+', '')" target="_blank" rel="noopener" class="chip">
                <ion-icon name="logo-whatsapp"></ion-icon> WhatsApp
              </a>
            }
            @if (c.email_id) {
              <a [href]="'mailto:' + c.email_id" class="chip"><ion-icon name="mail-outline"></ion-icon> Email</a>
            }
          </div>
        </section>

        <div class="stats">
          <div>
            <span>Lifetime sales</span>
            @if (stats(); as s) {
              <strong class="num">{{ compact(s.orderTotal) }}</strong>
            } @else {
              <ion-skeleton-text animated></ion-skeleton-text>
            }
          </div>
          <div>
            <span>Orders</span>
            @if (stats(); as s) {
              <strong class="num">{{ fmt(s.orderCount) }}</strong>
            } @else {
              <ion-skeleton-text animated></ion-skeleton-text>
            }
          </div>
          <div [class.due]="(stats()?.outstanding ?? 0) > 0">
            <span>Unpaid invoices</span>
            @if (stats(); as s) {
              <strong class="num">{{ compact(s.outstanding) }}</strong>
            } @else {
              <ion-skeleton-text animated></ion-skeleton-text>
            }
          </div>
        </div>

        <div class="cta">
          <ion-button expand="block" (click)="newOrder()">
            <ion-icon slot="start" name="cart-outline"></ion-icon> New order for {{ firstWord(c.customer_name) }}
          </ion-button>
        </div>

        <ion-list inset>
          <ion-list-header><ion-label>Recent orders</ion-label></ion-list-header>
          @if (orders() === null) {
            <ion-item lines="none"><ion-spinner name="dots"></ion-spinner></ion-item>
          } @else {
            @for (so of orders()!; track so.name) {
              <ion-item button [detail]="false" (click)="openOrder(so)">
                <ion-label>
                  <h3 class="num">{{ so.name }}</h3>
                  <p>{{ relDate(so.transaction_date) }}</p>
                </ion-label>
                <div slot="end" class="end">
                  <span class="num amount">{{ formatMoney(so.grand_total, so.currency) }}</span>
                  <ion-badge class="pill" [color]="statusColor(so.status)">{{ so.status }}</ion-badge>
                </div>
              </ion-item>
            } @empty {
              <ion-item lines="none"><ion-label color="medium">No orders yet.</ion-label></ion-item>
            }
          }
        </ion-list>
      }
    </ion-content>
  `,
  styles: [
    `
      .head {
        display: flex;
        flex-direction: column;
        align-items: center;
        text-align: center;
        padding: 24px 16px 8px;
      }
      .avatar {
        width: 72px;
        height: 72px;
        border-radius: 50%;
        display: flex;
        align-items: center;
        justify-content: center;
        background: var(--ion-color-primary);
        color: var(--ion-color-primary-contrast);
        font-size: 26px;
        font-weight: 700;
      }
      h1 {
        margin: 12px 0 2px;
        font-size: 22px;
        font-weight: 700;
      }
      .head p {
        margin: 0;
        color: var(--ion-color-medium);
        font-size: 14px;
      }
      .contact {
        display: flex;
        gap: 8px;
        margin-top: 12px;
        flex-wrap: wrap;
        justify-content: center;
      }
      .chip {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 8px 14px;
        border-radius: 999px;
        background: var(--ion-color-light);
        color: var(--ion-color-primary);
        text-decoration: none;
        font-size: 14px;
        font-weight: 600;
      }
      .stats {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 8px;
        margin: 16px;
        padding: 14px;
        border-radius: 14px;
        background: var(--ion-color-light);
      }
      .stats div {
        display: flex;
        flex-direction: column;
        gap: 4px;
        min-width: 0;
      }
      .stats span {
        font-size: 12px;
        color: var(--ion-color-medium);
      }
      .stats strong {
        font-size: 17px;
      }
      .stats .due strong {
        color: var(--ion-color-danger);
      }
      .cta {
        padding: 0 16px;
      }
      h3 {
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
export class CustomerDetailPage implements OnInit {
  private readonly erp = inject(ErpnextService);
  private readonly session = inject(SessionService);
  private readonly nav = inject(NavController);
  private readonly alerts = inject(AlertController);
  private readonly draft = inject(OrderDraftService);
  private readonly company = inject(CompanyService);

  readonly name = inject(ActivatedRoute).snapshot.paramMap.get('name') ?? '';
  readonly customer = signal<Customer | null>(null);
  readonly stats = signal<CustomerStats | null>(null);
  readonly orders = signal<SalesOrder[] | null>(null);
  readonly error = signal<string | null>(null);

  readonly initials = initials;
  readonly formatMoney = formatMoney;
  readonly relDate = formatRelativeDate;
  readonly statusColor = statusColor;
  readonly fmt = formatNumber;

  constructor() {
    addIcons({ alertCircleOutline, callOutline, cartOutline, logoWhatsapp, mailOutline });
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
        header: 'Switch customer?',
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
