import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';

import { AuthService } from './auth.service';
import { CompanyService } from './company.service';
import { ErpnextService } from './erpnext.service';

/** Signing out from anywhere, including when the server ends the session or revokes the key. */
@Injectable({ providedIn: 'root' })
export class SessionService {
  private readonly auth = inject(AuthService);
  private readonly erp = inject(ErpnextService);
  private readonly router = inject(Router);
  private readonly companies = inject(CompanyService);

  /** Shared by parallel failing requests so the session is checked (and ended) once. */
  private checking: Promise<boolean> | null = null;

  /** `expired` shows a "session expired" note on the login screen. */
  async signOut(expired = false): Promise<void> {
    if (this.auth.usesCookies() && !expired) await this.erp.logout();
    await this.auth.logout();
    this.companies.reset();
    await this.router.navigateByUrl(expired ? '/login?expired=1' : '/login', { replaceUrl: true });
  }

  /**
   * Signs out when the error means we're no longer signed in, and returns true;
   * otherwise returns false so the caller shows the error.
   *
   * API keys fail with 401. An expired password session fails with 403, the
   * same as a real permission error, so in that case we ask the server who we are.
   */
  async handleAuthError(e: unknown): Promise<boolean> {
    if (!(e instanceof HttpErrorResponse) || !this.auth.isLoggedIn()) return false;
    const signedOut = e.status === 401 || (e.status === 403 && this.auth.usesCookies() && (await this.sessionGone()));
    if (!signedOut) return false;
    await this.signOut(true);
    return true;
  }

  private sessionGone(): Promise<boolean> {
    this.checking ??= this.erp
      .getLoggedUser()
      .then((user) => !user || user === 'Guest')
      .catch((err: unknown) => err instanceof HttpErrorResponse && (err.status === 401 || err.status === 403))
      .finally(() => setTimeout(() => (this.checking = null), 1000));
    return this.checking;
  }
}
