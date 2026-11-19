import type { OnInit } from '@angular/core';
import { Component, inject, signal } from '@angular/core';
import type { InfiniteScrollCustomEvent, RefresherCustomEvent, SearchbarCustomEvent } from '@ionic/angular';
import {
  IonAvatar,
  IonButton,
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
  IonSpinner,
  IonTitle,
  IonToolbar,
  NavController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { alertCircleOutline, peopleOutline } from 'ionicons/icons';

import { initials } from '../../components/initials';
import type { Customer } from '../../core/erpnext.service';
import { ErpnextService } from '../../core/erpnext.service';
import { errorMessage } from '../../core/errors';
import { SessionService } from '../../core/session.service';

const PAGE = 30;

@Component({
  selector: 'app-customers',
  standalone: true,
  imports: [
    IonHeader,
    IonToolbar,
    IonTitle,
    IonContent,
    IonSearchbar,
    IonRefresher,
    IonRefresherContent,
    IonList,
    IonItem,
    IonLabel,
    IonAvatar,
    IonIcon,
    IonButton,
    IonSpinner,
    IonInfiniteScroll,
    IonInfiniteScrollContent,
  ],
  template: `
    <ion-header>
      <ion-toolbar color="primary">
        <ion-title>Customers</ion-title>
      </ion-toolbar>
      <ion-toolbar>
        <ion-searchbar placeholder="Name or phone" [debounce]="400" (ionInput)="onSearch($event)"></ion-searchbar>
      </ion-toolbar>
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
      } @else if (loading() && customers().length === 0) {
        <div class="state"><ion-spinner name="crescent"></ion-spinner></div>
      } @else if (customers().length === 0) {
        <div class="state">
          <ion-icon class="state-icon" name="people-outline"></ion-icon>
          <p>{{ search ? 'No customers match “' + search + '”.' : 'No customers yet.' }}</p>
        </div>
      }

      <ion-list>
        @for (c of customers(); track c.name) {
          <ion-item button (click)="open(c)">
            <ion-avatar slot="start" class="initials" [style.background]="hue(c.customer_name)">
              {{ initials(c.customer_name) }}
            </ion-avatar>
            <ion-label>
              <h2>{{ c.customer_name }}</h2>
              <p>{{ c.mobile_no || c.email_id || c.customer_group }}</p>
            </ion-label>
          </ion-item>
        }
      </ion-list>

      <ion-infinite-scroll [disabled]="done() || loading()" (ionInfinite)="more($event)">
        <ion-infinite-scroll-content></ion-infinite-scroll-content>
      </ion-infinite-scroll>
    </ion-content>
  `,
  styles: [
    `
      .initials {
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 14px;
        font-weight: 700;
        color: #fff;
      }
      ion-label h2 {
        font-weight: 500;
      }
    `,
  ],
})
export class CustomersPage implements OnInit {
  private readonly erp = inject(ErpnextService);
  private readonly session = inject(SessionService);
  private readonly nav = inject(NavController);

  readonly customers = signal<Customer[]>([]);
  readonly loading = signal(false);
  readonly done = signal(false);
  readonly error = signal<string | null>(null);
  readonly initials = initials;
  search = '';
  private req = 0;

  constructor() {
    addIcons({ alertCircleOutline, peopleOutline });
  }

  ngOnInit(): void {
    void this.reload();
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
      this.error.set(errorMessage(e, 'customers'));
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
      if (id === this.req && !(await this.session.handleAuthError(e))) this.error.set(errorMessage(e, 'customers'));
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

  /** Stable muted color per name, so avatars are distinguishable at a glance. */
  hue(name: string): string {
    let h = 0;
    for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360;
    return `hsl(${h} 45% 48%)`;
  }
}
