import { HttpErrorResponse } from '@angular/common/http';
import type { OnInit } from '@angular/core';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  IonButton,
  IonContent,
  IonHeader,
  IonInput,
  IonItem,
  IonList,
  IonNote,
  IonSpinner,
  IonText,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';

import { environment } from '../../../environments/environment';
import type { Credentials } from '../../core/auth.service';
import { AuthService } from '../../core/auth.service';
import { ErpnextService } from '../../core/erpnext.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [
    FormsModule,
    IonHeader,
    IonToolbar,
    IonTitle,
    IonContent,
    IonList,
    IonItem,
    IonInput,
    IonButton,
    IonSpinner,
    IonText,
    IonNote,
  ],
  template: `
    <ion-header>
      <ion-toolbar color="primary">
        <ion-title>ERPNext Companion</ion-title>
      </ion-toolbar>
    </ion-header>

    <ion-content class="ion-padding">
      <div class="wrap">
        <h1>Sign in</h1>
        <p class="hint">Use the API key and secret from your ERPNext user settings.</p>

        <form (ngSubmit)="signIn()">
          <ion-list lines="full">
            @if (!useProxy) {
              <ion-item>
                <ion-input
                  label="Server URL"
                  labelPlacement="stacked"
                  type="url"
                  inputmode="url"
                  placeholder="https://erp.example.com"
                  autocapitalize="off"
                  name="baseUrl"
                  [(ngModel)]="baseUrl"
                ></ion-input>
              </ion-item>
            }
            <ion-item>
              <ion-input
                label="API Key"
                labelPlacement="stacked"
                autocapitalize="off"
                name="apiKey"
                [(ngModel)]="apiKey"
              ></ion-input>
            </ion-item>
            <ion-item>
              <ion-input
                label="API Secret"
                labelPlacement="stacked"
                type="password"
                name="apiSecret"
                [(ngModel)]="apiSecret"
              ></ion-input>
            </ion-item>
          </ion-list>

          @if (useProxy) {
            <ion-note class="proxy-note">Dev mode: requests go through the proxy to localhost:8000.</ion-note>
          }

          @if (error()) {
            <ion-text color="danger"
              ><p class="error">{{ error() }}</p></ion-text
            >
          }

          <ion-button type="submit" expand="block" [disabled]="loading()">
            @if (loading()) {
              <ion-spinner name="crescent"></ion-spinner>
            } @else {
              Sign in
            }
          </ion-button>
        </form>
      </div>
    </ion-content>
  `,
  styles: [
    `
      .wrap {
        max-width: 420px;
        margin: 32px auto 0;
      }
      h1 {
        margin: 0 0 4px;
        font-weight: 600;
      }
      .hint {
        margin: 0 0 20px;
        color: var(--ion-color-medium);
      }
      ion-list {
        margin-bottom: 12px;
      }
      .proxy-note {
        display: block;
        margin: 0 0 12px 4px;
        font-size: 13px;
      }
      .error {
        margin: 0 0 12px 4px;
      }
      ion-button {
        margin-top: 8px;
      }
    `,
  ],
})
export class LoginPage implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly erp = inject(ErpnextService);
  private readonly router = inject(Router);

  readonly useProxy = environment.useProxy;

  baseUrl = '';
  apiKey = '';
  apiSecret = '';

  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  async ngOnInit(): Promise<void> {
    if (this.useProxy || this.baseUrl) return;
    this.baseUrl = await this.auth.lastServerUrl();
  }

  async signIn(): Promise<void> {
    this.error.set(null);

    const creds: Credentials = {
      baseUrl: this.baseUrl.trim(),
      apiKey: this.apiKey.trim(),
      apiSecret: this.apiSecret.trim(),
    };

    if (!creds.apiKey || !creds.apiSecret || (!this.useProxy && !creds.baseUrl)) {
      this.error.set('Please fill in all fields.');
      return;
    }
    if (!this.useProxy && !/^https?:\/\//i.test(creds.baseUrl)) {
      creds.baseUrl = 'https://' + creds.baseUrl;
    }

    this.loading.set(true);
    this.auth.setTemporary(creds);
    try {
      await this.erp.getLoggedUser(); // throws if the key/secret are wrong
      await this.auth.save(creds);
      await this.router.navigateByUrl('/tabs/home', { replaceUrl: true });
    } catch (e) {
      this.auth.setTemporary(null);
      this.error.set(this.describe(e));
    } finally {
      this.loading.set(false);
    }
  }

  private describe(e: unknown): string {
    if (e instanceof HttpErrorResponse) {
      if (e.status === 401 || e.status === 403) return 'Invalid API key or secret.';
      if (e.status === 0) return "Can't reach the server. Check the URL and that ERPNext is running.";
      return `Server error (${e.status}).`;
    }
    return 'Something went wrong. Please try again.';
  }
}
