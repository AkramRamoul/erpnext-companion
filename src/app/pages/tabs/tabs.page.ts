import { Component, inject } from '@angular/core';
import { IonBadge, IonIcon, IonLabel, IonTabBar, IonTabButton, IonTabs } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { cubeOutline, homeOutline, peopleOutline, receiptOutline } from 'ionicons/icons';

import { OrderDraftService } from '../../core/order-draft.service';

@Component({
  selector: 'app-tabs',
  standalone: true,
  imports: [IonTabs, IonTabBar, IonTabButton, IonIcon, IonLabel, IonBadge],
  template: `
    <ion-tabs>
      <ion-tab-bar slot="bottom">
        <ion-tab-button tab="home">
          <ion-icon name="home-outline"></ion-icon>
          <ion-label>Home</ion-label>
        </ion-tab-button>
        <ion-tab-button tab="items">
          <ion-icon name="cube-outline"></ion-icon>
          <ion-label>Items</ion-label>
        </ion-tab-button>
        <ion-tab-button tab="sales-orders">
          <ion-icon name="receipt-outline"></ion-icon>
          <ion-label>Orders</ion-label>
          @if (draft.lineCount()) {
            <!-- An order is in progress on this device. -->
            <ion-badge color="danger" aria-label="Order in progress">{{ draft.lineCount() }}</ion-badge>
          }
        </ion-tab-button>
        <ion-tab-button tab="customers">
          <ion-icon name="people-outline"></ion-icon>
          <ion-label>Customers</ion-label>
        </ion-tab-button>
      </ion-tab-bar>
    </ion-tabs>
  `,
})
export class TabsPage {
  readonly draft = inject(OrderDraftService);

  constructor() {
    addIcons({ homeOutline, cubeOutline, receiptOutline, peopleOutline });
  }
}
