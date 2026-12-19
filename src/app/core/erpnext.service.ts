import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { site } from '../../environments/site';

import { AuthService } from './auth.service';

export interface Item {
  item_code: string;
  item_name: string;
  item_group: string;
  stock_uom: string;
  image: string | null;
  /** Total actual quantity across all warehouses (from the Bin doctype). */
  stockQty?: number;
}

interface ListResponse<T> {
  data: T[];
}

/** Frappe filter rows: [field, op, value] or [child doctype, field, op, value]. */
export type Filter = unknown[];

export interface ItemFilters {
  search: string;
  /** Item Group names to include; empty for all groups. */
  groups: string[];
}

export interface ItemGroup {
  name: string;
  parent_item_group: string;
  is_group: 0 | 1;
}

export interface ItemDetail extends Item {
  description: string | null;
  brand: string | null;
  valuation_rate: number;
  standard_rate: number;
  is_stock_item: 0 | 1;
  disabled: 0 | 1;
}

export interface ItemPrice {
  item_code?: string;
  price_list: string;
  price_list_rate: number;
  currency: string;
  uom: string | null;
}

export interface WarehouseStock {
  warehouse: string;
  actual_qty: number;
  reserved_qty: number;
  projected_qty: number;
}
export interface Appointment {
  name: string;
  patient: string;
  patient_name: string;
  practitioner_name: string;
  department: string;
  appointment_time: string;
  status: string;
}

export type SalesOrderStatus =
  'Draft' | 'On Hold' | 'To Deliver and Bill' | 'To Bill' | 'To Deliver' | 'Completed' | 'Cancelled' | 'Closed';

export interface SalesOrderFilters {
  status?: SalesOrderStatus;
  customer?: string;
  /** Matches customer name or order number. */
  search?: string;
  company?: string;
}

export interface SalesOrder {
  name: string;
  customer: string;
  customer_name: string;
  transaction_date: string;
  delivery_date: string | null;
  grand_total: number;
  currency: string;
  status: SalesOrderStatus;
  per_delivered: number;
  per_billed: number;
}

export interface SalesOrderItem {
  item_code: string;
  item_name: string;
  qty: number;
  uom: string;
  rate: number;
  amount: number;
  delivered_qty: number;
  image?: string | null;
}

export interface SalesOrderTax {
  description: string;
  rate: number;
  tax_amount: number;
}

export interface SalesOrderDoc extends SalesOrder {
  docstatus: 0 | 1 | 2;
  company: string;
  modified: string;
  owner: string;
  total: number;
  net_total: number;
  total_taxes_and_charges: number;
  discount_amount: number;
  rounded_total: number;
  advance_paid: number;
  items: SalesOrderItem[];
  taxes: SalesOrderTax[];
  [key: string]: unknown;
}

export interface NewSalesOrder {
  customer: string;
  company: string;
  delivery_date: string;
  items: { item_code: string; qty: number; rate: number }[];
  submit: boolean;
  warehouse: string | null;
}

export interface Customer {
  name: string;
  customer_name: string;
  customer_group: string;
  territory: string;
  mobile_no: string | null;
  email_id: string | null;
  disabled: 0 | 1;
}

/** What ERPNext needs from a scanned ID card. */
export interface ScannedCard {
  first_name: string;
  last_name: string;
  dob: string | null;
  sex: 'Male' | 'Female' | null;
  id_number: string;
  id_type: 'Permis de conduire' | 'Passeport' | 'Carte nationale';
}

export interface ScanResult {
  id: string;
  /** What opens on the PC: a new appointment, a new patient, or a choice between similar patients. */
  action: 'appointment' | 'patient' | 'choose';
}

export interface CustomerStats {
  orderCount: number;
  orderTotal: number;
  outstanding: number;
}

export interface Company {
  name: string;
  default_currency: string;
}
export interface Warehouse {
  /** Full ID, usually with the company suffix. Send this one to ERPNext. */
  name: string;
  /** Short label for the picker. */
  warehouse_name: string;
}

export interface UserProfile {
  id: string;
  fullName: string;
  image: string | null;
}

/** One submitted order reduced to what the sales chart needs. */
export interface SalesPoint {
  transaction_date: string;
  base_grand_total: number;
}

interface BinRow {
  item_code: string;
  actual_qty: number;
}

interface ListOptions {
  fields: string[];
  filters?: Filter[];
  orFilters?: Filter[];
  orderBy?: string;
  start?: number;
  /** 0 = no limit. */
  limit?: number;
}

