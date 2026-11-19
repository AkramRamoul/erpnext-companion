import { Injectable, computed, signal } from '@angular/core';
import { Preferences } from '@capacitor/preferences';

import { environment } from '../../environments/environment';

export interface Credentials {
  baseUrl: string;
  apiKey: string;
  apiSecret: string;
}

const STORAGE_KEY = 'erpnext_credentials';
/** Kept separately so the server URL survives logout and pre-fills the login form. */
const LAST_URL_KEY = 'erpnext_last_server_url';

/**
 * Holds the ERPNext server URL and API key/secret.
 * NOTE: Capacitor Preferences is NOT encrypted. Swap for a secure storage
 * plugin before handing this to real users.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly creds = signal<Credentials | null>(null);
  private loaded = false;

  readonly isLoggedIn = computed(() => this.creds() !== null);

  /** Restore saved credentials once per app start. */
  async load(): Promise<void> {
    if (this.loaded) return;
    const { value } = await Preferences.get({ key: STORAGE_KEY });
    if (value) {
      try {
        const creds = JSON.parse(value) as Credentials;
        this.creds.set(creds);
        if (creds.baseUrl) {
          await Preferences.set({ key: LAST_URL_KEY, value: creds.baseUrl });
        }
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
    if (creds.baseUrl) {
      await Preferences.set({ key: LAST_URL_KEY, value: creds.baseUrl });
    }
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

  async logout(): Promise<void> {
    this.creds.set(null);
    await Preferences.remove({ key: STORAGE_KEY });
  }

  /** Value for the Authorization header ERPNext expects for API keys. */
  authHeader(): string | null {
    const c = this.creds();
    return c ? `token ${c.apiKey}:${c.apiSecret}` : null;
  }

  /** Turn an ERPNext path like "/api/resource/Item" into a full URL. */
  url(path: string): string {
    if (environment.useProxy) return path;
    return this.baseUrl() + path;
  }

  /** Only attach the API token to requests that go to our ERPNext server. */
  isErpRequest(url: string): boolean {
    if (url.startsWith('/api/')) return true;
    const base = this.baseUrl();
    return base !== '' && url.startsWith(base + '/api/');
  }

  private baseUrl(): string {
    return (this.creds()?.baseUrl ?? '').replace(/\/+$/, '');
  }
}
