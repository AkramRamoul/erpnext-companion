import type { OnInit } from '@angular/core';
import { Component, computed, inject, signal } from '@angular/core';
import {
  ActionSheetController,
  AlertController,
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonItem,
  IonItemOption,
  IonItemOptions,
  IonItemSliding,
  IonSpinner,
  IonTitle,
  IonToolbar,
  ModalController,
  NavController,
  ToastController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { addOutline, chevronForward, removeOutline, trashOutline } from 'ionicons/icons';

import { CustomerPickerComponent } from '../../components/customer-picker.modal';
import { ItemPickerComponent } from '../../components/item-picker.modal';
import { CompanyService } from '../../core/company.service';
import type { Customer } from '../../core/erpnext.service';
import { ErpnextService, today } from '../../core/erpnext.service';
import { actionError, errorMessage } from '../../core/errors';
import { formatMoney, formatNumber } from '../../core/format';
import { success, tap, warn } from '../../core/haptics';
import type { DraftLine } from '../../core/order-draft.service';
import { OrderDraftService } from '../../core/order-draft.service';
import { SessionService } from '../../core/session.service';
import { TAB_BANDS } from '../tabs/tabs.page';

@Component({
  selector: 'app-new-order',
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
    IonFooter,
    IonItem,
    IonItemSliding,
    IonItemOptions,
    IonItemOption,
    IonSpinner,
  ],
  host: { '[style.--tab-band]': 'tabBand' },
  template: `
    <ion-header class="carton-bar">
      <ion-toolbar>
        <ion-buttons slot="start">
          <ion-back-button defaultHref="/tabs/sales-orders" text=""></ion-back-button>
        </ion-buttons>
        <ion-title>New order</ion-title>
        @if (d().lines.length || d().customer) {
          <ion-buttons slot="end">
            <ion-button (click)="clear()">Clear</ion-button>
          </ion-buttons>
        }
      </ion-toolbar>
    </ion-header>

    <ion-content>
      <article class="face draft">
        <div class="face-band">
          <span>Draft · not in ERPNext yet</span>
          <span>{{ company.current()?.name }}</span>
        </div>
        <div class="face-body">
          <button class="patient" type="button" (click)="pickCustomer()">
            @if (d().customer; as c) {
              <h1>{{ c.customer_name }}</h1>
            } @else {
              <h1 class="placeholder">Choose a patient</h1>
            }
            <ion-icon name="chevron-forward" aria-hidden="true"></ion-icon>
          </button>
          <p class="sub">{{ d().customer ? 'Patient · tap to change' : 'Required before saving' }}</p>
        </div>
      </article>

      <section class="panel" aria-label="Order details">
        <label class="line date">
          <span>Deliver by</span>
          <input
            type="date"
            class="num"
            [min]="minDate"
            [value]="d().deliveryDate"
            (change)="setDate($any($event.target).value)"
          />
        </label>
        @if (company.companies().length > 1) {
          <button class="line" type="button" (click)="pickCompany()">
            <span>Company</span>
            <span>{{ company.current()?.name }}</span>
          </button>
        }
        <button class="line" type="button" (click)="pickWarehouse()">
          <span>Warehouse (stock items only)</span>
          <span>{{ d().warehouse ?? 'None' }}</span>
        </button>
      </section>

      <section class="panel" aria-labelledby="items-h">
        <h2 id="items-h">
          {{ d().lines.length ? d().lines.length + (d().lines.length === 1 ? ' item' : ' items') : 'Items' }}
        </h2>
        @for (line of d().lines; track line.item_code) {
          <ion-item-sliding>
            <ion-item lines="none" class="line-item">
              <div class="line-body">
                <strong>{{ line.item_name }}</strong>
                <div class="line-meta num">
                  <button class="rate" type="button" (click)="editRate(line)" [class.zero]="!line.rate">
                    {{ line.rate ? money(line.rate) : 'Set price' }}
                  </button>
                  <span>per {{ line.uom }}</span>
                  @if (line.stockQty !== undefined && line.qty > line.stockQty) {
                    <span class="mark low">Only {{ fmt(line.stockQty) }} in stock</span>
                  }
                </div>
                <span class="line-total num">{{ money(line.qty * line.rate) }}</span>
              </div>
              <div slot="end" class="stepper">
                <button type="button" (click)="step(line, -1)" [attr.aria-label]="'One less ' + line.item_name">
                  <ion-icon [name]="line.qty <= 1 ? 'trash-outline' : 'remove-outline'"></ion-icon>
                </button>
                <button
                  type="button"
                  class="qty num"
                  (click)="editQty(line)"
                  [attr.aria-label]="'Quantity ' + line.qty + ', tap to type'"
                >
                  {{ fmt(line.qty) }}
                </button>
                <button type="button" (click)="step(line, 1)" [attr.aria-label]="'One more ' + line.item_name">
                  <ion-icon name="add-outline"></ion-icon>
                </button>
              </div>
            </ion-item>
            <ion-item-options side="end">
              <ion-item-option color="danger" (click)="draft.removeLine(line.item_code)">Remove</ion-item-option>
            </ion-item-options>
          </ion-item-sliding>
        }
        <ion-button expand="block" fill="outline" class="add" (click)="addItems()">
          <ion-icon slot="start" name="add-outline"></ion-icon>
          {{ d().lines.length ? 'Add more items' : 'Add items' }}
        </ion-button>
        @if (d().lines.length) {
          <p class="hint">Swipe a line left to remove it. Tap a price or quantity to type it.</p>
        }
      </section>
    </ion-content>

    <ion-footer class="ion-no-border">
      <div class="footer">
        <div class="sum">
          <span class="count num">{{ money(draft.total()) }}</span>
          <span class="unit">Before tax</span>
        </div>
        <ion-button fill="outline" (click)="save(false)" [disabled]="!ready() || saving()">Save draft</ion-button>
        <ion-button (click)="save(true)" [disabled]="!ready() || saving()">
          @if (saving()) {
            <ion-spinner name="crescent"></ion-spinner>
          } @else {
            Submit
          }
        </ion-button>
      </div>
    </ion-footer>
  `,
  styles: [
    `
      .face.draft {
        --band: var(--ink);
        margin-top: 8px;
      }
      .patient {
        display: flex;
        align-items: center;
        gap: 6px;
        width: 100%;
        min-height: 48px;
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
      .patient .placeholder {
        color: var(--ink-3);
      }
      .patient ion-icon {
        font-size: 1.25rem;
        color: var(--ink-3);
      }
      .date input {
        min-height: 40px;
        padding: 0 8px;
        border: 1.5px solid var(--rule-ink);
        border-radius: 3px;
        background: var(--carton);
        color: var(--ink);
        font: inherit;
        font-weight: 700;
        color-scheme: light dark;
      }
      .line-item {
        --background: transparent;
        --padding-start: 0;
        --inner-padding-end: 0;
        --min-height: 0;
        border-bottom: 1px solid var(--rule);
      }
      .line-body {
        flex: 1;
        min-width: 0;
        padding: 12px 0;
      }
      .line-body strong {
        display: block;
        font-size: 0.9375rem;
        font-weight: 700;
        overflow-wrap: anywhere;
      }
      .line-meta {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 4px 8px;
        margin-top: 4px;
        font-size: 0.8125rem;
        color: var(--ink-3);
      }
      .rate {
        min-height: 32px;
        padding: 0;
        border: 0;
        background: none;
        color: var(--ink);
        font: inherit;
        font-weight: 800;
        text-decoration: underline;
        text-decoration-style: dotted;
        text-underline-offset: 3px;
        cursor: pointer;
      }
      .rate.zero {
        color: var(--out);
      }
      .line-total {
        display: block;
        margin-top: 2px;
        font-size: 1.125rem;
        font-weight: 900;
      }
      .stepper {
        display: flex;
        align-items: center;
        border: 1.5px solid var(--rule-ink);
        border-radius: 3px;
        margin-inline-start: 12px;
      }
      .stepper button {
        width: 44px;
        height: 48px;
        display: flex;
        align-items: center;
        justify-content: center;
        border: 0;
        background: transparent;
        color: var(--ink);
        font-size: 1.125rem;
        cursor: pointer;
      }
      .stepper .qty {
        width: auto;
        min-width: 40px;
        padding: 0 6px;
        border-inline: 1px solid var(--rule);
        font-size: 1.0625rem;
        font-weight: 900;
      }
      .add {
        margin-top: 14px;
      }
      .hint {
        margin: 10px 0 24px;
        font-size: 0.75rem;
        color: var(--ink-3);
      }
      .footer {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 10px 16px calc(10px + var(--ion-safe-area-bottom, 0px));
        border-top: 2px solid var(--rule-ink);
        background: var(--board);
      }
      .sum {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
      }
      .sum .count {
        font-size: 1.375rem;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
    `,
  ],
})
export class NewOrderPage implements OnInit {
  private readonly erp = inject(ErpnextService);
  private readonly session = inject(SessionService);
  private readonly nav = inject(NavController);
  private readonly modals = inject(ModalController);
  private readonly alerts = inject(AlertController);
  private readonly sheets = inject(ActionSheetController);
  private readonly toasts = inject(ToastController);
  readonly draft = inject(OrderDraftService);
  readonly company = inject(CompanyService);

