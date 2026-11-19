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
  IonInput,
  IonItem,
  IonItemOption,
  IonItemOptions,
  IonItemSliding,
  IonLabel,
  IonList,
  IonListHeader,
  IonNote,
  IonSpinner,
  IonTitle,
  IonToolbar,
  ModalController,
  NavController,
  ToastController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  addCircleOutline,
  addOutline,
  businessOutline,
  calendarOutline,
  personAddOutline,
  personCircleOutline,
  removeOutline,
  trashOutline,
} from 'ionicons/icons';

import { CustomerPickerComponent } from '../../components/customer-picker.modal';
import { ItemPickerComponent } from '../../components/item-picker.modal';
import { CompanyService } from '../../core/company.service';
import type { Customer } from '../../core/erpnext.service';
import { ErpnextService, today } from '../../core/erpnext.service';
import { actionError } from '../../core/errors';
import { formatMoney, formatNumber } from '../../core/format';
import { success, tap, warn } from '../../core/haptics';
import type { DraftLine } from '../../core/order-draft.service';
import { OrderDraftService } from '../../core/order-draft.service';
import { SessionService } from '../../core/session.service';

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
    IonList,
    IonListHeader,
    IonItem,
    IonItemSliding,
    IonItemOptions,
    IonItemOption,
    IonLabel,
    IonNote,
    IonInput,
    IonSpinner,
  ],
  template: `
    <ion-header>
      <ion-toolbar color="primary">
        <ion-buttons slot="start">
          <ion-back-button defaultHref="/tabs/sales-orders"></ion-back-button>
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
      <ion-list inset>
        <ion-item button (click)="pickCustomer()" [detail]="true">
          <ion-icon
            slot="start"
            [name]="d().customer ? 'person-circle-outline' : 'person-add-outline'"
            color="primary"
          ></ion-icon>
          <ion-label>
            @if (d().customer; as c) {
              <p>Customer</p>
              <h2>{{ c.customer_name }}</h2>
            } @else {
              <h2 class="placeholder">Choose a customer</h2>
            }
          </ion-label>
        </ion-item>
        <ion-item>
          <ion-icon slot="start" name="calendar-outline" color="primary"></ion-icon>
          <ion-input
            label="Deliver by"
            type="date"
            [min]="minDate"
            [value]="d().deliveryDate"
            (ionChange)="setDate($event.detail.value)"
          ></ion-input>
        </ion-item>
        @if (company.companies().length > 1) {
          <ion-item button (click)="pickCompany()" lines="none">
            <ion-icon slot="start" name="business-outline" color="primary"></ion-icon>
            <ion-label>Company</ion-label>
            <ion-note slot="end">{{ company.current()?.name }}</ion-note>
          </ion-item>
        }
      </ion-list>

      <ion-list inset>
        <ion-list-header>
          <ion-label>Items</ion-label>
          @if (d().lines.length) {
            <ion-button size="small" (click)="addItems()">Add</ion-button>
          }
        </ion-list-header>

        @for (line of d().lines; track line.item_code) {
          <ion-item-sliding>
            <ion-item>
              <ion-label class="ion-text-wrap">
                <h3>{{ line.item_name }}</h3>
                <p class="num rate-row">
                  <button class="rate" (click)="editRate(line)" [class.zero]="!line.rate">
                    {{ line.rate ? money(line.rate) : 'Set price' }}
                  </button>
                  / {{ line.uom }}
                  @if (line.stockQty !== undefined && line.qty > line.stockQty) {
                    <span class="short">· only {{ fmt(line.stockQty) }} in stock</span>
                  }
                </p>
                <p class="num line-total">{{ money(line.qty * line.rate) }}</p>
              </ion-label>
              <div slot="end" class="stepper">
                <button (click)="step(line, -1)" [attr.aria-label]="'One less ' + line.item_name">
                  <ion-icon [name]="line.qty <= 1 ? 'trash-outline' : 'remove-outline'"></ion-icon>
                </button>
                <button class="qty num" (click)="editQty(line)" [attr.aria-label]="'Quantity ' + line.qty">
                  {{ fmt(line.qty) }}
                </button>
                <button (click)="step(line, 1)" [attr.aria-label]="'One more ' + line.item_name">
                  <ion-icon name="add-outline"></ion-icon>
                </button>
              </div>
            </ion-item>
            <ion-item-options side="end">
              <ion-item-option color="danger" (click)="draft.removeLine(line.item_code)">Remove</ion-item-option>
            </ion-item-options>
          </ion-item-sliding>
        } @empty {
          <ion-item lines="none" button [detail]="false" (click)="addItems()" class="add-first">
            <ion-icon slot="start" name="add-circle-outline" color="primary"></ion-icon>
            <ion-label color="primary">Add items</ion-label>
          </ion-item>
        }
      </ion-list>

      @if (d().lines.length) {
        <p class="hint">Swipe a line left to remove it. Tap the price or quantity to type a value.</p>
      }
    </ion-content>

    <ion-footer>
      <ion-toolbar>
        <div class="footer">
          <div class="sum num">
            <span>{{ d().lines.length }} {{ d().lines.length === 1 ? 'line' : 'lines' }} · before tax</span>
            <strong>{{ money(draft.total()) }}</strong>
          </div>
          <div class="buttons">
            <ion-button fill="outline" (click)="save(false)" [disabled]="!ready() || saving()">Save draft</ion-button>
            <ion-button (click)="save(true)" [disabled]="!ready() || saving()">
              @if (saving()) {
                <ion-spinner name="crescent"></ion-spinner>
              } @else {
                Submit
              }
            </ion-button>
          </div>
        </div>
      </ion-toolbar>
    </ion-footer>
  `,
  styles: [
    `
      .placeholder {
        color: var(--ion-color-primary);
        font-weight: 500;
      }
      h3 {
        font-weight: 500;
      }
      .rate-row {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 4px;
      }
      .rate {
        padding: 0;
        border: 0;
        background: none;
        color: var(--ion-color-primary);
        font: inherit;
        text-decoration: underline dotted;
      }
      .rate.zero {
        color: var(--ion-color-danger);
        font-weight: 600;
      }
      .short {
        color: var(--ion-color-warning-shade);
      }
      .line-total {
        color: var(--ion-text-color) !important;
        font-weight: 600;
      }
      .stepper {
        display: flex;
        align-items: center;
        border-radius: 999px;
        background: var(--ion-color-light);
      }
      .stepper button {
        width: 36px;
        height: 36px;
        display: flex;
        align-items: center;
        justify-content: center;
        border: 0;
        background: transparent;
        color: var(--ion-color-primary);
        font-size: 18px;
        border-radius: 999px;
      }
      .stepper .qty {
        width: auto;
        min-width: 32px;
        padding: 0 4px;
        color: var(--ion-text-color);
        font-size: 15px;
        font-weight: 600;
      }
      .hint {
        margin: 0 24px;
        font-size: 12px;
        color: var(--ion-color-medium);
      }
      .footer {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 4px 12px;
      }
      .sum {
        display: flex;
        flex-direction: column;
      }
      .sum span {
        font-size: 12px;
        color: var(--ion-color-medium);
      }
      .sum strong {
        font-size: 18px;
      }
      .buttons {
        display: flex;
        gap: 8px;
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

  readonly d = this.draft.draft;
  readonly saving = signal(false);
  readonly minDate = today();
  readonly fmt = formatNumber;
  readonly ready = computed(() => !!this.d().customer && this.d().lines.length > 0 && !!this.company.current());

  constructor() {
    addIcons({
      addCircleOutline,
      addOutline,
      businessOutline,
      calendarOutline,
      personAddOutline,
      personCircleOutline,
      removeOutline,
      trashOutline,
    });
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
        ...this.company.companies().map((c) => ({ text: c.name, handler: () => void this.company.select(c.name) })),
        { text: 'Cancel', role: 'cancel' },
      ],
    });
    await sheet.present();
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
      message: 'The customer and all items are removed from this draft.',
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
