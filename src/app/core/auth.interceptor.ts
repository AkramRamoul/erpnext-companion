import type { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';

import { AuthService } from './auth.service';

/** Adds "Authorization: token <key>:<secret>" to every ERPNext API call. */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const header = auth.authHeader();

  if (header && auth.isErpRequest(req.url)) {
    req = req.clone({
      setHeaders: { Authorization: header, Accept: 'application/json' },
    });
  }
  return next(req);
};
