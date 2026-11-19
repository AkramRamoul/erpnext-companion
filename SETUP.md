# ERPNext Companion — Starter (v0.1)

Goal for tonight: log in to ERPNext from the app and see the item list with stock levels.

## 1. Run a test ERPNext instance (Docker)

```bash
git clone https://github.com/frappe/frappe_docker
cd frappe_docker
docker compose -f pwd.yml up -d
```

Wait a few minutes for the site to finish setting up, then open http://localhost:8080
(login: `Administrator` / `admin`). Run the setup wizard and add a few Items,
a Warehouse, and a Stock Entry (Material Receipt) so some items have stock.

## 2. Generate API keys

In ERPNext: open your User (e.g. Administrator) → **Settings** tab → **API Access** →
**Generate Keys**. Copy the API Secret right away; it is only shown once.
The API Key is shown on the same form.

## 3. Create the Ionic project

```bash
npm i -g @ionic/cli
ionic start erpnext-companion blank --type=angular   # choose "Standalone" when asked
cd erpnext-companion
npm i @capacitor/preferences
```

Then copy the files from this zip into the project, keeping the same paths:

```
proxy.conf.json
src/main.ts                         (replace the generated one)
src/environments/environment.ts     (replace)
src/environments/environment.prod.ts (replace)
src/app/app.routes.ts               (replace)
src/app/core/auth.service.ts
src/app/core/auth.interceptor.ts
src/app/core/auth.guard.ts
src/app/core/erpnext.service.ts
src/app/pages/login/login.page.ts
src/app/pages/items/items.page.ts
```

You can delete the generated `src/app/home` folder.

If your generated project names the root component differently (e.g. `App` in
`app.ts` instead of `AppComponent` in `app.component.ts`), fix the import at the
top of `src/main.ts` to match. Everything else stays the same.

## 4. Avoid CORS in the browser (dev proxy)

ERPNext will block browser requests from `localhost:8100`. In dev, the Angular
dev server proxies `/api` and `/files` to ERPNext instead.

In `angular.json`, under `projects → app → architect → serve → options`, add:

```json
"proxyConfig": "proxy.conf.json"
```

With `useProxy: true` (dev environment), the Server URL typed on the login screen
is ignored and requests go through the proxy to `http://localhost:8080`.

## 5. Run it

```bash
ionic serve
```

Sign in with your API key and secret → you should land on the item list with
search, pull-to-refresh, infinite scroll and stock badges.

## Later: running on a phone

- In `capacitor.config.ts`, enable native HTTP (bypasses CORS on device):
  ```ts
  plugins: { CapacitorHttp: { enabled: true } },
  server: { cleartext: true }, // dev only, if your ERPNext is on plain http
  ```
- On the login screen, use your computer's LAN IP, e.g. `http://192.168.1.20:8080`.
- Production builds use `useProxy: false`, so the typed Server URL is used.

## Notes for v2

- The API secret is stored with Capacitor Preferences, which is not encrypted.
  Before showing this to clients, switch to a secure storage plugin.
- Next screens: Create Sales Order → Barcode scan → Offline queue + sync.
