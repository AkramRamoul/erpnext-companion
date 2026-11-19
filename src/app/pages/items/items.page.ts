import type { OnInit } from '@angular/core';
import { Component, inject, signal } from '@angular/core';
import type {
  InfiniteScrollCustomEvent,
  RefresherCustomEvent,
  SearchbarCustomEvent,
  SelectCustomEvent,
} from '@ionic/angular';
import {
  IonBadge,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonInfiniteScroll,
  IonInfiniteScrollContent,
  IonItem,
  IonLabel,
  IonList,
  IonRefresher,
  IonRefresherContent,
  IonSearchbar,
  IonSelect,
  IonSelectOption,
  IonSpinner,
  IonThumbnail,
  IonTitle,
  IonToolbar,
  ModalController,
  NavController,
  ToastController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { alertCircleOutline, barcodeOutline, cubeOutline } from 'ionicons/icons';

import { ScannerComponent } from '../../components/scanner.modal';
import type { Item, ItemFilters, ItemGroup } from '../../core/erpnext.service';
import { ErpnextService } from '../../core/erpnext.service';
import { errorMessage } from '../../core/errors';
import { formatNumber } from '../../core/format';
import { warn } from '../../core/haptics';
import { SessionService } from '../../core/session.service';
import { stockColor } from '../../core/status';

const ROOT_GROUP = 'All Item Groups';

const PAGE_SIZE = 20;

@Component({
  selector: 'app-items',
  standalone: true,
  imports: [
    IonHeader,
    IonToolbar,
    IonTitle,
    IonButtons,
    IonButton,
    IonIcon,
    IonContent,
    IonSearchbar,
    IonSelect,
    IonSelectOption,
    IonList,
    IonItem,
    IonLabel,
    IonThumbnail,
    IonBadge,
    IonRefresher,
    IonRefresherContent,
    IonInfiniteScroll,
    IonInfiniteScrollContent,
    IonSpinner,
  ],
  template: `
    <ion-header>
      <ion-toolbar color="primary">
        <ion-title>Items</ion-title>
        <ion-buttons slot="end">
          <ion-button (click)="scan()" aria-label="Scan barcode">
            <ion-icon slot="icon-only" name="barcode-outline"></ion-icon>
          </ion-button>
        </ion-buttons>
      </ion-toolbar>
      <ion-toolbar>
        <ion-searchbar
          placeholder="Search by name or code"
          [debounce]="400"
          (ionInput)="onSearch($event)"
        ></ion-searchbar>
      </ion-toolbar>
      @if (groups().length > 0) {
        <ion-toolbar>
          <ion-select label="Category" interface="popover" [value]="selectedGroup" (ionChange)="onGroupChange($event)">
            <ion-select-option value="">All categories</ion-select-option>
            @for (g of groups(); track g.name) {
              <ion-select-option [value]="g.name">{{ g.name }}</ion-select-option>
            }
          </ion-select>
        </ion-toolbar>
      }
    </ion-header>

    <ion-content>
      <ion-refresher slot="fixed" (ionRefresh)="onRefresh($event)">
        <ion-refresher-content></ion-refresher-content>
      </ion-refresher>

      @if (error()) {
        <div class="state">
          <ion-icon class="state-icon" name="alert-circle-outline"></ion-icon>
          <p>{{ error() }}</p>
          <ion-button fill="outline" (click)="reload()">Retry</ion-button>
        </div>
      } @else if (loading() && items().length === 0) {
        <div class="state"><ion-spinner name="crescent"></ion-spinner></div>
      } @else if (!loading() && items().length === 0) {
        <div class="state">
          <ion-icon class="state-icon" name="cube-outline"></ion-icon>
          <p>No items found.</p>
        </div>
      }

      <ion-list>
        @for (item of items(); track item.item_code) {
          <ion-item button [detail]="false" (click)="open(item)">
            <ion-thumbnail slot="start">
              @if (item.image) {
                <img [src]="imageUrl(item.image)" alt="" (error)="item.image = null" />
              } @else {
                <div class="placeholder"><ion-icon name="cube-outline"></ion-icon></div>
              }
            </ion-thumbnail>
            <ion-label>
              <h2>{{ item.item_name }}</h2>
              <p>{{ item.item_code }} · {{ item.item_group }}</p>
            </ion-label>
            <ion-badge slot="end" class="pill num" [color]="badgeColor(item.stockQty)">
              {{ formatQty(item.stockQty) }} {{ item.stock_uom }}
            </ion-badge>
          </ion-item>
        }
      </ion-list>

      <ion-infinite-scroll [disabled]="done() || loading()" (ionInfinite)="loadMore($event)">
        <ion-infinite-scroll-content></ion-infinite-scroll-content>
      </ion-infinite-scroll>
    </ion-content>
  `,
  styles: [
    `
      ion-thumbnail {
        --size: 48px;
        --border-radius: 8px;
      }
      ion-thumbnail img {
        object-fit: cover;
      }
      .placeholder {
        width: 100%;
        height: 100%;
        display: flex;
        align-items: center;
        justify-content: center;
        background: var(--ion-color-light);
        border-radius: 8px;
        color: var(--ion-color-medium);
        font-size: 22px;
      }
      ion-label h2 {
        font-weight: 500;
      }
      ion-select {
        padding: 0 16px;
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

  readonly items = signal<Item[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly done = signal(false);
  readonly groups = signal<ItemGroup[]>([]);

  filters: ItemFilters = { search: '', groups: [] };
  selectedGroup = '';
  /** Increments on every fresh load so stale responses are ignored. */
  private requestId = 0;

  constructor() {
    addIcons({ alertCircleOutline, barcodeOutline, cubeOutline });
  }

  ngOnInit(): void {
    void this.reload();
    void this.loadGroups();
  }

  private async loadGroups(): Promise<void> {
    try {
      const groups = await this.erp.getItemGroups();
      this.groups.set(groups.filter((g) => g.name !== ROOT_GROUP));
    } catch {
      // Category filter is optional; the list still works without it.
    }
  }

  onGroupChange(ev: SelectCustomEvent<string>): void {
    this.selectedGroup = ev.detail.value ?? '';
    this.filters = { ...this.filters, groups: this.selectedGroup ? this.withSubgroups(this.selectedGroup) : [] };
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
    this.filters = { ...this.filters, search: ev.detail.value ?? '' };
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

  imageUrl(path: string): string {
    return this.erp.fileUrl(path);
  }

  readonly badgeColor = stockColor;

  formatQty(qty = 0): string {
    return formatNumber(qty);
  }

  private async handleError(e: unknown): Promise<void> {
    if (await this.session.handleAuthError(e)) return;
    this.error.set(errorMessage(e, 'items or stock'));
  }
}
