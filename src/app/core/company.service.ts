import { Injectable, computed, inject, signal } from '@angular/core';

import type { Company } from './erpnext.service';
import { ErpnextService } from './erpnext.service';
import { PrefsService } from './prefs.service';

/** The company the app works in: the saved choice, else the first one. */
@Injectable({ providedIn: 'root' })
export class CompanyService {
  private readonly erp = inject(ErpnextService);
  private readonly prefs = inject(PrefsService);

  readonly companies = signal<Company[]>([]);
  readonly current = computed<Company | null>(() => {
    const list = this.companies();
    return list.find((c) => c.name === this.prefs.company()) ?? list[0] ?? null;
  });
  readonly currency = computed(() => this.current()?.default_currency ?? 'USD');

  private loading: Promise<Company | null> | null = null;

  /** Loads the list once; later calls reuse it. Resolves to the current company. */
  ensure(): Promise<Company | null> {
    this.loading ??= this.erp
      .getCompanies()
      .then((list) => {
        this.companies.set(list);
        return this.current();
      })
      .catch((e) => {
        this.loading = null; // allow a retry
        throw e;
      });
    return this.loading;
  }

  async select(name: string): Promise<void> {
    await this.prefs.setCompany(name);
  }

  /** After sign-out a different server may have different companies. */
  reset(): void {
    this.loading = null;
    this.companies.set([]);
  }
}
