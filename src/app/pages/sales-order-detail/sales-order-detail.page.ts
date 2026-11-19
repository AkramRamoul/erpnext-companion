import type { OnInit } from '@angular/core';
import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import type { RefresherCustomEvent } from '@ionic/angular';
import {
  AlertController,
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
  IonProgressBar,
  IonRefresher,
  IonRefresherContent,
  IonSpinner,
  IonTitle,
  IonToolbar,
  NavController,
  ToastController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  alertCircleOutline,
  checkmarkDoneOutline,
  closeCircleOutline,
  personOutline,
  trashOutline,
} from 'ionicons/icons';

import type { SalesOrderDoc } from '../../core/erpnext.service';
import { ErpnextService, today } from '../../core/erpnext.service';
import { actionError, errorMessage } from '../../core/errors';
import { formatDate, formatMoney, formatNumber } from '../../core/format';
import { success, warn } from '../../core/haptics';
import { SessionService } from '../../core/session.service';
import { isOpen, statusColor } from '../../core/status';

@Component({
  selector: 'app-sales-order-detail',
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
    IonProgressBar,
    IonSpinner,
  ],
  template: `
    <ion-header>
      <ion-toolbar color="primary">
        <ion-buttons slot="start">
          <ion-back-button defaultHref="/tabs/sales-orders"></ion-back-button>
        </ion-buttons>
        <ion-title>{{ name }}</ion-title>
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
      } @else if (!so()) {
        <div class="state"><ion-spinner name="crescent"></ion-spinner></div>
      } @else {
        @let o = so()!;
        <section class="head">
          <ion-badge class="pill" [color]="statusColor(o.status)">{{ o.status }}</ion-badge>
          <div class="total num">{{ money(o.rounded_total || o.grand_total) }}</div>
          <button class="customer" (click)="openCustomer()">
            <ion-icon name="person-outline"></ion-icon>
            {{ o.customer_name || o.customer }}
          </button>
          <div class="dates">
            <span>Ordered {{ formatDate(o.transaction_date) }}</span>
            @if (o.delivery_date) {
              <span [class.late]="late()">Deliver by {{ formatDate(o.delivery_date) }}</span>
            }
          </div>
        </section>

        @if (o.docstatus === 1) {
          <section class="progress">
            <div>
              <div class="row">
                <span>Delivered</span><span class="num">{{ pct(o.per_delivered) }}</span>
              </div>
              <ion-progress-bar [value]="o.per_delivered / 100" color="success"></ion-progress-bar>
            </div>
            <div>
              <div class="row">
                <span>Billed</span><span class="num">{{ pct(o.per_billed) }}</span>
              </div>
              <ion-progress-bar [value]="o.per_billed / 100" color="primary"></ion-progress-bar>
            </div>
          </section>
        }

        <ion-list inset>
          <ion-list-header>
            <ion-label>{{ o.items.length }} {{ o.items.length === 1 ? 'item' : 'items' }}</ion-label>
          </ion-list-header>
          @for (line of o.items; track $index) {
            <ion-item button [detail]="false" (click)="openItem(line.item_code)">
              <ion-label class="ion-text-wrap">
                <h3>{{ line.item_name }}</h3>
                <p class="num">{{ fmt(line.qty) }} {{ line.uom }} × {{ money(line.rate) }}</p>
                @if (o.docstatus === 1 && line.delivered_qty > 0) {
                  <p class="num delivered">{{ fmt(line.delivered_qty) }} delivered</p>
                }
              </ion-label>
              <ion-note slot="end" class="num line-amount">{{ money(line.amount) }}</ion-note>
            </ion-item>
          }
        </ion-list>

        <ion-list inset class="totals num">
          <ion-item
            ><ion-label>Net total</ion-label><ion-note slot="end">{{ money(o.net_total) }}</ion-note></ion-item
          >
          @for (t of o.taxes; track $index) {
            <ion-item>
              <ion-label class="ion-text-wrap">{{ t.description }}</ion-label>
              <ion-note slot="end">{{ money(t.tax_amount) }}</ion-note>
            </ion-item>
          }
          @if (o.discount_amount) {
            <ion-item
              ><ion-label>Discount</ion-label><ion-note slot="end">−{{ money(o.discount_amount) }}</ion-note></ion-item
            >
          }
          <ion-item lines="none" class="grand">
            <ion-label><strong>Grand total</strong></ion-label>
            <ion-note slot="end"
              ><strong>{{ money(o.grand_total) }}</strong></ion-note
            >
          </ion-item>
          @if (o.advance_paid) {
            <ion-item lines="none"
              ><ion-label>Advance paid</ion-label><ion-note slot="end">{{ money(o.advance_paid) }}</ion-note></ion-item
            >
          }
        </ion-list>

        <ion-list inset>
          <ion-item
            ><ion-label>Company</ion-label><ion-note slot="end">{{ o.company }}</ion-note></ion-item
          >
          <ion-item lines="none"
            ><ion-label>Created by</ion-label><ion-note slot="end">{{ o.owner }}</ion-note></ion-item
          >
        </ion-list>
      }
    </ion-content>

    @if (so(); as o) {
      @if (o.docstatus === 0 || canCancel()) {
        <ion-footer>
          <ion-toolbar class="footer">
            <div class="footer-actions">
              @if (o.docstatus === 0) {
                <ion-button
                  fill="clear"
                  color="danger"
                  (click)="remove()"
                  [disabled]="busy()"
                  aria-label="Delete draft"
                >
                  <ion-icon slot="icon-only" name="trash-outline"></ion-icon>
                </ion-button>
                <ion-button expand="block" class="grow" (click)="submit()" [disabled]="busy()">
                  @if (busy()) {
                    <ion-spinner name="crescent"></ion-spinner>
                  } @else {
                    <ion-icon slot="start" name="checkmark-done-outline"></ion-icon> Submit order
                  }
                </ion-button>
              } @else {
                <ion-button
                  expand="block"
                  fill="outline"
                  color="danger"
                  class="grow"
                  (click)="cancel()"
                  [disabled]="busy()"
                >
                  <ion-icon slot="start" name="close-circle-outline"></ion-icon> Cancel order
                </ion-button>
              }
            </div>
          </ion-toolbar>
        </ion-footer>
      }
    }
  `,
  styles: [
    `
      .head {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 6px;
        padding: 24px 16px 8px;
        text-align: center;
      }
      .total {
        font-size: 32px;
        font-weight: 700;
        letter-spacing: -0.02em;
      }
      .customer {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        border: 0;
        background: transparent;
        color: var(--ion-color-primary);
        font-size: 16px;
        font-weight: 600;
        padding: 4px;
      }
      .dates {
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: 4px 14px;
        font-size: 13px;
        color: var(--ion-color-medium);
      }
      .late {
        color: var(--ion-color-danger);
        font-weight: 600;
      }
      .progress {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 16px;
        padding: 12px 20px 0;
      }
      .progress .row {
        display: flex;
        justify-content: space-between;
        font-size: 13px;
        margin-bottom: 6px;
        color: var(--ion-color-medium);
      }
      ion-progress-bar {
        height: 6px;
        border-radius: 3px;
      }
      h3 {
        font-weight: 500;
      }
      .delivered {
        color: var(--ion-color-success) !important;
      }
      .line-amount {
        color: var(--ion-text-color);
        font-weight: 600;
      }
      .totals ion-note {
        color: var(--ion-text-color);
      }
      .grand {
        --background: var(--ion-color-light);
      }
      .footer-actions {
        display: flex;
        gap: 8px;
        padding: 6px 12px;
      }
      .grow {
        flex: 1;
      }
    `,
  ],
})
export class SalesOrderDetailPage implements OnInit {
  private readonly erp = inject(ErpnextService);
  private readonly session = inject(SessionService);
  private readonly nav = inject(NavController);
  private readonly alerts = inject(AlertController);
  private readonly toasts = inject(ToastController);

