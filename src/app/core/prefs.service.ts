import { Injectable, signal } from '@angular/core';
import { Preferences } from '@capacitor/preferences';

export type ThemeMode = 'system' | 'light' | 'dark';

const THEME_KEY = 'pref_theme';
const COMPANY_KEY = 'pref_company';

/** Small device-local settings: theme and the company the app works in. */
@Injectable({ providedIn: 'root' })
export class PrefsService {
  readonly theme = signal<ThemeMode>('system');
  /** Empty until chosen; pages fall back to the first company. */
  readonly company = signal('');

  private readonly media = window.matchMedia?.('(prefers-color-scheme: dark)');

  /** Runs once at app start, before the first page renders. */
  async init(): Promise<void> {
    const [theme, company] = await Promise.all([
      Preferences.get({ key: THEME_KEY }),
      Preferences.get({ key: COMPANY_KEY }),
    ]);
    if (theme.value === 'light' || theme.value === 'dark' || theme.value === 'system') this.theme.set(theme.value);
    this.company.set(company.value ?? '');
    this.media?.addEventListener('change', () => this.applyTheme());
    this.applyTheme();
  }

  async setTheme(mode: ThemeMode): Promise<void> {
    this.theme.set(mode);
    this.applyTheme();
    await Preferences.set({ key: THEME_KEY, value: mode });
  }

  async setCompany(name: string): Promise<void> {
    this.company.set(name);
    await Preferences.set({ key: COMPANY_KEY, value: name });
  }

  private applyTheme(): void {
    const mode = this.theme();
    const dark = mode === 'dark' || (mode === 'system' && !!this.media?.matches);
    document.documentElement.classList.toggle('ion-palette-dark', dark);
  }
}
