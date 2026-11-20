import { HttpErrorResponse } from '@angular/common/http';
import type { OnInit } from '@angular/core';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import {
  IonButton,
  IonContent,
  IonHeader,
  IonInput,
  IonInputPasswordToggle,
  IonNote,
  IonSpinner,
  IonToolbar,
} from '@ionic/angular';

import { environment } from '../../../environments/environment';
import type { Credentials } from '../../core/auth.service';
import { AuthService } from '../../core/auth.service';
import { ErpnextService, LoginError } from '../../core/erpnext.service';

type Mode = 'password' | 'token';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [
    FormsModule,
    IonHeader,
    IonToolbar,
    IonContent,
    IonInput,
    IonInputPasswordToggle,
    IonButton,
    IonSpinner,
    IonNote,
  ],
  host: { style: '--tab-band: var(--band-green)' },
  template: `
    <ion-header class="carton-bar slim">
      <ion-toolbar></ion-toolbar>
    </ion-header>

    <ion-content>
      <div class="wrap">
        <header class="brand">
          <p class="owner">Demo Clinic</p>
          <h1>ERPNext<br />Companion</h1>
          <p class="what">Stock, orders and patients from the clinic's ERPNext.</p>
        </header>

        <article class="face">
          <div class="face-band">
            <span>Sign in</span>
            <span>{{ mode() === 'password' ? 'Email and password' : 'API key' }}</span>
          </div>
          <div class="face-body">
            @if (expired) {
              <p class="notice" role="status">Your session ended. Sign in again to continue.</p>
            }

            <form (ngSubmit)="signIn()">
              @if (!useProxy) {
                <ion-input
                  fill="outline"
                  label="Server URL"
                  labelPlacement="floating"
                  type="url"
                  inputmode="url"
                  placeholder="https://erp.example.com"
                  autocapitalize="off"
                  autocomplete="url"
                  name="baseUrl"
                  [(ngModel)]="baseUrl"
                ></ion-input>
              }

              @if (mode() === 'password') {
                <ion-input
                  fill="outline"
                  label="Email or username"
                  labelPlacement="floating"
                  type="text"
                  inputmode="email"
                  autocapitalize="off"
                  autocomplete="username"
                  [spellcheck]="false"
                  name="user"
                  [(ngModel)]="user"
                ></ion-input>
                <ion-input
                  fill="outline"
                  label="Password"
                  labelPlacement="floating"
                  type="password"
                  autocomplete="current-password"
                  name="password"
                  [(ngModel)]="password"
                >
                  <ion-input-password-toggle slot="end"></ion-input-password-toggle>
                </ion-input>
              } @else {
                <ion-input
                  fill="outline"
                  label="API key"
                  labelPlacement="floating"
                  autocapitalize="off"
                  autocomplete="off"
                  name="apiKey"
                  [(ngModel)]="apiKey"
                ></ion-input>
                <ion-input
                  fill="outline"
                  label="API secret"
                  labelPlacement="floating"
                  type="password"
                  autocomplete="off"
                  name="apiSecret"
                  [(ngModel)]="apiSecret"
                >
                  <ion-input-password-toggle slot="end"></ion-input-password-toggle>
                </ion-input>
              }

              @if (error()) {
                <p class="error" role="alert">{{ error() }}</p>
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
        </article>

        <ion-button fill="clear" size="small" expand="block" class="switch" (click)="toggleMode()">
          {{ mode() === 'password' ? 'Use an API key instead' : 'Use email and password instead' }}
        </ion-button>
        @if (useProxy) {
          <ion-note class="proxy-note">Development build: requests go through the proxy to localhost:8000.</ion-note>
        }
      </div>
    </ion-content>
  `,
  styles: [
    `
      .wrap {
        max-width: 440px;
        margin: 0 auto;
        padding: 24px 0 32px;
      }
      .brand {
        padding: 8px 16px 20px;
      }
      .owner {
        margin: 0 0 6px;
        font-size: 0.875rem;
        font-weight: 800;
        color: var(--band-green);
      }
      .brand h1 {
        margin: 0;
        font-size: 2.75rem;
        line-height: 0.98;
        font-weight: 900;
        letter-spacing: -0.035em;
      }
      .what {
        margin: 12px 0 0;
        max-width: 28ch;
        font-size: 0.9375rem;
        color: var(--ink-2);
      }
      .face {
        --band: var(--band-green);
      }
      form {
        display: flex;
        flex-direction: column;
        gap: 14px;
      }
      ion-input {
        --border-radius: 3px;
        --border-color: var(--rule-ink);
        --border-width: 1.5px;
        --highlight-color-focused: var(--ink);
        --highlight-color-valid: var(--ink);
        --highlight-color-invalid: var(--out);
        min-height: 56px;
        font-weight: 600;
      }
      .notice {
        margin: 0 0 16px;
        padding: 10px 12px;
        border-left: 0;
        border-radius: 3px;
        background: color-mix(in srgb, var(--low) 14%, var(--carton));
        color: var(--ink);
        font-size: 0.875rem;
        font-weight: 600;
      }
      .error {
        margin: 0;
        color: var(--out);
        font-size: 0.875rem;
        font-weight: 700;
      }
      .switch {
        margin: 4px 16px 0;
      }
      .proxy-note {
        display: block;
        margin: 8px 16px 0;
        font-size: 0.75rem;
        color: var(--ink-3);
      }
    `,
  ],
})
export class LoginPage implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly erp = inject(ErpnextService);
  private readonly router = inject(Router);

  readonly useProxy = environment.useProxy;
  readonly expired = inject(ActivatedRoute).snapshot.queryParamMap.has('expired');

  readonly mode = signal<Mode>('password');
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  baseUrl = '';
  user = '';
  password = '';
  apiKey = '';
  apiSecret = '';

  async ngOnInit(): Promise<void> {
    const [url, user] = await Promise.all([this.auth.lastServerUrl(), this.auth.lastUser()]);
    if (!this.useProxy && !this.baseUrl) this.baseUrl = url;
    if (!this.user) this.user = user;
  }

  toggleMode(): void {
    this.mode.update((m) => (m === 'password' ? 'token' : 'password'));
    this.error.set(null);
  }

  async signIn(): Promise<void> {
    this.error.set(null);

    let baseUrl = this.baseUrl.trim();
    if (!this.useProxy) {
      if (!baseUrl) return this.error.set('Enter your ERPNext server URL.');
      if (!/^https?:\/\//i.test(baseUrl)) baseUrl = 'https://' + baseUrl;
    }

    if (this.mode() === 'password') {
      const user = this.user.trim();
      if (!user || !this.password) return this.error.set('Enter your email or username and password.');
      await this.attempt({ kind: 'session', baseUrl, user }, () => this.passwordSignIn(user));
    } else {
      const apiKey = this.apiKey.trim();
      const apiSecret = this.apiSecret.trim();
      if (!apiKey || !apiSecret) return this.error.set('Enter both the API key and secret.');
      // Throws if the key/secret are wrong.
      await this.attempt({ kind: 'token', baseUrl, apiKey, apiSecret }, () => this.erp.getLoggedUser());
    }
  }

  private async passwordSignIn(user: string): Promise<void> {
    await this.erp.login(user, this.password);
    // Confirm the session cookie was kept; a browser blocking cookies would leave us as Guest.
    const who = await this.erp.getLoggedUser().catch(() => 'Guest');
    if (who === 'Guest') throw new Error('cookie-blocked');
  }

  private async attempt(creds: Credentials, check: () => Promise<unknown>): Promise<void> {
    this.loading.set(true);
    // URLs and the interceptor need the server and auth kind while we check.
    this.auth.setTemporary(creds);
    try {
      await check();
      await this.auth.save(creds);
      this.password = '';
      this.apiSecret = '';
      await this.router.navigateByUrl('/tabs/items', { replaceUrl: true });
    } catch (e) {
      this.auth.setTemporary(null);
      this.error.set(this.describe(e));
    } finally {
      this.loading.set(false);
    }
  }

  private describe(e: unknown): string {
    if (e instanceof LoginError) {
      return e.reason === 'two-factor'
        ? 'This account uses two-factor authentication, which the app doesn’t support yet. Sign in with an API key instead.'
        : 'This account can’t use the ERPNext desk (it’s a website-only user). Ask an administrator for a system user.';
    }
    if (e instanceof Error && e.message === 'cookie-blocked') {
      return 'Signed in, but this device didn’t keep the session. Allow cookies for the server, or use an API key.';
    }
    if (e instanceof HttpErrorResponse) {
      if (e.status === 0) return "Can't reach the server. Check the URL and that ERPNext is running.";
      if (e.status === 401 || e.status === 403) {
        if (this.mode() === 'token') return 'Invalid API key or secret.';
        // ERPNext explains lockouts and disabled users in `message`; wrong credentials too.
        const msg = (e.error as { message?: string } | null)?.message;
        return msg && msg !== 'Invalid login credentials' ? msg : 'Wrong email/username or password.';
      }
      if (e.status === 429) return 'Too many sign-in attempts. Wait a moment and try again.';
      return `Server error (${e.status}). Try again.`;
    }
    return 'Something went wrong. Please try again.';
  }
}
