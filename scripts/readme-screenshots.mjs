// Takes the README screenshots against a fake ERPNext, so no real data appears.
//
//   npm run screenshots
//
// Builds the app, serves it locally and opens it in Chrome at phone size.
// Every /api request is answered from the made-up data below; any request that
// would leave this machine is blocked.

import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';

import { chromium } from '@playwright/test';

const ROOT = resolve(import.meta.dirname, '..');
const WWW = join(ROOT, 'www');
const OUT = join(ROOT, 'docs', 'screenshots');

// ------------------------------------------------------------------ fake data

const iso = (daysFromToday) => {
  const d = new Date();
  d.setDate(d.getDate() + daysFromToday);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Same numbers on every run. */
let seed = 7;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

const COMPANY = 'Demo Clinic';
const CURRENCY = 'DZD';

const WAREHOUSES = ['Central Pharmacy', 'Laboratory', 'Emergency', 'Operating Theatre', 'Radiology'].map((w) => ({
  name: `${w} - DC`,
  warehouse_name: w,
  company: COMPANY,
  is_group: 0,
  disabled: 0,
}));

const GROUPS = ['All Item Groups', 'MEDICAMENTS', 'MATERIEL MEDICAL', 'REACTIFS LABO', 'RADIOLOGIE'].map((name, i) => ({
  name,
  parent_item_group: i ? 'All Item Groups' : '',
  is_group: i ? 0 : 1,
}));

// [code, name, group, uom, price, stock per warehouse]
const ITEM_ROWS = [
  ['AMOX500', 'AMOXICILLINE 500MG GELULES B/12', 'MEDICAMENTS', 'BTE', 320, [412, 0, 36, 0, 0]],
  ['BETA125', 'BETADINE DERMIQUE 10% FLACON 125ML', 'MEDICAMENTS', 'FLACON', 410, [88, 0, 14, 22, 0]],
  ['CATH20G', 'CATHETER IV 20G ROSE', 'MATERIEL MEDICAL', 'PIECE', 95, [1250, 0, 180, 60, 0]],
  ['COMP1010', 'COMPRESSES STERILES 10X10 B/50', 'MATERIEL MEDICAL', 'BTE', 260, [4, 0, 3, 0, 0]],
  ['CONTR100', 'PRODUIT DE CONTRASTE IODE 100ML', 'RADIOLOGIE', 'FLACON', 2900, [0, 0, 0, 0, 0]],
  ['GANTN-M', 'GANTS NITRILE NON POUDRES TAILLE M B/100', 'MATERIEL MEDICAL', 'BTE', 850, [640, 120, 75, 44, 18]],
  ['GLYC-R', 'REACTIF GLUCOSE GOD-PAP 4X100ML', 'REACTIFS LABO', 'COFFRET', 6400, [0, 9, 0, 0, 0]],
  ['IBU400', 'IBUPROFENE 400MG COMPRIMES B/30', 'MEDICAMENTS', 'BTE', 180, [960, 0, 48, 0, 0]],
  ['OMEP20', 'OMEPRAZOLE 20MG GELULES B/14', 'MEDICAMENTS', 'BTE', 240, [2, 0, 1, 0, 0]],
  ['PARA1G', 'PARACETAMOL 1G INJECTABLE FLACON 100ML', 'MEDICAMENTS', 'FLACON', 165, [2264, 0, 310, 120, 0]],
  ['SER09', 'SERUM SALE 0.9% POCHE 500ML', 'MEDICAMENTS', 'POCHE', 120, [5010, 0, 640, 210, 0]],
  ['SERI5', 'SERINGUE 5ML LUER LOCK', 'MATERIEL MEDICAL', 'PIECE', 18, [7200, 300, 900, 150, 40]],
  ['TUBE-EDTA', 'TUBE EDTA 4ML BOUCHON VIOLET B/100', 'REACTIFS LABO', 'BTE', 1900, [0, 2725, 40, 0, 0]],
];

const ITEMS = ITEM_ROWS.map(([item_code, item_name, item_group, stock_uom, price]) => ({
  name: item_code,
  item_code,
  item_name,
  item_group,
  stock_uom,
  image: null,
  description: null,
  brand: null,
  valuation_rate: Math.round(price * 0.7),
  standard_rate: price,
  is_stock_item: 1,
  disabled: 0,
}));

const BINS = ITEM_ROWS.flatMap(([code, , , , , stock]) =>
  stock.map((qty, i) => ({
    item_code: code,
    warehouse: WAREHOUSES[i].name,
    actual_qty: qty,
    reserved_qty: qty > 100 ? Math.round(qty * 0.05) : 0,
    projected_qty: qty,
  })),
);

const PRICES = ITEM_ROWS.map(([code, , , uom, price]) => ({
  item_code: code,
  price_list: 'Standard Selling',
  price_list_rate: price,
  currency: CURRENCY,
  uom,
}));

const PEOPLE = [
  'AMINA BELKACEM',
  'KARIM BENALI',
  'LINA AMRANI',
  'MEHDI KACI',
  'NADIA BOUZID',
  'OMAR CHERIF',
  'RAYAN TALEB',
  'SARAH MANSOURI',
  'SOFIA MEZIANE',
  'YASMINE HADDAD',
  'YOUCEF LARBI',
  'ZINEB HAMIDI',
];

const CUSTOMERS = PEOPLE.map((customer_name, i) => ({
  name: `PAT-${String(1041 + i).padStart(5, '0')}`,
  customer_name,
  customer_group: 'All Customer Groups',
  territory: i % 3 ? 'All Territories' : 'City Centre',
  mobile_no: i % 2 ? null : `0550 00 ${String(10 + i * 7).padStart(2, '0')} ${String(30 + i).padStart(2, '0')}`,
  email_id: null,
  disabled: 0,
}));

const STATUSES = [
  ['Draft', 0],
  ['To Deliver and Bill', 1],
  ['To Deliver and Bill', 1],
  ['To Bill', 1],
  ['Completed', 1],
  ['To Deliver and Bill', 1],
  ['Completed', 1],
  ['Draft', 0],
  ['To Deliver', 1],
  ['Completed', 1],
  ['Cancelled', 2],
  ['Completed', 1],
];

const ORDERS = [];
for (let n = 0; n < 60; n++) {
  // Recent orders in every state; older ones mostly done, with a few left overdue.
  const [status, docstatus] =
    n < STATUSES.length
      ? STATUSES[n]
      : n % 13 === 0
        ? ['Cancelled', 2]
        : n % 9 === 0
          ? ['To Deliver and Bill', 1]
          : ['Completed', 1];
  const c = CUSTOMERS[(n * 5) % CUSTOMERS.length];
  const lines = ITEMS.filter((_, i) => (n + i) % 4 === 0).slice(0, 2 + (n % 3));
  const items = lines.map((it, i) => {
    const qty = 1 + ((n + i) % 4);
    const rate = PRICES.find((p) => p.item_code === it.item_code).price_list_rate;
    const done = status === 'Completed' || status === 'To Bill';
    return {
      item_code: it.item_code,
      item_name: it.item_name,
      qty,
      uom: it.stock_uom,
      rate,
      amount: qty * rate,
      delivered_qty: done ? qty : 0,
      image: null,
    };
  });
  const total = items.reduce((s, l) => s + l.amount, 0);
  const date = iso(-Math.floor(n / 3));
  ORDERS.push({
    name: `SO-2026-${String(1460 - n).padStart(5, '0')}`,
    customer: c.name,
    customer_name: c.customer_name,
    company: COMPANY,
    transaction_date: date,
    delivery_date: iso(-Math.floor(n / 3) + 1),
    grand_total: total,
    base_grand_total: total,
    rounded_total: total,
    total,
    net_total: total,
    total_taxes_and_charges: 0,
    discount_amount: 0,
    advance_paid: 0,
    currency: CURRENCY,
    status,
    docstatus,
    per_delivered: status === 'Completed' || status === 'To Bill' ? 100 : 0,
    per_billed: status === 'Completed' ? 100 : 0,
    modified: `${date} 10:12:00`,
    owner: 'demo@example.com',
    items,
    taxes: [],
  });
}

// Submitted sales for the Today chart: a few orders a day over the last 90 days.
const SALES = [];
for (let d = -120; d <= 0; d++) {
  const n = 3 + Math.floor(rand() * 6);
  for (let i = 0; i < n; i++) {
    const t = 400 + Math.round(rand() * 5200);
    SALES.push({ transaction_date: iso(d), base_grand_total: t, grand_total: t, company: COMPANY, docstatus: 1 });
  }
}

const APPOINTMENTS = [
  ['08:30:00', 'Dr. Haddad', 'General Medicine', 'Checked Out'],
  ['09:00:00', 'Dr. Haddad', 'General Medicine', 'Checked In'],
  ['09:45:00', 'Dr. Rahmani', 'Cardiology', 'Scheduled'],
  ['10:30:00', 'Dr. Rahmani', 'Cardiology', 'Scheduled'],
  ['11:15:00', 'Dr. Ouali', 'Radiology', 'Scheduled'],
  ['14:00:00', 'Dr. Haddad', 'General Medicine', 'Scheduled'],
].map(([appointment_time, practitioner_name, department, status], i) => ({
  name: `APP-${String(880 + i).padStart(5, '0')}`,
  patient: CUSTOMERS[i * 2 + 1].name,
  patient_name: CUSTOMERS[i * 2 + 1].customer_name,
  practitioner_name,
  department,
  appointment_time,
  status,
  company: COMPANY,
  appointment_date: iso(0),
}));

const TABLES = {
  Company: [{ name: COMPANY, default_currency: CURRENCY }],
  Warehouse: WAREHOUSES,
  'Item Group': GROUPS,
  Item: ITEMS,
  Bin: BINS,
  'Item Price': PRICES,
  Customer: CUSTOMERS,
  'Sales Order': ORDERS,
  'Sales Invoice': [],
  'Patient Appointment': APPOINTMENTS,
  User: [{ name: 'demo@example.com', full_name: 'Sam Demo', user_image: null }],
};

// ------------------------------------------------------------------ fake ERPNext

function matches(row, [field, op, value, ...rest]) {
  if (rest.length) return false; // child-table filters (barcodes): nothing matches
  const v = row[field];
  switch (op) {
    case '=':
      return v === value;
    case '!=':
      return v !== value;
    case '<':
      return v < value;
    case 'in':
      return value.includes(v);
    case 'between':
      return v >= value[0] && v <= value[1];
    case 'like':
      return String(v ?? '')
        .toLowerCase()
        .includes(String(value).replaceAll('%', '').toLowerCase());
    default:
      throw new Error(`Unsupported filter op ${op}`);
  }
}

function listResponse(doctype, params) {
  // Daily sales for the chart come from SALES; the order list from ORDERS.
  const fields = JSON.parse(params.get('fields') ?? '[]');
  const wantsSales = doctype === 'Sales Order' && fields.includes('base_grand_total');
  let rows = wantsSales ? SALES : (TABLES[doctype] ?? []);
  const filters = JSON.parse(params.get('filters') ?? '[]');
  const orFilters = JSON.parse(params.get('or_filters') ?? '[]');
  rows = rows.filter((r) => filters.every((f) => matches(r, f)));
  if (orFilters.length) rows = rows.filter((r) => orFilters.some((f) => matches(r, f)));

  const aggregates = fields.filter((f) => f.includes(' as '));
  if (aggregates.length) {
    const sumOver = doctype === 'Sales Order' ? [...ORDERS, ...SALES] : rows;
    const base = doctype === 'Sales Order' ? sumOver.filter((r) => filters.every((f) => matches(r, f))) : rows;
    const out = {};
    for (const f of aggregates) {
      const [expr, alias] = f.split(' as ');
      const col = expr.match(/\((.+)\)/)[1];
      out[alias] = expr.startsWith('count') ? base.length : base.reduce((s, r) => s + (r[col] ?? 0), 0);
    }
    return [out];
  }

  const order = params.get('order_by');
  if (order) {
    const [col, dir] = order.split(',')[0].trim().split(/\s+/);
    rows = [...rows].sort((a, b) => (a[col] < b[col] ? -1 : a[col] > b[col] ? 1 : 0) * (dir === 'desc' ? -1 : 1));
  }
  const start = Number(params.get('limit_start') ?? 0);
  const limit = Number(params.get('limit_page_length') ?? 20);
  return rows.slice(start, limit ? start + limit : undefined);
}

function fakeErpnext(url, method) {
  const path = decodeURIComponent(url.pathname);
  if (path === '/api/method/frappe.auth.get_logged_user') return { message: 'demo@example.com' };
  if (path.startsWith('/api/method/')) return { message: true };
  const [, , , doctype, name] = path.split('/');
  if (method !== 'GET') throw new Error(`Refusing ${method} ${path}`);
  if (name) {
    const doc = (TABLES[doctype] ?? []).find((r) => r.name === name);
    if (!doc) return null;
    return { data: doc };
  }
  return { data: listResponse(doctype, url.searchParams) };
}

// ------------------------------------------------------------------ app server

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };

