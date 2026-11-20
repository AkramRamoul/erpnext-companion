import type { OnInit } from '@angular/core';
import { Component, inject, signal } from '@angular/core';
import type { SelectCustomEvent } from '@ionic/angular';
import {
  AlertController,
  IonBackButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonSelect,
  IonSelectOption,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { logOutOutline, moonOutline, phonePortraitOutline, sunnyOutline } from 'ionicons/icons';

import { environment } from '../../../environments/environment';
import { initials } from '../../components/initials';
import { AuthService } from '../../core/auth.service';
import { CompanyService } from '../../core/company.service';
import type { UserProfile } from '../../core/erpnext.service';
import { ErpnextService } from '../../core/erpnext.service';
import { OrderDraftService } from '../../core/order-draft.service';
import type { ThemeMode } from '../../core/prefs.service';
import { PrefsService } from '../../core/prefs.service';
import { SessionService } from '../../core/session.service';
import { TAB_BANDS } from '../tabs/tabs.page';

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [
    IonHeader,
    IonToolbar,
    IonTitle,
    IonButtons,
    IonBackButton,
    IonContent,
    IonIcon,
    IonSelect,
    IonSelectOption,
  ],
  host: { '[style.--tab-band]': 'tabBand' },
  template: `
    <ion-header class="carton-bar">
      <ion-toolbar>
        <ion-buttons slot="start"><ion-back-button defaultHref="/tabs/home" text=""></ion-back-button></ion-buttons>
        <ion-title>Settings</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <article class="face" [style.--band]="tabBand">
        <div class="face-band">
          <span>Signed in</span>
          <span>{{ auth.kind() === 'token' ? 'API key' : 'Email and password' }}</span>
        </div>
        <div class="face-body me">
          <span class="mono" aria-hidden="true">{{ initials(profile()?.fullName) }}</span>
          <div>
            <h1>{{ profile()?.fullName ?? '…' }}</h1>
            <p class="sub">{{ profile()?.id }}</p>
          </div>
        </div>
      </article>

      <section class="panel" aria-labelledby="look">
        <h2 id="look">Appearance</h2>
        <div class="themes" role="radiogroup" aria-label="Theme">
          @for (t of themes; track t.value) {
            <button
              type="button"
              role="radio"
              class="theme"
              [attr.aria-checked]="prefs.theme() === t.value"
              (click)="setTheme(t.value)"
            >
              <ion-icon [name]="t.icon" aria-hidden="true"></ion-icon>
              {{ t.label }}
            </button>
          }
        </div>
      </section>

      <section class="panel" aria-labelledby="erp">
        <h2 id="erp">ERPNext</h2>
        @if (company.companies().length > 0) {
          <div class="line select-line">
            <ion-select
              label="Company"
              interface="action-sheet"
              [value]="company.current()?.name"
              (ionChange)="setCompany($event)"
            >
              @for (c of company.companies(); track c.name) {
                <ion-select-option [value]="c.name">{{ c.name }}</ion-select-option>
              }
            </ion-select>
          </div>
          <div class="line">
            <span>Currency</span><span>{{ company.currency() }}</span>
          </div>
        }
        <div class="line">
          <span>Server</span><span class="server">{{ server() }}</span>
        </div>
      </section>

      <section class="panel">
        <button class="line out" type="button" (click)="signOut()">
          <span><ion-icon name="log-out-outline" aria-hidden="true"></ion-icon> Sign out</span>
          <span></span>
        </button>
      </section>

      <p class="about">ERPNext Companion for Demo Clinic · {{ build }}</p>
    </ion-content>
  `,
  styles: [
    `
      .face {
        margin-top: 8px;
      }
      .me {
        display: flex;
        align-items: center;
        gap: 14px;
      }
      .me h1 {
        font-size: 1.25rem;
      }
      .me .sub {
        margin-top: 2px;
        word-break: break-all;
      }
      .mono {
        flex: none;
        width: 56px;
        height: 56px;
        display: flex;
        align-items: center;
        justify-content: center;
        border-radius: 3px;
        background: var(--band);
        color: var(--on-band);
        font-size: 1.25rem;
        font-weight: 900;
      }
      .themes {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        margin: 6px 0 4px;
        border: 1.5px solid var(--rule-ink);
        border-radius: 3px;
        overflow: hidden;
      }
      .theme {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 4px;
        min-height: 64px;
        justify-content: center;
        border: 0;
        border-inline-start: 1px solid var(--rule);
        background: var(--carton);
        color: var(--ink);
        font: inherit;
        font-size: 0.875rem;
        font-weight: 800;
        cursor: pointer;
      }
      .theme:first-child {
        border-inline-start: 0;
      }
      .theme ion-icon {
        font-size: 1.375rem;
      }
      .theme[aria-checked='true'] {
        background: var(--ink);
        color: var(--board);
      }
      .select-line ion-select {
        width: 100%;
        --placeholder-color: var(--ink);
        font-weight: 700;
      }
      .server {
        max-width: 60%;
        overflow-wrap: anywhere;
        font-weight: 600 !important;
      }
      .out span:first-child {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        color: var(--out);
        font-weight: 800;
      }
      .about {
        margin: 8px 16px 32px;
        font-size: 0.75rem;
        color: var(--ink-3);
      }
    `,
  ],
})
export class SettingsPage implements OnInit {
  private readonly erp = inject(ErpnextService);
  readonly auth = inject(AuthService);
  private readonly session = inject(SessionService);
  private readonly alerts = inject(AlertController);
  private readonly draft = inject(OrderDraftService);
  readonly prefs = inject(PrefsService);
  readonly company = inject(CompanyService);

  readonly tabBand = TAB_BANDS.home;
  readonly themes: { value: ThemeMode; label: string; icon: string }[] = [
    { value: 'system', label: 'System', icon: 'phone-portrait-outline' },
    { value: 'light', label: 'Light', icon: 'sunny-outline' },
    { value: 'dark', label: 'Dark', icon: 'moon-outline' },
  ];
  readonly profile = signal<UserProfile | null>(null);
  readonly server = signal('');
  readonly initials = initials;
  readonly build = environment.production ? 'release' : 'development build';

  constructor() {
    addIcons({ logOutOutline, moonOutline, phonePortraitOutline, sunnyOutline });
  }

  ngOnInit(): void {
    this.erp.getProfile().then(
      (p) => this.profile.set(p),
      () => undefined,
    );
    this.company.ensure().catch(() => undefined);
    void this.auth
      .lastServerUrl()
      .then((u) => this.server.set(environment.useProxy ? `${u || 'Dev proxy'} (via dev proxy)` : u));
  }

  setTheme(mode: ThemeMode): void {
    void this.prefs.setTheme(mode);
  }

  setCompany(ev: SelectCustomEvent<string>): void {
    if (ev.detail.value) void this.company.select(ev.detail.value);
  }

  async signOut(): Promise<void> {
    const pending = this.draft.lineCount();
    const a = await this.alerts.create({
      header: 'Sign out?',
      message: pending
        ? `The order in progress (${pending} ${pending === 1 ? 'line' : 'lines'}) stays on this device.`
        : this.auth.kind() === 'token'
          ? 'You will need your API key and secret to sign in again.'
          : 'You will need your password to sign in again.',
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        { text: 'Sign out', role: 'destructive' },
      ],
    });
    await a.present();
    if ((await a.onDidDismiss()).role === 'destructive') await this.session.signOut();
  }
}
