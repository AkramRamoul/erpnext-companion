import type { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';

import { AuthService } from './auth.service';

/**
 * ERPNext API calls get JSON responses plus the right credentials:
 * "Authorization: token <key>:<secret>" in API-key mode, or the session
 * cookie (withCredentials) in username/password mode.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  if (!auth.isErpRequest(req.url)) return next(req);

  const header = auth.authHeader();
  return next(
    req.clone({
      setHeaders: header ? { Authorization: header, Accept: 'application/json' } : { Accept: 'application/json' },
      withCredentials: auth.usesCookies() || req.withCredentials,
    }),
  );
};
