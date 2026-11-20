import type { OnInit } from '@angular/core';
import { Component, computed, inject, signal } from '@angular/core';
import type { InfiniteScrollCustomEvent, RefresherCustomEvent, SearchbarCustomEvent } from '@ionic/angular';
import {
  IonButton,
  IonContent,
  IonHeader,
  IonIcon,
  IonInfiniteScroll,
  IonInfiniteScrollContent,
  IonRefresher,
  IonRefresherContent,
  IonSearchbar,
  IonToolbar,
  ModalController,
  NavController,
  ToastController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { alertCircleOutline, barcodeOutline, cubeOutline, searchOutline } from 'ionicons/icons';

import { StockMarkComponent } from '../../components/marks';
import { ScannerComponent } from '../../components/scanner.modal';
import { bandVar, categoryBand, categoryLabel } from '../../core/bands';
import { CompanyService } from '../../core/company.service';
import type { Item, ItemFilters, ItemGroup } from '../../core/erpnext.service';
import { ErpnextService } from '../../core/erpnext.service';
import { errorMessage } from '../../core/errors';
import { formatNumber } from '../../core/format';
import { warn } from '../../core/haptics';
import { SessionService } from '../../core/session.service';
import { TAB_BANDS } from '../tabs/tabs.page';

const ROOT_GROUP = 'All Item Groups';
/** ERPNext folders that only hold other groups; their children are the real categories. */
const CONTAINER = /GROUPES D'ARTICLES/i;
const PAGE_SIZE = 20;

@Component({
  selector: 'app-items',
  standalone: true,
  imports: [
    IonHeader,
    IonToolbar,
    IonButton,
    IonIcon,
    IonContent,
    IonSearchbar,
    IonRefresher,
    IonRefresherContent,
    IonInfiniteScroll,
    IonInfiniteScrollContent,
    StockMarkComponent,
  ],
  host: { '[style.--tab-band]': 'tabBand' },
  template: `
    <ion-header class="carton-bar slim">
      <ion-toolbar></ion-toolbar>
    </ion-header>

    <ion-content>
      <ion-refresher slot="fixed" (ionRefresh)="onRefresh($event)">
        <ion-refresher-content></ion-refresher-content>
      </ion-refresher>

      <header class="page-title">
        <h1>Stock</h1>
        <p>{{ company.current()?.name ?? 'Loading company…' }} · all warehouses</p>
      </header>

      <div class="ruled-field" role="search">
        <ion-searchbar
          placeholder="Search items"
          [debounce]="400"
          [searchIcon]="'search-outline'"
          (ionInput)="onSearch($event)"
          aria-label="Search items by name or code"
        ></ion-searchbar>
        <button class="field-action" type="button" (click)="scan()" aria-label="Scan a barcode">
          <ion-icon name="barcode-outline" aria-hidden="true"></ion-icon>
          Scan
        </button>
      </div>

      @if (chipGroups().length > 0) {
        <nav class="chip-row" aria-label="Filter by category">
          <button class="chip" type="button" [attr.aria-pressed]="selectedGroup() === ''" (click)="selectGroup('')">
            All
          </button>
          @for (g of chipGroups(); track g.name) {
            <button
              class="chip"
              type="button"
              [style.--band]="band(g.name)"
              [attr.aria-pressed]="selectedGroup() === g.name"
              (click)="selectGroup(g.name)"
            >
              <span class="swatch" aria-hidden="true"></span>{{ label(g.name) }}
            </button>
          }
        </nav>
      } @else {
        <div class="chip-gap"></div>
      }

      @if (error()) {
        <div class="state">
          <ion-icon class="state-icon" name="alert-circle-outline"></ion-icon>
          <p>{{ error() }}</p>
          <ion-button fill="outline" (click)="reload()">Try again</ion-button>
        </div>
      } @else if (loading() && items().length === 0) {
        @for (g of ghosts; track g) {
          <div class="carton ghost" aria-hidden="true">
            <div><i></i><i></i></div>
            <b></b>
          </div>
        }
      } @else if (!loading() && items().length === 0) {
        <div class="state">
          <ion-icon class="state-icon" name="cube-outline"></ion-icon>
          <strong>No items found</strong>
          <p>
            @if (filters.search) {
              Nothing matches “{{ filters.search }}”{{ selectedGroup() ? ' in ' + label(selectedGroup()) : '' }}. Try
              part of the name or the item code.
            } @else {
              This category has no active items.
            }
          </p>
        </div>
      }

      <div role="list">
        @for (item of items(); track item.item_code) {
          <button
            class="carton"
            role="listitem"
            type="button"
            [style.--band]="band(item.item_group)"
            (click)="open(item)"
            [attr.aria-label]="item.item_name + ', ' + fmt(item.stockQty ?? 0) + ' ' + item.stock_uom + ' on hand'"
          >
            <div>
              <h2>{{ item.item_name }}</h2>
              <p class="facts">{{ label(item.item_group) }}</p>
            </div>
            <div class="end">
              <span class="count num" [class.out]="(item.stockQty ?? 0) <= 0">{{ fmt(item.stockQty ?? 0) }}</span>
              <span class="unit">{{ item.stock_uom }}</span>
              <app-stock-mark [qty]="item.stockQty ?? 0"></app-stock-mark>
            </div>
          </button>
        }
      </div>

      <ion-infinite-scroll [disabled]="done() || loading()" (ionInfinite)="loadMore($event)">
        <ion-infinite-scroll-content></ion-infinite-scroll-content>
      </ion-infinite-scroll>
    </ion-content>
  `,
  styles: [
    `
      .chip-gap {
        height: 12px;
      }
      .carton .end {
        min-width: 64px;
      }
    `,
  ],
})
export class ItemsPage implements OnInit {
  private readonly erp = inject(ErpnextService);
  private readonly session = inject(SessionService);
  private readonly modals = inject(ModalController);
  private readonly toasts = inject(ToastController);
  private readonly nav = inject(NavController);
  readonly company = inject(CompanyService);

  readonly tabBand = TAB_BANDS.items;
  readonly ghosts = [1, 2, 3, 4, 5, 6];

  readonly items = signal<Item[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly done = signal(false);
  readonly groups = signal<ItemGroup[]>([]);
  readonly selectedGroup = signal('');

  /** Top-level categories as chips: children of the root or of ERPNext's container folders. */
  readonly chipGroups = computed(() =>
    this.groups().filter(
      (g) =>
        !CONTAINER.test(g.name) &&
        (!g.parent_item_group || g.parent_item_group === ROOT_GROUP || CONTAINER.test(g.parent_item_group)),
    ),
  );

  filters: ItemFilters = { search: '', groups: [] };
  /** Increments on every fresh load so stale responses are ignored. */
  private requestId = 0;

  readonly fmt = formatNumber;
  readonly label = categoryLabel;

  constructor() {
    addIcons({ alertCircleOutline, barcodeOutline, cubeOutline, searchOutline });
  }

  ngOnInit(): void {
    void this.reload();
    void this.loadGroups();
    this.company.ensure().catch(() => undefined);
  }

  band(group: string): string {
    return bandVar(categoryBand(group));
  }

  private async loadGroups(): Promise<void> {
    try {
      const groups = await this.erp.getItemGroups();
      this.groups.set(groups.filter((g) => g.name !== ROOT_GROUP));
    } catch {
      // Category filter is optional; the list still works without it.
    }
  }

  selectGroup(name: string): void {
    if (name === this.selectedGroup()) return;
    this.selectedGroup.set(name);
    this.filters = { ...this.filters, groups: name ? this.withSubgroups(name) : [] };
    this.items.set([]);
    void this.reload();
  }

  /** The group plus every group nested under it, so parent categories include their children's items. */
  private withSubgroups(root: string): string[] {
    const result = [root];
    // for-of also visits groups pushed during the loop, walking the tree breadth-first.
    for (const parent of result) {
      for (const g of this.groups()) {
        if (g.parent_item_group === parent) result.push(g.name);
      }
    }
    return result;
  }

  async reload(): Promise<void> {
    const id = ++this.requestId;
    this.loading.set(true);
    this.error.set(null);
    this.done.set(false);
    try {
      const page = await this.erp.getItems(this.filters, 0, PAGE_SIZE);
      if (id !== this.requestId) return;
      this.items.set(page);
      this.done.set(page.length < PAGE_SIZE);
    } catch (e) {
      if (id === this.requestId) await this.handleError(e);
    } finally {
      if (id === this.requestId) this.loading.set(false);
    }
  }

  onSearch(ev: SearchbarCustomEvent): void {
    this.filters = { ...this.filters, search: (ev.detail.value ?? '').trim() };
    void this.reload();
  }

  async onRefresh(ev: RefresherCustomEvent): Promise<void> {
    await this.reload();
    await ev.target.complete();
  }

  async loadMore(ev: InfiniteScrollCustomEvent): Promise<void> {
    const id = this.requestId;
    try {
      const page = await this.erp.getItems(this.filters, this.items().length, PAGE_SIZE);
      if (id !== this.requestId) return;
      this.items.update((list) => [...list, ...page]);
      if (page.length < PAGE_SIZE) this.done.set(true);
    } catch (e) {
      if (id === this.requestId) await this.handleError(e);
    } finally {
      await ev.target.complete();
    }
  }

  open(item: Item): void {
    void this.nav.navigateForward(['/tabs/items', item.item_code]);
  }

  async scan(): Promise<void> {
    const m = await this.modals.create({ component: ScannerComponent });
    await m.present();
    const { data, role } = await m.onWillDismiss<string>();
    if (role !== 'scan' || !data) return;
    let message: string;
    try {
      const code = await this.erp.findItemByCode(data);
      if (code) {
        void this.nav.navigateForward(['/tabs/items', code]);
        return;
      }
      message = `No item with barcode or code “${data}”.`;
    } catch (e) {
      message = errorMessage(e, 'that item');
    }
    warn();
    const t = await this.toasts.create({ message, duration: 2500 });
    await t.present();
  }

  private async handleError(e: unknown): Promise<void> {
    if (await this.session.handleAuthError(e)) return;
    this.error.set(errorMessage(e, 'items or stock'));
  }
}
