import type { OnInit } from '@angular/core';
import { Component, inject, signal } from '@angular/core';
import type { InfiniteScrollCustomEvent, SearchbarCustomEvent } from '@ionic/angular';
import {
  IonAvatar,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonInfiniteScroll,
  IonInfiniteScrollContent,
  IonItem,
  IonLabel,
  IonList,
  IonSearchbar,
  IonSpinner,
  IonTitle,
  IonToolbar,
  ModalController,
} from '@ionic/angular';

import type { Customer } from '../core/erpnext.service';
import { ErpnextService } from '../core/erpnext.service';
import { errorMessage } from '../core/errors';

import { initials } from './initials';

const PAGE = 30;

/** Searchable customer list; dismisses with the chosen Customer, role "select". */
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
    IonList,
    IonItem,
    IonLabel,
    IonAvatar,
    IonSpinner,
    IonInfiniteScroll,
    IonInfiniteScrollContent,
  ],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-title>Choose customer</ion-title>
        <ion-buttons slot="end"><ion-button (click)="close()">Cancel</ion-button></ion-buttons>
      </ion-toolbar>
      <ion-toolbar>
        <ion-searchbar placeholder="Name or phone" [debounce]="350" (ionInput)="onSearch($event)"></ion-searchbar>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      @if (error()) {
        <div class="state">
          <p>{{ error() }}</p>
        </div>
      } @else if (loading() && customers().length === 0) {
        <div class="state"><ion-spinner name="crescent"></ion-spinner></div>
      } @else if (customers().length === 0) {
        <div class="state">
          <p>No customers match “{{ search }}”.</p>
        </div>
      }
      <ion-list>
        @for (c of customers(); track c.name) {
          <ion-item button [detail]="false" (click)="pick(c)">
            <ion-avatar slot="start" class="initials">{{ initials(c.customer_name) }}</ion-avatar>
            <ion-label>
              <h2>{{ c.customer_name }}</h2>
              <p>{{ c.mobile_no || c.customer_group }}</p>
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
        font-weight: 600;
        background: var(--ion-color-primary-tint);
        color: var(--ion-color-primary-contrast);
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