  readonly name = inject(ActivatedRoute).snapshot.paramMap.get('name') ?? '';
  readonly so = signal<SalesOrderDoc | null>(null);
  readonly error = signal<string | null>(null);
  readonly busy = signal(false);

  readonly formatDate = formatDate;
  readonly statusColor = statusColor;
  readonly fmt = formatNumber;

  readonly late = computed(() => {
    const o = this.so();
    return !!o?.delivery_date && isOpen(o.status) && o.delivery_date < today();
  });
  /** ERPNext blocks cancelling once anything is delivered, billed or paid in advance; don't offer it then. */
  readonly canCancel = computed(() => {
    const o = this.so();
    return !!o && o.docstatus === 1 && !o.per_delivered && !o.per_billed && !o.advance_paid && o.status !== 'Closed';
  });

  constructor() {
    addIcons({ alertCircleOutline, checkmarkDoneOutline, closeCircleOutline, personOutline, trashOutline });
  }

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.error.set(null);
    try {
      this.so.set(await this.erp.getSalesOrder(this.name));
    } catch (e) {
      if (await this.session.handleAuthError(e)) return;
      this.error.set(errorMessage(e, 'this order'));
    }
  }

  async onRefresh(ev: RefresherCustomEvent): Promise<void> {
    await this.load();
    await ev.target.complete();
  }

  async submit(): Promise<void> {
    const o = this.so();
    if (!o) return;
    const ok = await this.confirm(
      'Submit order?',
      `${o.customer_name} · ${this.money(o.grand_total)}. A submitted order can no longer be edited, only cancelled.`,
      'Submit',
    );
    if (!ok) return;
    await this.run(async () => {
      this.so.set(await this.erp.submitSalesOrder(o));
      success();
      await this.say('Order submitted');
    }, 'submit this order');
  }

  async cancel(): Promise<void> {
    const ok = await this.confirm(
      'Cancel order?',
      'This cancels the order in ERPNext. It cannot be undone.',
      'Cancel order',
      true,
    );
    if (!ok) return;
    await this.run(async () => {
      await this.erp.cancelSalesOrder(this.name);
      await this.load();
      await this.say('Order cancelled');
    }, 'cancel this order');
  }

  async remove(): Promise<void> {
    const ok = await this.confirm('Delete draft?', 'The draft is deleted from ERPNext.', 'Delete', true);
    if (!ok) return;
    await this.run(async () => {
      await this.erp.deleteSalesOrder(this.name);
      await this.say('Draft deleted');
      void this.nav.navigateBack('/tabs/sales-orders');
    }, 'delete this draft');
  }

  openCustomer(): void {
    const o = this.so();
    if (o) void this.nav.navigateForward(['/tabs/customers', o.customer]);
  }

  openItem(code: string): void {
    void this.nav.navigateForward(['/tabs/items', code]);
  }

  money(v: number): string {
    return formatMoney(v ?? 0, this.so()?.currency ?? 'USD');
  }

  pct(v: number): string {
    return `${Math.round(v ?? 0)}%`;
  }

  private async run(fn: () => Promise<void>, what: string): Promise<void> {
    this.busy.set(true);
    try {
      await fn();
    } catch (e) {
      if (await this.session.handleAuthError(e)) return;
      warn();
      const a = await this.alerts.create({
        header: 'Something went wrong',
        message: actionError(e, what),
        buttons: ['OK'],
      });
      await a.present();
    } finally {
      this.busy.set(false);
    }
  }

  private async confirm(header: string, message: string, action: string, destructive = false): Promise<boolean> {
    const a = await this.alerts.create({
      header,
      message,
      buttons: [
        { text: 'Back', role: 'cancel' },
        { text: action, role: destructive ? 'destructive' : 'confirm' },
      ],
    });
    await a.present();
    const { role } = await a.onDidDismiss();
    return role === 'confirm' || role === 'destructive';
  }

  private async say(message: string): Promise<void> {
    const t = await this.toasts.create({ message, duration: 1800, color: 'dark' });
    await t.present();
  }
}
