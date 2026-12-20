# ERPNext Companion

An Android app for clinic staff who work in [ERPNext](https://erpnext.com) all day. It answers the questions they ask
most often, such as "do we have it?", "what does it cost?", "what's on this patient's order?" and "how are we doing
today?", without going back to a desktop.

Built with Ionic, Angular and Capacitor against ERPNext v13, for a working clinic with tens of thousands of items,
patients and orders.

<p>
  <img src="docs/screenshots/stock.png" width="200" alt="Stock list: carton-style rows with a category band and the quantity on hand in large type">
  <img src="docs/screenshots/item.png" width="200" alt="Item page: total on hand, price, and a bar per warehouse">
  <img src="docs/screenshots/orders.png" width="200" alt="Sales orders filtered by status, with the order in progress pinned on top">
  <img src="docs/screenshots/today.png" width="200" alt="Today dashboard: 30-day sales chart and orders that need action">
</p>
<p>
  <img src="docs/screenshots/new-order.png" width="200" alt="New order with patient, delivery date, warehouse and quantity steppers">
  <img src="docs/screenshots/patient.png" width="200" alt="Patient page with lifetime sales, unpaid invoices and recent orders">
  <img src="docs/screenshots/appointments.png" width="200" alt="The day's appointments, with a button to scan an ID card">
  <img src="docs/screenshots/stock-dark.png" width="200" alt="Stock list in dark mode">
</p>

<sub>Screenshots use made-up data. See [Screenshots](#screenshots).</sub>

## What it does

- **Stock.** Search items or scan a barcode, filter by category and see stock across every warehouse. Low and
  out-of-stock items are marked by shape as well as colour.
- **Orders.** Browse sales orders by status, then submit, cancel or delete drafts. Build a new order with patient and
  item pickers, live prices and stock. The order in progress is saved on the phone, so it survives a restart.
- **Patients.** See lifetime sales, unpaid invoices and recent orders, then call, message on WhatsApp
  or email, or start an order in one tap.
- **Appointments and ID scan.** The day's appointments. Scanning a patient's ID card reads its machine-readable lines
  on the phone, and the reception PC opens the right ERPNext form: their appointment, a new patient record, or a choice
  between similar patients.
- **Today.** Sales for 7, 30 or 90 days compared with the period before, plus open, overdue and draft orders.
- **Sign-in.** With an ERPNext username and password (session cookie, no password stored), or an API key.
- **Light and dark themes.** Plus a company switcher for sites with more than one company.

## Design

The visual language comes from medicine cartons, the thing staff handle all day: a white face, one strong colour band
that names the category, and the key number printed large. Each category and order state has a fixed band colour, and
every state is also shown by form (a solid, hollow or struck mark), so colour is never the only signal.

## How it's built

|         |                                                                                                                                                           |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App     | Angular 22 (standalone components, signals) and Ionic 9                                                                                                   |
| Android | Capacitor 8, with a small native plugin around Google ML Kit text recognition for the ID scanner                                                          |
| ERPNext | Frappe REST API: `/api/resource` lists with filters, plus single-row aggregates (`count`, `sum`) for dashboard figures that v13 can't group on the server |
| Tests   | Vitest unit tests, including the machine-readable zone (MRZ) parser and its check digits                                                                  |

Some decisions worth reading in the code:

- [`mrz.ts`](src/app/core/mrz.ts) and [`mrz-reader.ts`](src/app/core/mrz-reader.ts) parse ID cards, passports and
  driving licences from noisy OCR text. A result counts only once a second camera frame agrees on the names, so a
  misread letter never reaches ERPNext.
- [`session.service.ts`](src/app/core/session.service.ts) tells an expired session apart from a real permission error,
  even though ERPNext answers both with HTTP 403.
- [`erpnext.service.ts`](src/app/core/erpnext.service.ts) keeps every ERPNext call in one place, typed.

## Running it

You need Node 22.22 or later and an ERPNext v13 or later site you can sign in to.

```bash
npm install     # also creates src/environments/site.ts from site.example.ts
npm start       # http://localhost:4200
```

In development, API calls go through [`proxy.conf.json`](proxy.conf.json) to `http://localhost:8000` to avoid CORS.
Change the target there if your ERPNext site is elsewhere.

`src/environments/site.ts` holds the settings for your site and is ignored by git:

- `idScanModule`: the Python module in your custom ERPNext app that receives ID scans. The rest of the app works
  without it.
- `companySuffixes`: the company abbreviations ERPNext adds to names (`Pharmacy - DC`), hidden in category labels.

### On an Android phone

```bash
npm run build
npx cap sync android
npx cap open android   # then run from Android Studio
```

On the phone, type your ERPNext server's address on the login screen.

### Checks

```bash
npm run lint
npm run test:unit
```

## Screenshots

The screenshots come from [`scripts/readme-screenshots.mjs`](scripts/readme-screenshots.mjs). It runs the real app in
Chrome at phone size and answers every API request from made-up data, blocking any request that would leave the
machine. To take them again:

```bash
npm run screenshots
```
