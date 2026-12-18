import { Component, inject, signal } from '@angular/core';
import type { RefresherCustomEvent } from '@ionic/angular';
import {
  AlertController,
  IonButton,
  IonContent,
  IonHeader,
  IonIcon,
  IonRefresher,
  IonRefresherContent,
  IonToolbar,
  LoadingController,
  ModalController,
  ToastController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { alertCircleOutline, calendarOutline, scanOutline } from 'ionicons/icons';

import { IdScannerComponent } from '../../components/id-scanner.modal';
import { CompanyService } from '../../core/company.service';
import type { Appointment, ScanResult, ScannedCard } from '../../core/erpnext.service';
import { ErpnextService, today } from '../../core/erpnext.service';
import { actionError, errorMessage } from '../../core/errors';
import { success } from '../../core/haptics';
import type { MrzResult } from '../../core/mrz';
import { SessionService } from '../../core/session.service';
import { TAB_BANDS } from '../tabs/tabs.page';

/** How long to wait for a PC to open the form. */
const PC_WAIT_MS = 10_000;

const OPENED: Record<ScanResult['action'], string> = {
  appointment: 'Patient found. Opening a new rendez-vous on the PC',
  patient: 'Not registered yet. Opening a new patient on the PC',
  choose: 'Similar patients found. Choose on the PC',
};

@Component({
  selector: 'app-appointments',
  standalone: true,
  imports: [IonHeader, IonToolbar, IonContent, IonRefresher, IonRefresherContent, IonIcon, IonButton],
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
        <h1>Rendez-vous</h1>
        <p>{{ company.current()?.name }}</p>
      </header>

      <div class="ruled-field">
        <input
          type="date"
          class="num"
          aria-label="Appointment date"
          [value]="date()"
          (change)="setDate($any($event.target).value)"
        />
        <button class="field-action" type="button" (click)="scanId()">
          <ion-icon name="scan-outline" aria-hidden="true"></ion-icon>
          Scan ID
        </button>
      </div>
      <div class="gap"></div>

      @if (error()) {
        <div class="state">
          <ion-icon class="state-icon" name="alert-circle-outline"></ion-icon>
          <p>{{ error() }}</p>
          <ion-button fill="outline" (click)="reload()">Try again</ion-button>
        </div>
      } @else if (loading() && appointments().length === 0) {
        @for (g of ghosts; track g) {
          <div class="row ghost" aria-hidden="true"><b></b><i></i></div>
        }
      } @else if (appointments().length === 0) {
        <div class="state">
          <ion-icon class="state-icon" name="calendar-outline"></ion-icon>
          <strong>No appointments on this day</strong>
        </div>
      } @else {
        <div role="list" class="list">
          @for (a of appointments(); track a.name) {
            <div class="row" role="listitem">
              <span class="time num">{{ time(a.appointment_time) }}</span>
              <span class="who">
                <strong>{{ a.patient_name || a.patient }}</strong>
                @if (a.practitioner_name || a.department; as f) {
                  <small>{{ f }}</small>
                }
              </span>
              @if (a.status) {
                <span
                  class="state-tag"
                  [class.hollow]="a.status !== 'Cancelled'"
                  [class.struck]="a.status === 'Cancelled'"
                  >{{ a.status }}</span
                >
              }
            </div>
          }
        </div>
      }
    </ion-content>
  `,
  styles: [
    `
      .gap {
        height: 12px;
      }
      .ruled-field input {
        flex: 1;
        min-width: 0;
        min-height: 48px;
        padding: 0 12px;
        border: 0;
        background: transparent;
        color: var(--ink);
        font: inherit;
        font-weight: 700;
        color-scheme: light dark;
      }
      .list {
        margin: 0 16px;
        border-top: 2px solid var(--rule-ink);
      }
      .row {
        display: flex;
        align-items: center;
        gap: 14px;
        min-height: 64px;
        padding: 10px 0;
        border-bottom: 1px solid var(--rule);
        color: var(--ink);
      }
      .time {
        flex: none;
        min-width: 3.25rem;
        font-size: 1.125rem;
        font-weight: 900;
      }
      .who {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }
      .who strong {
        font-size: 0.9375rem;
        font-weight: 700;
        overflow-wrap: anywhere;
      }
      .who small {
        font-size: 0.8125rem;
        color: var(--ink-3);
      }
      .state-tag {
        --band: var(--band-grey);
        flex: none;
      }
      .row.ghost {
        margin: 0 16px;
      }
      .row.ghost b {
        width: 44px;
        height: 20px;
        border-radius: 2px;
        background: var(--well);
      }
      .row.ghost i {
        flex: 1;
        max-width: 60%;
        height: 14px;
        border-radius: 2px;
        background: var(--well);
      }
    `,
  ],
})
export class AppointmentsPage {
  private readonly erp = inject(ErpnextService);
  private readonly session = inject(SessionService);
  private readonly modals = inject(ModalController);
  private readonly alerts = inject(AlertController);
  private readonly loadings = inject(LoadingController);
  private readonly toasts = inject(ToastController);
  readonly company = inject(CompanyService);

  readonly tabBand = TAB_BANDS.appointments;
  readonly ghosts = [1, 2, 3, 4, 5, 6, 7];
  readonly appointments = signal<Appointment[]>([]);
  readonly date = signal(today());
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  private req = 0;
  /** Company whose appointments are on screen. */
  private shown: string | null = null;

  constructor() {
    addIcons({ alertCircleOutline, calendarOutline, scanOutline });
  }

  /** Runs each time the tab opens, so new bookings and a company switch show up. */
  ionViewWillEnter(): void {
    void this.reload();
  }

  async reload(): Promise<void> {
    const id = ++this.req;
    this.loading.set(true);
    this.error.set(null);
    try {
      // ensure() resolves to the company at first load; current() follows later switches.
      await this.company.ensure();
      const company = this.company.current();
      if (!company) throw new Error('No company');
      if (id !== this.req) return;
      if (company.name !== this.shown) this.appointments.set([]);
      this.shown = company.name;
      const rows = await this.erp.getAppointments(company.name, this.date());
      if (id === this.req) this.appointments.set(rows);
    } catch (e) {
      if (id !== this.req || (await this.session.handleAuthError(e))) return;
      this.appointments.set([]);
      this.error.set(errorMessage(e, 'appointments'));
    } finally {
      if (id === this.req) this.loading.set(false);
    }
  }

  async onRefresh(ev: RefresherCustomEvent): Promise<void> {
    await this.reload();
    await ev.target.complete();
  }

  setDate(value: string): void {
    if (!value) return;
    this.date.set(value);
    this.appointments.set([]);
    void this.reload();
  }

  /** "9:00:00" -> "09:00". Frappe doesn't always send the leading zero. */
  time(t: string | null): string {
    const [h, m] = (t ?? '').split(':');
    return h && m ? `${h.padStart(2, '0')}:${m}` : '';
  }

  async scanId(): Promise<void> {
    const m = await this.modals.create({ component: IdScannerComponent });
    await m.present();
    const { data, role } = await m.onWillDismiss<MrzResult>();
    if (role === 'scan' && data) await this.send(toCard(data));
  }

  /** ERPNext finds the patient and opens the form on the PC; the phone only reports back. */
  private async send(card: ScannedCard): Promise<void> {
    const wait = await this.loadings.create({ message: 'Sending to the PC…' });
    await wait.present();
    let sent: ScanResult | null = null;
    let problem = 'No PC answered. Open ERPNext on the PC, signed in with the same account as this phone.';
    try {
      sent = await this.erp.sendScan(card);
    } catch (e) {
      if (await this.session.handleAuthError(e)) return;
      problem = actionError(e, 'send this scan to ERPNext');
    } finally {
      await wait.dismiss();
    }

    if (sent) {
      // Say what was found right away; only interrupt if no PC turns up.
      success();
      const t = await this.toasts.create({ message: OPENED[sent.action], duration: 3000, color: 'success' });
      await t.present();
      try {
        if (await this.pickedUp(sent.id)) return;
      } catch (e) {
        if (await this.session.handleAuthError(e)) return;
        problem = actionError(e, 'check that the PC opened it');
      }
    }
    const a = await this.alerts.create({
      header: 'Not opened',
      message: problem,
      buttons: [
        { text: 'Close', role: 'cancel' },
        { text: 'Try again', role: 'retry' },
      ],
    });
    await a.present();
    if ((await a.onDidDismiss()).role === 'retry') await this.send(card);
  }

  private async pickedUp(id: string): Promise<boolean> {
    const until = Date.now() + PC_WAIT_MS;
    while (Date.now() < until) {
      await new Promise((r) => setTimeout(r, 600));
      if (await this.erp.isScanClaimed(id)) return true;
    }
    return false;
  }
}

function toCard(m: MrzResult): ScannedCard {
  return {
    first_name: m.givenNames,
    last_name: m.surname,
    dob: m.birthDate,
    sex: m.sex === 'M' ? 'Male' : m.sex === 'F' ? 'Female' : null,
    id_number: m.documentNumber,
    id_type: m.documentCode.startsWith('P')
      ? 'Passeport'
      : m.documentCode.startsWith('D')
        ? 'Permis de conduire'
        : 'Carte nationale',
  };
}
