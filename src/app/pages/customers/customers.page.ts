import type { OnInit } from '@angular/core';
import { Component, inject, signal } from '@angular/core';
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
  NavController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { alertCircleOutline, chevronForward, peopleOutline, searchOutline } from 'ionicons/icons';

import { initials } from '../../components/initials';
import type { Customer } from '../../core/erpnext.service';
import { ErpnextService } from '../../core/erpnext.service';
import { errorMessage } from '../../core/errors';
import { SessionService } from '../../core/session.service';
import { TAB_BANDS } from '../tabs/tabs.page';

const PAGE = 30;

@Component({
  selector: 'app-customers',
  standalone: true,
  imports: [
    IonHeader,
    IonToolbar,
    IonContent,
    IonSearchbar,
    IonRefresher,
    IonRefresherContent,
    IonIcon,
    IonButton,
    IonInfiniteScroll,
    IonInfiniteScrollContent,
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
        <h1>Patients</h1>
        <p>Customers in ERPNext · A to Z</p>
      </header>

      <div class="ruled-field" role="search">
        <ion-searchbar
          placeholder="Name or phone"
          [debounce]="400"
          [searchIcon]="'search-outline'"
          (ionInput)="onSearch($event)"
          aria-label="Search patients by name or phone"
        ></ion-searchbar>
      </div>
      <div class="gap"></div>

      @if (error()) {
        <div class="state">
          <ion-icon class="state-icon" name="alert-circle-outline"></ion-icon>
          <p>{{ error() }}</p>
          <ion-button fill="outline" (click)="reload()">Try again</ion-button>
        </div>
      } @else if (loading() && customers().length === 0) {
        @for (g of ghosts; track g) {
          <div class="row ghost" aria-hidden="true"><b></b><i></i></div>
        }
      } @else if (customers().length === 0) {
        <div class="state">
          <ion-icon class="state-icon" name="people-outline"></ion-icon>
          <strong>No patients found</strong>
          <p>{{ search ? 'Nothing matches “' + search + '”.' : 'No active customers yet.' }}</p>
        </div>
      }

      <div role="list" class="list">
        @for (c of customers(); track c.name) {
          <button class="row" role="listitem" type="button" (click)="open(c)">
            <span class="mono" aria-hidden="true">{{ initials(c.customer_name) }}</span>
            <span class="who">
              <strong>{{ c.customer_name }}</strong>
              @if (facts(c); as f) {
                <small>{{ f }}</small>
              }
            </span>
            <ion-icon name="chevron-forward" aria-hidden="true"></ion-icon>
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
      .gap {
        height: 12px;
      }
      .list {
        margin: 0 16px;
        border-top: 2px solid var(--rule-ink);
      }
      .row {
        display: flex;
        align-items: center;
        gap: 14px;
        width: 100%;
        min-height: 64px;
        padding: 10px 0;
        border: 0;
        border-bottom: 1px solid var(--rule);
        background: none;
        color: var(--ink);
        font: inherit;
        text-align: left;
        cursor: pointer;
      }
      .row:active {
        background: var(--well);
      }
      .mono {
        flex: none;
        width: 44px;
        height: 44px;
        display: flex;
        align-items: center;
        justify-content: center;
        border-radius: 3px;
        background: var(--band-magenta);
        color: var(--on-band);
        font-size: 0.9375rem;
        font-weight: 900;
        letter-spacing: 0.02em;
      }
      .who {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }
      .who strong {
        font-size: 0.9375rem;
        font-weight: 700;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .who small {
        font-size: 0.8125rem;
        color: var(--ink-3);
      }
      .row ion-icon {
        flex: none;
        color: var(--ink-3);
      }
      .row.ghost {
        margin: 0 16px;
        width: auto;
        pointer-events: none;
      }
      .row.ghost b {
        width: 44px;
        height: 44px;
        border-radius: 3px;
        background: var(--well);
      }
      .row.ghost i {
        flex: 1;
        max-width: 60%;
        height: 14px;
        border-radius: 2px;
        background: var(--well);
      }
    `,
  ],
})
export class CustomersPage implements OnInit {
  private readonly erp = inject(ErpnextService);
  private readonly session = inject(SessionService);
  private readonly nav = inject(NavController);

  readonly tabBand = TAB_BANDS.customers;
  readonly ghosts = [1, 2, 3, 4, 5, 6, 7];
  readonly customers = signal<Customer[]>([]);
  readonly loading = signal(false);
  readonly done = signal(false);
  readonly error = signal<string | null>(null);
  readonly initials = initials;
  search = '';
  private req = 0;

  constructor() {
    addIcons({ alertCircleOutline, chevronForward, peopleOutline, searchOutline });
  }

  ngOnInit(): void {
    void this.reload();
  }

  /** What's actually known about them; most patients have no phone recorded. */
  facts(c: Customer): string {
    const phone = (c.mobile_no ?? '').replace(/\D/g, '').length >= 6 ? c.mobile_no : '';
    return phone || c.email_id || (c.customer_group !== 'All Customer Groups' ? c.customer_group : '');
  }

  onSearch(ev: SearchbarCustomEvent): void {
    this.search = (ev.detail.value ?? '').trim();
    void this.reload();
  }

  async reload(): Promise<void> {
    const id = ++this.req;
    this.loading.set(true);
    this.error.set(null);
    this.done.set(false);
    try {
      const page = await this.erp.getCustomers(this.search, 0, PAGE);
      if (id !== this.req) return;
      this.customers.set(page);
      this.done.set(page.length < PAGE);
    } catch (e) {
      if (id !== this.req || (await this.session.handleAuthError(e))) return;
      this.error.set(errorMessage(e, 'patients'));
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
    } catch (e) {
      if (id === this.req && !(await this.session.handleAuthError(e))) this.error.set(errorMessage(e, 'patients'));
    } finally {
      await ev.target.complete();
    }
  }

  async onRefresh(ev: RefresherCustomEvent): Promise<void> {
    await this.reload();
    await ev.target.complete();
  }

  open(c: Customer): void {
    void this.nav.navigateForward(['/tabs/customers', c.name]);
  }
}
