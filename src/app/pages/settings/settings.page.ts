import type { OnInit } from '@angular/core';
import { Component, inject, signal } from '@angular/core';
import type { SegmentCustomEvent, SelectCustomEvent } from '@ionic/angular';
import {
  AlertController,
  IonBackButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonNote,
  IonSegment,
  IonSegmentButton,
  IonSelect,
  IonSelectOption,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { logOutOutline, moonOutline, phonePortraitOutline, serverOutline, sunnyOutline } from 'ionicons/icons';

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
    IonList,
    IonListHeader,
    IonItem,
    IonLabel,
    IonNote,
    IonIcon,
    IonSegment,
    IonSegmentButton,
    IonSelect,
    IonSelectOption,
  ],
  template: `
    <ion-header>
      <ion-toolbar color="primary">
        <ion-buttons slot="start"><ion-back-button defaultHref="/tabs/home"></ion-back-button></ion-buttons>
        <ion-title>Settings</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <section class="me">
        <div class="avatar">{{ initials(profile()?.fullName) }}</div>
        <div>
          <h2>{{ profile()?.fullName ?? '…' }}</h2>
          <p>{{ profile()?.id }}</p>
        </div>
      </section>

      <ion-list inset>
        <ion-list-header><ion-label>Appearance</ion-label></ion-list-header>
        <ion-item lines="none">
          <ion-segment [value]="prefs.theme()" (ionChange)="setTheme($event)">
            <ion-segment-button value="system"
              ><ion-icon name="phone-portrait-outline"></ion-icon><ion-label>System</ion-label></ion-segment-button
            >
            <ion-segment-button value="light"
              ><ion-icon name="sunny-outline"></ion-icon><ion-label>Light</ion-label></ion-segment-button
            >
            <ion-segment-button value="dark"
              ><ion-icon name="moon-outline"></ion-icon><ion-label>Dark</ion-label></ion-segment-button
            >
          </ion-segment>
        </ion-item>
      </ion-list>

      <ion-list inset>
        <ion-list-header><ion-label>ERPNext</ion-label></ion-list-header>
        @if (company.companies().length > 0) {
          <ion-item>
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
          </ion-item>
          <ion-item>
            <ion-label>Currency</ion-label>
            <ion-note slot="end">{{ company.currency() }}</ion-note>
          </ion-item>
        }
        <ion-item lines="none">
          <ion-icon slot="start" name="server-outline" color="medium"></ion-icon>
          <ion-label class="ion-text-wrap">
            <p>Server</p>
            <h3>{{ server() }}</h3>
          </ion-label>
        </ion-item>
      </ion-list>

      <ion-list inset>
        <ion-item button [detail]="false" (click)="signOut()" lines="none">
          <ion-icon slot="start" name="log-out-outline" color="danger"></ion-icon>
          <ion-label color="danger">Sign out</ion-label>
        </ion-item>
      </ion-list>

      <p class="about">ERPNext Companion · {{ build }}</p>
    </ion-content>
  `,
  styles: [
    `
      .me {
        display: flex;
        align-items: center;
        gap: 14px;
        padding: 20px 20px 4px;
      }
      .avatar {
        width: 56px;
        height: 56px;
        border-radius: 50%;
        display: flex;
        align-items: center;
        justify-content: center;
        background: var(--ion-color-primary);
        color: var(--ion-color-primary-contrast);
        font-size: 20px;
        font-weight: 700;
        flex: none;
      }
      .me h2 {
        margin: 0;
        font-size: 19px;
        font-weight: 700;
      }
      .me p {
        margin: 2px 0 0;
        color: var(--ion-color-medium);
        font-size: 14px;
        word-break: break-all;
      }
      ion-segment {
        margin: 8px 0;
      }
      ion-segment-button {
        --padding-top: 6px;
        --padding-bottom: 6px;
      }
      .about {
        text-align: center;
        font-size: 12px;
        color: var(--ion-color-medium);
        margin: 8px 0 32px;
      }
    `,
  ],
})
export class SettingsPage implements OnInit {
  private readonly erp = inject(ErpnextService);
  private readonly auth = inject(AuthService);
  private readonly session = inject(SessionService);
  private readonly alerts = inject(AlertController);
  private readonly draft = inject(OrderDraftService);
  readonly prefs = inject(PrefsService);
  readonly company = inject(CompanyService);

  readonly profile = signal<UserProfile | null>(null);
  readonly server = signal('');
  readonly initials = initials;
  readonly build = environment.production ? 'release' : 'development build';

  constructor() {
    addIcons({ logOutOutline, moonOutline, phonePortraitOutline, serverOutline, sunnyOutline });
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

  setTheme(ev: SegmentCustomEvent): void {
    void this.prefs.setTheme((ev.detail.value as ThemeMode) ?? 'system');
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
        : 'You will need your API key and secret to sign in again.',
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        { text: 'Sign out', role: 'destructive' },
      ],
    });
    await a.present();
    if ((await a.onDidDismiss()).role === 'destructive') await this.session.signOut();
  }
}
