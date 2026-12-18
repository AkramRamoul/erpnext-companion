import { Component, inject } from '@angular/core';
import { IonBadge, IonIcon, IonLabel, IonTabBar, IonTabButton, IonTabs } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  calendar,
  calendarOutline,
  cube,
  cubeOutline,
  people,
  peopleOutline,
  pulse,
  pulseOutline,
  receipt,
  receiptOutline,
} from 'ionicons/icons';

import { OrderDraftService } from '../../core/order-draft.service';

/** Each destination has its band; it fills the active indicator and the screen's top band. */
export const TAB_BANDS = {
  items: 'var(--band-green)',
  'sales-orders': 'var(--band-orange)',
  customers: 'var(--band-magenta)',
  appointments: 'var(--band-violet)',
  home: 'var(--band-blue)',
} as const;

@Component({
  selector: 'app-tabs',
  standalone: true,
  imports: [IonTabs, IonTabBar, IonTabButton, IonIcon, IonLabel, IonBadge],
  template: `
    <ion-tabs (ionTabsDidChange)="current = $event.tab">
      <ion-tab-bar slot="bottom">
        <ion-tab-button tab="items" [style.--tab-band]="bands.items">
          <ion-icon [name]="current === 'items' ? 'cube' : 'cube-outline'"></ion-icon>
          <ion-label>Stock</ion-label>
        </ion-tab-button>
        <ion-tab-button tab="sales-orders" [style.--tab-band]="bands['sales-orders']">
          <ion-icon [name]="current === 'sales-orders' ? 'receipt' : 'receipt-outline'"></ion-icon>
          <ion-label>Orders</ion-label>
          @if (draft.lineCount()) {
            <ion-badge color="danger" [attr.aria-label]="draft.lineCount() + ' lines on the order in progress'">
              {{ draft.lineCount() }}
            </ion-badge>
          }
        </ion-tab-button>
        <ion-tab-button tab="customers" [style.--tab-band]="bands.customers">
          <ion-icon [name]="current === 'customers' ? 'people' : 'people-outline'"></ion-icon>
          <ion-label>Patients</ion-label>
        </ion-tab-button>
        <ion-tab-button tab="appointments" [style.--tab-band]="bands.appointments">
          <ion-icon [name]="current === 'appointments' ? 'calendar' : 'calendar-outline'"></ion-icon>
          <ion-label>RDV</ion-label>
        </ion-tab-button>
        <ion-tab-button tab="home" [style.--tab-band]="bands.home">
          <ion-icon [name]="current === 'home' ? 'pulse' : 'pulse-outline'"></ion-icon>
          <ion-label>Today</ion-label>
        </ion-tab-button>
      </ion-tab-bar>
    </ion-tabs>
  `,
})
export class TabsPage {
  readonly draft = inject(OrderDraftService);
  readonly bands = TAB_BANDS;
  current = 'items';

  constructor() {
    addIcons({
      calendar,
      calendarOutline,
      cube,
      cubeOutline,
      receipt,
      receiptOutline,
      people,
      peopleOutline,
      pulse,
      pulseOutline,
    });
  }
}