  readonly tabBand = TAB_BANDS['sales-orders'];
  readonly d = this.draft.draft;
  readonly saving = signal(false);
  readonly minDate = today();
  readonly fmt = formatNumber;
  readonly ready = computed(() => !!this.d().customer && this.d().lines.length > 0 && !!this.company.current());

  constructor() {
    addIcons({ addOutline, chevronForward, removeOutline, trashOutline });
  }

  ngOnInit(): void {
    this.company.ensure().catch(() => undefined);
  }

  async pickCustomer(): Promise<void> {
    const m = await this.modals.create({ component: CustomerPickerComponent });
    await m.present();
    const { data, role } = await m.onWillDismiss<Customer>();
    if (role === 'select' && data) this.draft.setCustomer({ name: data.name, customer_name: data.customer_name });
  }

  async addItems(): Promise<void> {
    const m = await this.modals.create({
      component: ItemPickerComponent,
      componentProps: { currency: this.company.currency() },
    });
    await m.present();
  }

  async pickCompany(): Promise<void> {
    const sheet = await this.sheets.create({
      header: 'Company',
      buttons: [
        ...this.company.companies().map((c) => ({
          text: c.name,
          handler: () => {
            if (c.name !== this.company.current()?.name) this.draft.setWarehouse(null);
            void this.company.select(c.name);
          },
        })),
      ],
    });
    await sheet.present();
  }
  async pickWarehouse(): Promise<void> {
    const company = this.company.current();
    if (!company) return;
    try {
      const warehouses = await this.erp.getWarehouses(company.name);
      const sheet = await this.sheets.create({
        header: 'Warehouse',
        buttons: [
          { text: 'None (services only)', handler: () => this.draft.setWarehouse(null) },
          ...warehouses.map((w) => ({ text: w.warehouse_name, handler: () => this.draft.setWarehouse(w.name) })),
          { text: 'Cancel', role: 'cancel' },
        ],
      });
      await sheet.present();
    } catch (e) {
      if (await this.session.handleAuthError(e)) return;
      const t = await this.toasts.create({ message: errorMessage(e, 'warehouses'), duration: 2500, color: 'danger' });
      await t.present();
    }
  }

