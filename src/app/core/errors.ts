import { HttpErrorResponse } from '@angular/common/http';

/** True when the API key was revoked or the secret regenerated. */
export function isUnauthorized(e: unknown): boolean {
  return e instanceof HttpErrorResponse && e.status === 401;
}

/** User-facing message for a failed load; `what` names the data, e.g. "items". */
export function errorMessage(e: unknown, what: string): string {
  if (e instanceof HttpErrorResponse) {
    if (e.status === 0) return "Can't reach the server.";
    if (e.status === 403) return `This user doesn't have permission to read ${what}.`;
    if (e.status === 404) return `Not found.`;
    return `Could not load ${what} (HTTP ${e.status}: ${serverMessage(e)}). Pull down to try again.`;
  }
  return `Could not load ${what}. Pull down to try again.`;
}

/** Message for a failed write (save, submit, cancel); `what` is e.g. "submit this order". */
export function actionError(e: unknown, what: string): string {
  if (e instanceof HttpErrorResponse) {
    if (e.status === 0) return "Can't reach the server. Nothing was changed.";
    if (e.status === 403) return `You don't have permission to ${what}.`;
    return `Could not ${what}: ${serverMessage(e)}`;
  }
  return `Could not ${what}.`;
}

/** Frappe puts the real reason in `exception` or JSON-encoded `_server_messages`. */
function serverMessage(e: HttpErrorResponse): string {
  const body = e.error as { exception?: string; _server_messages?: string } | null;
  if (body?.exception) return body.exception.split('\n')[0];
  if (body?._server_messages) {
    try {
      const msgs = (JSON.parse(body._server_messages) as string[]).map((m) => {
        try {
          return (JSON.parse(m) as { message?: string }).message ?? m;
        } catch {
          return m;
        }
      });
      return msgs.join('; ').replace(/<[^>]+>/g, '');
    } catch {
      // fall through
    }
  }
  return e.statusText || e.message;
}
