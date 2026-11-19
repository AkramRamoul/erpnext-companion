import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';

import { AuthService } from './auth.service';
import { CompanyService } from './company.service';
import { isUnauthorized } from './errors';

/** Signing out from anywhere, including when the server revokes the key. */
@Injectable({ providedIn: 'root' })
export class SessionService {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly companies = inject(CompanyService);

  async signOut(): Promise<void> {
    await this.auth.logout();
    this.companies.reset();
    await this.router.navigateByUrl('/login', { replaceUrl: true });
  }

  /** Signs out on 401 and returns true; otherwise returns false so the caller shows the error. */
  async handleAuthError(e: unknown): Promise<boolean> {
    if (!isUnauthorized(e)) return false;
    await this.signOut();
    return true;
  }
}