  setDate(value: string | null | undefined): void {
    if (value) this.draft.setDeliveryDate(value.slice(0, 10));
  }

  step(line: DraftLine, by: number): void {
    tap();
    this.draft.setQty(line.item_code, line.qty + by);
  }

  async editQty(line: DraftLine): Promise<void> {
    const v = await this.prompt(line.item_name, 'Quantity', line.qty);
    if (v !== null) this.draft.setQty(line.item_code, v);
  }

  async editRate(line: DraftLine): Promise<void> {
    const v = await this.prompt(line.item_name, `Price per ${line.uom}`, line.rate);
    if (v !== null) this.draft.setRate(line.item_code, v);
  }

  async clear(): Promise<void> {
    const a = await this.alerts.create({
      header: 'Clear this order?',
      message: 'The patient and all items are removed from this draft.',
      buttons: [
        { text: 'Keep', role: 'cancel' },
        { text: 'Clear', role: 'destructive' },
      ],
    });
    await a.present();
    if ((await a.onDidDismiss()).role === 'destructive') this.draft.clear();
  }

  async save(submit: boolean): Promise<void> {
    const d = this.d();
    const company = this.company.current();
    if (!d.customer || !company || d.lines.length === 0) return;

    const zero = d.lines.filter((l) => !l.rate);
    if (zero.length) {
      const a = await this.alerts.create({
        header: 'Missing prices',
        message: `${zero.map((l) => l.item_name).join(', ')} ${zero.length === 1 ? 'has' : 'have'} no price. Save anyway?`,
        buttons: [
          { text: 'Back', role: 'cancel' },
          { text: 'Save', role: 'confirm' },
        ],
      });
      await a.present();
      if ((await a.onDidDismiss()).role !== 'confirm') return;
    }

    if (submit) {
      const a = await this.alerts.create({
        header: 'Submit order?',
        message: `${d.customer.customer_name} · ${this.money(this.draft.total())} before tax. A submitted order can only be cancelled, not edited.`,
        buttons: [
          { text: 'Back', role: 'cancel' },
          { text: 'Submit', role: 'confirm' },
        ],
      });
      await a.present();
      if ((await a.onDidDismiss()).role !== 'confirm') return;
    }

    this.saving.set(true);
    try {
      const so = await this.erp.createSalesOrder({
        customer: d.customer.name,
        company: company.name,
        delivery_date: d.deliveryDate,
        items: d.lines.map((l) => ({ item_code: l.item_code, qty: l.qty, rate: l.rate })),
        submit,
        warehouse: d.warehouse,
      });
      success();
      this.draft.clear();
      const t = await this.toasts.create({
        message: submit ? `Order ${so.name} submitted` : `Draft ${so.name} saved`,
        duration: 2200,
        color: 'success',
      });
      await t.present();
      // Replace this screen with the new order, so Back goes to the list.
      void this.nav
        .navigateRoot('/tabs/sales-orders')
        .then(() => this.nav.navigateForward(['/tabs/sales-orders', so.name]));
    } catch (e) {
      if (await this.session.handleAuthError(e)) return;
      warn();
      const a = await this.alerts.create({
        header: 'Order not saved',
        message: actionError(e, submit ? 'submit the order' : 'save the order'),
        buttons: ['OK'],
      });
      await a.present();
    } finally {
      this.saving.set(false);
    }
  }

  money(v: number): string {
    return formatMoney(v, this.company.currency());
  }

  private async prompt(header: string, label: string, value: number): Promise<number | null> {
    const a = await this.alerts.create({
      header,
      inputs: [
        { name: 'v', type: 'number', value, min: 0, label, placeholder: label, attributes: { inputmode: 'decimal' } },
      ],
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        { text: 'OK', role: 'confirm' },
      ],
    });
    await a.present();
    const { role, data } = await a.onDidDismiss<{ values: { v: string } }>();
    if (role !== 'confirm') return null;
    const n = Number(String(data?.values?.v ?? '').replace(',', '.'));
    return Number.isFinite(n) && n >= 0 ? n : null;
  }
}
