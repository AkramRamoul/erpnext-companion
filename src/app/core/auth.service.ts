import { Injectable, computed, signal } from '@angular/core';
import { Preferences } from '@capacitor/preferences';

import { environment } from '../../environments/environment';

/**
 * How this device is signed in to ERPNext.
 * - `session`: username + password login. ERPNext keeps the session in its
 *   `sid` cookie; only the server URL and username are stored here, never the password.
 * - `token`: API key + secret, sent on every request.
 */
export type Credentials =
  | { kind: 'session'; baseUrl: string; user: string }
  | { kind: 'token'; baseUrl: string; apiKey: string; apiSecret: string };

const STORAGE_KEY = 'erpnext_credentials';
/** Kept separately so they survive logout and pre-fill the login form. */
const LAST_URL_KEY = 'erpnext_last_server_url';
const LAST_USER_KEY = 'erpnext_last_user';

/**
 * Holds the ERPNext server URL and how we're signed in.
 * NOTE: Capacitor Preferences is NOT encrypted. Session mode stores no secret;
 * if you use API keys on real devices, swap this for a secure storage plugin.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly creds = signal<Credentials | null>(null);
  private loaded = false;

  readonly isLoggedIn = computed(() => this.creds() !== null);
  readonly kind = computed(() => this.creds()?.kind ?? null);

  /** Restore saved credentials once per app start. */
  async load(): Promise<void> {
    if (this.loaded) return;
    const { value } = await Preferences.get({ key: STORAGE_KEY });
    if (value) {
      try {
        const raw = JSON.parse(value) as Partial<Credentials> & { apiKey?: string };
        // Saved before session login existed: those were always API keys.
        const creds = (raw.kind ? raw : { ...raw, kind: 'token' }) as Credentials;
        this.creds.set(creds);
        if (creds.baseUrl) await Preferences.set({ key: LAST_URL_KEY, value: creds.baseUrl });
      } catch {
        await Preferences.remove({ key: STORAGE_KEY });
      }
    }
    this.loaded = true;
  }

  /** Keep credentials in memory only — used while checking them at login. */
  setTemporary(creds: Credentials | null): void {
    this.creds.set(creds);
  }

  async save(creds: Credentials): Promise<void> {
    this.creds.set(creds);
    this.loaded = true;
    await Preferences.set({ key: STORAGE_KEY, value: JSON.stringify(creds) });
    if (creds.baseUrl) await Preferences.set({ key: LAST_URL_KEY, value: creds.baseUrl });
    if (creds.kind === 'session') await Preferences.set({ key: LAST_USER_KEY, value: creds.user });
  }

  /** The server URL from the last successful sign-in (not cleared by logout). */
  async lastServerUrl(): Promise<string> {
    const { value } = await Preferences.get({ key: LAST_URL_KEY });
    if (value) return value;
    // Fall back to credentials saved before this key existed.
    const saved = await Preferences.get({ key: STORAGE_KEY });
    try {
      return saved.value ? ((JSON.parse(saved.value) as Credentials).baseUrl ?? '') : '';
    } catch {
      return '';
    }
  }

  /** The username from the last password sign-in, to pre-fill the form. */
  async lastUser(): Promise<string> {
    return (await Preferences.get({ key: LAST_USER_KEY })).value ?? '';
  }

  async logout(): Promise<void> {
    this.creds.set(null);
    await Preferences.remove({ key: STORAGE_KEY });
  }

  /** Value for the Authorization header in API-key mode; null otherwise. */
  authHeader(): string | null {
    const c = this.creds();
    return c?.kind === 'token' ? `token ${c.apiKey}:${c.apiSecret}` : null;
  }

  /** Session mode relies on ERPNext's cookie, so requests must carry credentials. */
  usesCookies(): boolean {
    return this.creds()?.kind === 'session';
  }

  /** Turn an ERPNext path like "/api/resource/Item" into a full URL. */
  url(path: string): string {
    if (environment.useProxy) return path;
    return this.baseUrl() + path;
  }

  /** Only attach credentials to requests that go to our ERPNext server. */
  isErpRequest(url: string): boolean {
    if (url.startsWith('/api/')) return true;
    const base = this.baseUrl();
    return base !== '' && url.startsWith(base + '/api/');
  }

  private baseUrl(): string {
    return (this.creds()?.baseUrl ?? '').replace(/\/+$/, '');
  }
}
