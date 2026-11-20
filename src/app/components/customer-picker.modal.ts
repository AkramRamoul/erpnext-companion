import type { OnInit } from '@angular/core';
import { Component, inject, signal } from '@angular/core';
import type { InfiniteScrollCustomEvent, SearchbarCustomEvent } from '@ionic/angular';
import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonInfiniteScroll,
  IonInfiniteScrollContent,
  IonSearchbar,
  IonTitle,
  IonToolbar,
  ModalController,
} from '@ionic/angular';

import type { Customer } from '../core/erpnext.service';
import { ErpnextService } from '../core/erpnext.service';
import { errorMessage } from '../core/errors';

import { initials } from './initials';

const PAGE = 30;

/** Searchable patient list; dismisses with the chosen Customer, role "select". */
@Component({
  selector: 'app-customer-picker',
  standalone: true,
  imports: [
    IonHeader,
    IonToolbar,
    IonTitle,
    IonButtons,
    IonButton,
    IonContent,
    IonSearchbar,
    IonInfiniteScroll,
    IonInfiniteScrollContent,
  ],
  host: { style: '--tab-band: var(--band-magenta)' },
  template: `
    <ion-header class="carton-bar">
      <ion-toolbar>
        <ion-title>Choose patient</ion-title>
        <ion-buttons slot="end"><ion-button (click)="close()">Cancel</ion-button></ion-buttons>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="ruled-field search" role="search">
        <ion-searchbar
          placeholder="Name or phone"
          [debounce]="350"
          searchIcon="search-outline"
          (ionInput)="onSearch($event)"
          aria-label="Search patients"
        ></ion-searchbar>
      </div>
      @if (error()) {
        <div class="state">
          <p>{{ error() }}</p>
        </div>
      } @else if (loading() && customers().length === 0) {
        @for (g of [1, 2, 3, 4, 5]; track g) {
          <div class="pick ghost" aria-hidden="true"><b></b><i></i></div>
        }
      } @else if (customers().length === 0) {
        <div class="state">
          <p>No patients match “{{ search }}”.</p>
        </div>
      }
      <div role="list" class="list">
        @for (c of customers(); track c.name) {
          <button class="pick" type="button" role="listitem" (click)="pick(c)">
            <span class="mono" aria-hidden="true">{{ initials(c.customer_name) }}</span>
            <span class="who">
              <strong>{{ c.customer_name }}</strong>
              @if (c.mobile_no && c.mobile_no.length > 5) {
                <small>{{ c.mobile_no }}</small>
              }
            </span>
          </button>
        }
      </div>
      <ion-infinite-scroll [disabled]="done() || loading()" (ionInfinite)="more($event)">
        <ion-infinite-scroll-content></ion-infinite-scroll-content>
      </ion-infinite-scroll>
    </ion-content>
  `,
  styles: [
    `
      .search {
        margin: 12px 16px;
      }
      .list {
        margin: 0 16px;
        border-top: 2px solid var(--rule-ink);
      }
      .pick {
        display: flex;
        align-items: center;
        gap: 14px;
        width: 100%;
        min-height: 60px;
        padding: 8px 0;
        border: 0;
        border-bottom: 1px solid var(--rule);
        background: none;
        color: var(--ink);
        font: inherit;
        text-align: left;
        cursor: pointer;
      }
      .pick:active {
        background: var(--well);
      }
      .mono {
        flex: none;
        width: 40px;
        height: 40px;
        display: flex;
        align-items: center;
        justify-content: center;
        border-radius: 3px;
        background: var(--band-magenta);
        color: var(--on-band);
        font-size: 0.875rem;
        font-weight: 900;
      }
      .who {
        display: flex;
        flex-direction: column;
        min-width: 0;
      }
      .who strong {
        font-weight: 700;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .who small {
        color: var(--ink-3);
      }
      .ghost {
        margin: 0 16px;
        width: auto;
        pointer-events: none;
      }
      .ghost b {
        width: 40px;
        height: 40px;
        border-radius: 3px;
        background: var(--well);
      }
      .ghost i {
        width: 55%;
        height: 14px;
        border-radius: 2px;
        background: var(--well);
      }
    `,
  ],
})
export class CustomerPickerComponent implements OnInit {
  private readonly erp = inject(ErpnextService);
  private readonly modalCtrl = inject(ModalController);

  readonly customers = signal<Customer[]>([]);
  readonly loading = signal(false);
  readonly done = signal(false);
  readonly error = signal<string | null>(null);
  readonly initials = initials;
  search = '';
  private req = 0;

  ngOnInit(): void {
    void this.reload();
  }

  onSearch(ev: SearchbarCustomEvent): void {
    this.search = ev.detail.value ?? '';
    void this.reload();
  }

  async reload(): Promise<void> {
    const id = ++this.req;
    this.loading.set(true);
    this.error.set(null);
    try {
      const page = await this.erp.getCustomers(this.search, 0, PAGE);
      if (id !== this.req) return;
      this.customers.set(page);
      this.done.set(page.length < PAGE);
    } catch (e) {
      if (id === this.req) this.error.set(errorMessage(e, 'customers'));
    } finally {
      if (id === this.req) this.loading.set(false);
    }
  }

  async more(ev: InfiniteScrollCustomEvent): Promise<void> {
    const id = this.req;
    try {
      const page = await this.erp.getCustomers(this.search, this.customers().length, PAGE);
      if (id !== this.req) return;
      this.customers.update((l) => [...l, ...page]);
      if (page.length < PAGE) this.done.set(true);
    } catch {
      this.done.set(true);
    } finally {
      await ev.target.complete();
    }
  }

  pick(c: Customer): void {
    void this.modalCtrl.dismiss(c, 'select');
  }

  close(): void {
    void this.modalCtrl.dismiss(null, 'cancel');
  }
}