function serve() {
  const server = createServer((req, res) => {
    let file = join(WWW, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!file.startsWith(WWW) || !existsSync(file) || statSync(file).isDirectory()) file = join(WWW, 'index.html');
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
    res.end(readFileSync(file));
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server)));
}

// ------------------------------------------------------------------ shots

const DRAFT = {
  customer: { name: CUSTOMERS[0].name, customer_name: CUSTOMERS[0].customer_name },
  deliveryDate: iso(1),
  warehouse: WAREHOUSES[0].name,
  lines: [
    ['PARA1G', 4],
    ['SER09', 6],
    ['OMEP20', 1],
  ].map(([code, qty]) => {
    const it = ITEMS.find((i) => i.item_code === code);
    const stock = BINS.filter((b) => b.item_code === code).reduce((s, b) => s + b.actual_qty, 0);
    return {
      item_code: code,
      item_name: it.item_name,
      uom: it.stock_uom,
      image: null,
      qty,
      rate: it.standard_rate,
      stockQty: stock,
    };
  }),
};

const SHOTS = [
  ['stock', '/tabs/items', 'light'],
  ['item', '/tabs/items/PARA1G', 'light'],
  ['orders', '/tabs/sales-orders', 'light'],
  ['order', `/tabs/sales-orders/${ORDERS[1].name}`, 'light'],
  ['new-order', '/tabs/sales-orders/new', 'light'],
  ['patient', `/tabs/customers/${CUSTOMERS[0].name}`, 'light'],
  ['appointments', '/tabs/appointments', 'light'],
  ['today', '/tabs/home', 'light'],
  ['stock-dark', '/tabs/items', 'dark'],
];

