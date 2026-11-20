import type { OnInit } from '@angular/core';
import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import type { RefresherCustomEvent } from '@ionic/angular';
import {
  AlertController,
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
  chevronForward,
  closeCircleOutline,
  trashOutline,
} from 'ionicons/icons';

import { StateTagComponent } from '../../components/marks';
import { bandVar, statusBand } from '../../core/bands';
import type { SalesOrderDoc } from '../../core/erpnext.service';
import { ErpnextService, today } from '../../core/erpnext.service';
import { actionError, errorMessage } from '../../core/errors';
import { formatDate, formatMoney, formatNumber } from '../../core/format';
import { success, warn } from '../../core/haptics';
import { SessionService } from '../../core/session.service';
import { isOpen } from '../../core/status';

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
    IonIcon,
    IonSkeletonText,
    IonSpinner,
    StateTagComponent,
  ],
  host: { '[style.--tab-band]': 'band()' },
  template: `
    <ion-header class="carton-bar">
      <ion-toolbar>
        <ion-buttons slot="start">
          <ion-back-button defaultHref="/tabs/sales-orders" text=""></ion-back-button>
        </ion-buttons>
        <ion-title class="num">{{ name }}</ion-title>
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
      } @else if (!so()) {
        <article class="face" aria-busy="true">
          <div class="face-band">&nbsp;</div>
          <div class="face-body">
            <ion-skeleton-text animated style="width: 70%; height: 24px"></ion-skeleton-text>
            <ion-skeleton-text animated style="width: 45%; height: 48px; margin-top: 18px"></ion-skeleton-text>
          </div>
        </article>
      } @else {
        @let o = so()!;
        <article class="face" [class.inactive]="o.docstatus === 2" [style.--band]="band()">
          <div class="face-band">
            <span>{{ o.status }}</span>
            <span class="num">{{ o.company }}</span>
          </div>
          <div class="face-body">
            <button class="patient" type="button" (click)="openCustomer()">
              <h1>{{ o.customer_name || o.customer }}</h1>
              <ion-icon name="chevron-forward" aria-hidden="true"></ion-icon>
            </button>
            <p class="sub num">
              Ordered {{ formatDate(o.transaction_date) }}
              @if (o.delivery_date) {
                · <span [class.late]="late()">deliver by {{ formatDate(o.delivery_date) }}</span>
              }
            </p>
            <div class="face-count">
              <span class="count num grand">{{ money(o.rounded_total || o.grand_total) }}</span>
            </div>
            @if (o.docstatus === 1) {
              <div class="progress">
                <div>
                  <div class="row">
                    <span>Delivered</span><span class="num">{{ pct(o.per_delivered) }}</span>
                  </div>
                  <div class="qty-bar" style="--band: var(--band-green)">
                    <span [style.width.%]="o.per_delivered"></span>
                  </div>
                </div>
                <div>
                  <div class="row">
                    <span>Billed</span><span class="num">{{ pct(o.per_billed) }}</span>
                  </div>
                  <div class="qty-bar" style="--band: var(--band-blue)">
                    <span [style.width.%]="o.per_billed"></span>
                  </div>
                </div>
              </div>
            }
          </div>
        </article>

        <section class="panel" aria-labelledby="lines">
          <h2 id="lines">{{ o.items.length }} {{ o.items.length === 1 ? 'item' : 'items' }}</h2>
          @for (line of o.items; track $index) {
            <button class="line item-line" type="button" (click)="openItem(line.item_code)">
              <span class="what">
                <strong>{{ line.item_name }}</strong>
                <small class="num">
                  {{ fmt(line.qty) }} {{ line.uom }} × {{ money(line.rate) }}
                  @if (o.docstatus === 1 && line.delivered_qty > 0) {
                    · {{ fmt(line.delivered_qty) }} delivered
                  }
                </small>
              </span>
              <span class="num">{{ money(line.amount) }}</span>
            </button>
          }
          <div class="line">
            <span>Net total</span><span class="num">{{ money(o.net_total) }}</span>
          </div>
          @for (t of o.taxes; track $index) {
            <div class="line">
              <span>{{ t.description }}</span
              ><span class="num">{{ money(t.tax_amount) }}</span>
            </div>
          }
          @if (o.discount_amount) {
            <div class="line">
              <span>Discount</span><span class="num">−{{ money(o.discount_amount) }}</span>
            </div>
          }
          <div class="line total">
            <span>Grand total</span><span class="num">{{ money(o.grand_total) }}</span>
          </div>
          @if (o.advance_paid) {
            <div class="line">
              <span>Advance paid</span><span class="num">{{ money(o.advance_paid) }}</span>
            </div>
          }
        </section>

        <section class="panel" aria-labelledby="record">
          <h2 id="record">Record</h2>
          <div class="line"><span>Status</span><app-state-tag [status]="o.status" [full]="true"></app-state-tag></div>
          <div class="line">
            <span>Created by</span><span>{{ o.owner }}</span>
          </div>
        </section>
      }
    </ion-content>

    @if (so(); as o) {
      @if (o.docstatus === 0 || canCancel()) {
        <ion-footer class="ion-no-border">
          <div class="footer">
            @if (o.docstatus === 0) {
              <ion-button
                fill="outline"
                color="danger"
                (click)="remove()"
                [disabled]="busy()"
                aria-label="Delete draft"
              >
                <ion-icon slot="icon-only" name="trash-outline"></ion-icon>
              </ion-button>
              <ion-button class="grow" (click)="submit()" [disabled]="busy()">
                @if (busy()) {
                  <ion-spinner name="crescent"></ion-spinner>
                } @else {
                  <ion-icon slot="start" name="checkmark-done-outline"></ion-icon> Submit order
                }
              </ion-button>
            } @else {
              <ion-button class="grow" fill="outline" color="danger" (click)="cancel()" [disabled]="busy()">
                <ion-icon slot="start" name="close-circle-outline"></ion-icon> Cancel order
              </ion-button>
            }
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
      .patient {
        display: flex;
        align-items: center;
        gap: 6px;
        width: 100%;
        padding: 0;
        border: 0;
        background: none;
        color: var(--ink);
        text-align: left;
        cursor: pointer;
      }
      .patient h1 {
        flex: 1;
      }
      .patient ion-icon {
        flex: none;
        font-size: 1.25rem;
        color: var(--ink-3);
      }
      .late {
        color: var(--out);
        font-weight: 800;
      }
      .grand {
        font-size: 2.5rem !important;
      }
      .progress {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 16px;
        margin-top: 16px;
        padding-top: 12px;
        border-top: 1px solid var(--rule);
      }
      .progress .row {
        display: flex;
        justify-content: space-between;
        font-size: 0.8125rem;
        font-weight: 700;
        color: var(--ink-2);
      }
      .item-line .what {
        display: flex;
        flex-direction: column;
        gap: 3px;
        min-width: 0;
      }
      .item-line strong {
        font-size: 0.9375rem;
        font-weight: 700;
        color: var(--ink);
        overflow-wrap: anywhere;
      }
      .item-line small {
        font-size: 0.8125rem;
        color: var(--ink-3);
      }
      .footer {
        display: flex;
        gap: 10px;
        padding: 10px 16px calc(10px + var(--ion-safe-area-bottom, 0px));
        border-top: 1.5px solid var(--rule);
        background: var(--board);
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
  readonly fmt = formatNumber;

  readonly band = computed(() => {
    const o = this.so();
    return o ? bandVar(statusBand(o.status).band) : 'var(--band-orange)';
  });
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
    addIcons({ alertCircleOutline, checkmarkDoneOutline, chevronForward, closeCircleOutline, trashOutline });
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