const OPEN_STATUSES: SalesOrderStatus[] = ['To Deliver and Bill', 'To Deliver'];

@Injectable({ providedIn: 'root' })
export class ErpnextService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  // ---------------------------------------------------------------- generic

  /** GET /api/resource/<doctype> with Frappe's list parameters. */
  private async list<T>(doctype: string, o: ListOptions): Promise<T[]> {
    let params = new HttpParams()
      .set('fields', JSON.stringify(o.fields))
      .set('limit_page_length', String(o.limit ?? 20));
    if (o.filters?.length) params = params.set('filters', JSON.stringify(o.filters));
    if (o.orFilters?.length) params = params.set('or_filters', JSON.stringify(o.orFilters));
    if (o.orderBy) params = params.set('order_by', o.orderBy);
    if (o.start) params = params.set('limit_start', String(o.start));

    const res = await firstValueFrom(this.http.get<ListResponse<T>>(this.resourceUrl(doctype), { params }));
    return res.data;
  }

  /**
   * Single-row aggregates such as count(name) or sum(grand_total).
   * Works on v13+, where frappe.client.get_count rejects list filters and
   * /api/resource ignores group_by, but plain aggregates are allowed.
   */
  private async aggregate<T extends Record<string, number>>(
    doctype: string,
    exprs: Record<keyof T, string>,
    filters: Filter[],
  ): Promise<T> {
    const fields = Object.entries(exprs).map(([alias, expr]) => `${expr} as ${alias}`);
    const [row] = await this.list<Record<string, number | null>>(doctype, { fields, filters, limit: 1 });
    const out = {} as Record<string, number>;
    for (const alias of Object.keys(exprs)) out[alias] = Number(row?.[alias] ?? 0);
    return out as T;
  }

  async count(doctype: string, filters: Filter[]): Promise<number> {
    return (await this.aggregate<{ n: number }>(doctype, { n: 'count(name)' }, filters)).n;
  }

  private resourceUrl(doctype: string, name?: string): string {
    const path = `/api/resource/${encodeURIComponent(doctype)}`;
    return this.auth.url(name === undefined ? path : `${path}/${encodeURIComponent(name)}`);
  }

  private async call<T>(method: string, body: Record<string, unknown>): Promise<T> {
    const res = await firstValueFrom(this.http.post<{ message: T }>(this.auth.url(`/api/method/${method}`), body));
    return res.message;
  }

  // ---------------------------------------------------------------- user & setup

  /**
   * Username/password sign-in. ERPNext answers with a `sid` session cookie that
   * the browser (or native HTTP layer) keeps and sends with later requests.
   * `device: "mobile"` gives the longer mobile session lifetime and is how
   * Frappe's own mobile app logs in (it also exempts the session from desk CSRF checks).
   */
  async login(usr: string, pwd: string): Promise<{ fullName: string }> {
    const res = await firstValueFrom(
      this.http.post<LoginResponse>(
        this.auth.url('/api/method/login'),
        { usr, pwd, device: 'mobile' },
        { withCredentials: true, headers: { Accept: 'application/json' } },
      ),
    );
    if (res.verification || res.tmp_id) throw new LoginError('two-factor');
    // Website-only users (customers, suppliers) can't use the desk API.
    if (res.message === 'No App') throw new LoginError('no-desk-access');
    return { fullName: res.full_name ?? usr };
  }

  /** Ends the server-side session. Best effort: signing out locally must not depend on it. */
  async logout(): Promise<void> {
    await firstValueFrom(this.http.post(this.auth.url('/api/method/logout'), {}, { withCredentials: true })).catch(
      () => undefined,
    );
  }

  /** Cheap call to check the credentials: returns the user's email/ID ("Guest" if signed out). */
  async getLoggedUser(): Promise<string> {
    const res = await firstValueFrom(
      this.http.get<{ message: string }>(this.auth.url('/api/method/frappe.auth.get_logged_user')),
    );
    return res.message;
  }

  async getProfile(): Promise<UserProfile> {
    const id = await this.getLoggedUser();
    try {
      const [u] = await this.list<{ full_name: string | null; user_image: string | null }>('User', {
        fields: ['full_name', 'user_image'],
        filters: [['name', '=', id]],
        limit: 1,
      });
      return { id, fullName: u?.full_name || id, image: u?.user_image ?? null };
    } catch {
      // Users without read access to User still get a usable profile.
      return { id, fullName: id, image: null };
    }
  }

  async getCompanies(): Promise<Company[]> {
    return this.list<Company>('Company', { fields: ['name', 'default_currency'], orderBy: 'name asc', limit: 0 });
  }
  async getWarehouses(company: string): Promise<Warehouse[]> {
    return this.list<Warehouse>('Warehouse', {
      fields: ['name', 'warehouse_name'],
      filters: [
        ['company', '=', company],
        ['is_group', '=', 0],
        ['disabled', '=', 0],
      ],
      orderBy: 'name asc',
      limit: 0,
    });
  }
  async getAppointments(company: string, date: string): Promise<Appointment[]> {
    return this.list<Appointment>('Patient Appointment', {
      fields: ['name', 'patient', 'patient_name', 'practitioner_name', 'department', 'appointment_time', 'status'],
      filters: [
        ['company', '=', company],
        ['appointment_date', '=', date],
      ],
      orderBy: 'appointment_time asc',
      limit: 0,
    });
  }

  // ---------------------------------------------------------------- items

  /** One page of enabled items matching the filters, with stock totals. */
  async getItems(filters: ItemFilters, start: number, pageLength: number): Promise<Item[]> {
    const where: Filter[] = [['disabled', '=', 0]];
    if (filters.groups.length > 0) where.push(['item_group', 'in', filters.groups]);

    const q = filters.search.trim();
    const items = await this.list<Item>('Item', {
      fields: ['item_code', 'item_name', 'item_group', 'stock_uom', 'image'],
      filters: where,
      orFilters: q
        ? [
            ['item_code', 'like', `%${q}%`],
            ['item_name', 'like', `%${q}%`],
          ]
        : undefined,
      orderBy: 'item_name asc',
      start,
      limit: pageLength,
    });

    if (items.length > 0) {
      const stock = await this.getStockTotals(items.map((i) => i.item_code));
      for (const item of items) item.stockQty = stock.get(item.item_code) ?? 0;
    }
    return items;
  }

  /** Full Item record plus total stock across warehouses. */
  async getItem(itemCode: string): Promise<ItemDetail> {
    const [res, stock] = await Promise.all([
      firstValueFrom(this.http.get<{ data: ItemDetail }>(this.resourceUrl('Item', itemCode))),
      this.getStockTotals([itemCode]),
    ]);
    return { ...res.data, stockQty: stock.get(itemCode) ?? 0 };
  }

  /** Stock per warehouse, skipping warehouses where nothing is on hand or expected. */
  async getItemStock(itemCode: string): Promise<WarehouseStock[]> {
    const rows = await this.list<WarehouseStock>('Bin', {
      fields: ['warehouse', 'actual_qty', 'reserved_qty', 'projected_qty'],
      filters: [['item_code', '=', itemCode]],
      orderBy: 'actual_qty desc',
      limit: 0,
    });
    return rows.filter((r) => r.actual_qty !== 0 || r.projected_qty !== 0 || r.reserved_qty !== 0);
  }

  /** Latest Item Price for the item in a price list, or null if it has none. */
  async getItemPrice(itemCode: string, priceList = 'Standard Selling'): Promise<ItemPrice | null> {
    const prices = await this.getItemPrices([itemCode], priceList);
    return prices.get(itemCode) ?? null;
  }

  /** Latest price per item in one request. */
  async getItemPrices(itemCodes: string[], priceList = 'Standard Selling'): Promise<Map<string, ItemPrice>> {
    const out = new Map<string, ItemPrice>();
    if (itemCodes.length === 0) return out;
    const rows = await this.list<ItemPrice>('Item Price', {
      fields: ['item_code', 'price_list', 'price_list_rate', 'currency', 'uom'],
      filters: [
        ['item_code', 'in', itemCodes],
        ['price_list', '=', priceList],
      ],
      // Oldest first, so the newest price for each item wins below.
      orderBy: 'valid_from asc, modified asc',
      limit: 0,
    });
    for (const r of rows) out.set(r.item_code!, r);
    return out;
  }

  /** Finds an item by barcode (Item Barcode table) or exact item code. */
  async findItemByCode(code: string): Promise<string | null> {
    const c = code.trim();
    if (!c) return null;
    const byBarcode = await this.list<{ name: string }>('Item', {
      fields: ['name'],
      filters: [['Item Barcode', 'barcode', '=', c]],
      limit: 1,
    });
    if (byBarcode[0]) return byBarcode[0].name;
    const byCode = await this.list<{ name: string }>('Item', {
      fields: ['name'],
      filters: [['name', '=', c]],
      limit: 1,
    });
    return byCode[0]?.name ?? null;
  }

  /** All Item Groups, ordered by name (includes the root "All Item Groups"). */
  async getItemGroups(): Promise<ItemGroup[]> {
    return this.list<ItemGroup>('Item Group', {
      fields: ['name', 'parent_item_group', 'is_group'],
      orderBy: 'name asc',
      limit: 0,
    });
  }

  // ---------------------------------------------------------------- sales orders

  /** One page of Sales Orders, newest first; cancelled orders are excluded unless asked for. */
  async getSalesOrders(filters: SalesOrderFilters, start: number, pageLength: number): Promise<SalesOrder[]> {
    const where: Filter[] = [];
    if (filters.status) where.push(['status', '=', filters.status]);
    else where.push(['docstatus', '!=', 2]);
    if (filters.customer) where.push(['customer', '=', filters.customer]);
    if (filters.company) where.push(['company', '=', filters.company]);

    const q = filters.search?.trim();
    return this.list<SalesOrder>('Sales Order', {
      fields: [
        'name',
        'customer',
        'customer_name',
        'transaction_date',
        'delivery_date',
        'grand_total',
        'currency',
        'status',
        'per_delivered',
        'per_billed',
      ],
      filters: where,
      orFilters: q
        ? [
            ['customer_name', 'like', `%${q}%`],
            ['name', 'like', `%${q}%`],
          ]
        : undefined,
      orderBy: 'transaction_date desc, name desc',
      start,
      limit: pageLength,
    });
  }

  async getSalesOrder(name: string): Promise<SalesOrderDoc> {
    const res = await firstValueFrom(this.http.get<{ data: SalesOrderDoc }>(this.resourceUrl('Sales Order', name)));
    return res.data;
  }

  /** Creates a Sales Order; with `submit` it is submitted in the same request. */
  async createSalesOrder(o: NewSalesOrder): Promise<SalesOrderDoc> {
    const body = {
      customer: o.customer,
      company: o.company,
      order_type: 'Sales',
      transaction_date: today(),
      set_warehouse: o.warehouse,
      delivery_date: o.delivery_date,
      items: o.items.map((i) => ({ ...i, delivery_date: o.delivery_date, warehouse: o.warehouse })),
      docstatus: o.submit ? 1 : 0,
    };
    const res = await firstValueFrom(this.http.post<{ data: SalesOrderDoc }>(this.resourceUrl('Sales Order'), body));
    return res.data;
  }

  async submitSalesOrder(doc: SalesOrderDoc): Promise<SalesOrderDoc> {
    return this.call<SalesOrderDoc>('frappe.client.submit', { doc: { ...doc, doctype: 'Sales Order' } });
  }

  async cancelSalesOrder(name: string): Promise<void> {
    await this.call('frappe.client.cancel', { doctype: 'Sales Order', name });
  }

  async deleteSalesOrder(name: string): Promise<void> {
    await firstValueFrom(this.http.delete(this.resourceUrl('Sales Order', name)));
  }

  // ---------------------------------------------------------------- dashboard

  /** Submitted orders between two ISO dates (inclusive), oldest first. */
  async getSalesPoints(company: string, from: string, to: string): Promise<SalesPoint[]> {
    return this.list<SalesPoint>('Sales Order', {
      fields: ['transaction_date', 'base_grand_total'],
      filters: [
        ['docstatus', '=', 1],
        ['company', '=', company],
        ['transaction_date', 'between', [from, to]],
      ],
      orderBy: 'transaction_date asc',
      limit: 0,
    });
  }

  /** Count and sum of submitted orders between two ISO dates, in company currency. */
  async getSalesTotals(company: string, from: string, to: string): Promise<{ orders: number; total: number }> {
    const r = await this.aggregate<{ n: number; total: number }>(
      'Sales Order',
      { n: 'count(name)', total: 'sum(base_grand_total)' },
      [
        ['docstatus', '=', 1],
        ['company', '=', company],
        ['transaction_date', 'between', [from, to]],
      ],
    );
    return { orders: r.n, total: r.total };
  }

  async getOrderCounts(company: string): Promise<{ open: number; overdue: number; drafts: number }> {
    const base: Filter[] = [['company', '=', company]];
    const [open, overdue, drafts] = await Promise.all([
      this.count('Sales Order', [...base, ['status', 'in', OPEN_STATUSES]]),
      this.count('Sales Order', [...base, ['status', 'in', OPEN_STATUSES], ['delivery_date', '<', today()]]),
      this.count('Sales Order', [...base, ['docstatus', '=', 0]]),
    ]);
    return { open, overdue, drafts };
  }

  /** Date of the newest submitted order, to tell "no sales" apart from "no recent sales". */
  async getLastSaleDate(company: string): Promise<string | null> {
    const [row] = await this.list<{ transaction_date: string }>('Sales Order', {
      fields: ['transaction_date'],
      filters: [
        ['docstatus', '=', 1],
        ['company', '=', company],
      ],
      orderBy: 'transaction_date desc',
      limit: 1,
    });
    return row?.transaction_date ?? null;
  }

  // ---------------------------------------------------------------- customers

  async getCustomers(search: string, start: number, pageLength: number): Promise<Customer[]> {
    const q = search.trim();
    return this.list<Customer>('Customer', {
      fields: ['name', 'customer_name', 'customer_group', 'territory', 'mobile_no', 'email_id', 'disabled'],
      filters: [['disabled', '=', 0]],
      orFilters: q
        ? [
            ['customer_name', 'like', `%${q}%`],
            ['name', 'like', `%${q}%`],
            ['mobile_no', 'like', `%${q}%`],
          ]
        : undefined,
      orderBy: 'customer_name asc',
      start,
      limit: pageLength,
    });
  }

  // The next two need id_scan.py in your custom ERPNext app; site.ts says where.

  /**
   * Sends a scanned card to ERPNext, which looks for the patient and opens the
   * right form on the PC where the same user has ERPNext open.
   */
  async sendScan(card: ScannedCard): Promise<ScanResult> {
    return this.call<ScanResult>(`${site.idScanModule}.scan`, { card });
  }

  /** Whether a PC has picked up the scan. */
  async isScanClaimed(id: string): Promise<boolean> {
    return this.call<boolean>(`${site.idScanModule}.is_claimed`, { scan_id: id });
  }

  async getCustomer(name: string): Promise<Customer> {
    const res = await firstValueFrom(this.http.get<{ data: Customer }>(this.resourceUrl('Customer', name)));
    return res.data;
  }

  /** Lifetime submitted orders and unpaid invoices, in company currency. */
  async getCustomerStats(customer: string): Promise<CustomerStats> {
    const [orders, invoices] = await Promise.all([
      this.aggregate<{ n: number; total: number }>(
        'Sales Order',
        { n: 'count(name)', total: 'sum(base_grand_total)' },
        [
          ['customer', '=', customer],
          ['docstatus', '=', 1],
        ],
      ),
      this.aggregate<{ due: number }>('Sales Invoice', { due: 'sum(outstanding_amount)' }, [
        ['customer', '=', customer],
        ['docstatus', '=', 1],
      ]).catch(() => ({ due: 0 })),
    ]);
    return { orderCount: orders.n, orderTotal: orders.total, outstanding: invoices.due };
  }

  // ---------------------------------------------------------------- misc

  /** Full URL for an ERPNext file path such as "/files/photo.jpg". */
  fileUrl(path: string): string {
    return /^https?:\/\//i.test(path) ? path : this.auth.url(path);
  }

  /** Sum Bin.actual_qty per item across warehouses, in a single request. */
  private async getStockTotals(itemCodes: string[]): Promise<Map<string, number>> {
    const rows = await this.list<BinRow>('Bin', {
      fields: ['item_code', 'actual_qty'],
      filters: [['item_code', 'in', itemCodes]],
      limit: 0,
    });
    const totals = new Map<string, number>();
    for (const row of rows) {
      totals.set(row.item_code, (totals.get(row.item_code) ?? 0) + (row.actual_qty ?? 0));
    }
    return totals;
  }
}

/** Today's date as YYYY-MM-DD in local time. */
interface LoginResponse {
  message?: string;
  full_name?: string;
  home_page?: string;
  /** Present when the account has two-factor authentication turned on. */
  verification?: unknown;
  tmp_id?: string;
}

/** A login that reached the server but can't be used by this app. */
export class LoginError extends Error {
  constructor(readonly reason: 'two-factor' | 'no-desk-access') {
    super(reason);
  }
}

export function today(): string {
  return isoDate(new Date());
}

export function isoDate(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}