async function main() {
  execSync('npx ng build --configuration development', { cwd: ROOT, stdio: 'inherit' });
  mkdirSync(OUT, { recursive: true });
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ channel: 'chrome', args: ['--lang=en-GB'] });

  try {
    for (const [file, path, theme] of SHOTS) {
      const signedIn = true;
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
        locale: 'en-GB',
        colorScheme: theme,
      });
      await context.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort(); // nothing leaves this machine
        if (url.pathname.startsWith('/files/')) return route.abort();
        if (!url.pathname.startsWith('/api/')) return route.continue();
        const body = fakeErpnext(url, route.request().method());
        return route.fulfill(body ? { json: body } : { status: 404, json: {} });
      });
      await context.addInitScript(
        ({ signedIn, theme, draft }) => {
          localStorage.clear();
          const set = (k, v) => localStorage.setItem(`CapacitorStorage.${k}`, v);
          set('pref_theme', theme);
          set('order_draft', JSON.stringify(draft));
          if (signedIn)
            set('erpnext_credentials', JSON.stringify({ kind: 'session', baseUrl: '', user: 'demo@example.com' }));
        },
        { signedIn, theme, draft: DRAFT },
      );
      const page = await context.newPage();
      await page.goto(origin + path);
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(1200); // page transitions and chart animation
      await page.screenshot({ path: join(OUT, `${file}.png`) });
      console.log(`docs/screenshots/${file}.png`);
      await context.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
}

await main();
