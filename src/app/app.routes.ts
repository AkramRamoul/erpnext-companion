import type { Routes } from '@angular/router';

import { authGuard, guestGuard } from './core/auth.guard';

export const routes: Routes = [
  { path: '', redirectTo: 'tabs/items', pathMatch: 'full' },
  {
    path: 'login',
    canActivate: [guestGuard],
    loadComponent: () => import('./pages/login/login.page').then((m) => m.LoginPage),
  },
  {
    path: 'tabs',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/tabs/tabs.page').then((m) => m.TabsPage),
    children: [
      {
        path: 'home',
        loadComponent: () => import('./pages/home/home.page').then((m) => m.HomePage),
      },
      {
        path: 'home/settings',
        loadComponent: () => import('./pages/settings/settings.page').then((m) => m.SettingsPage),
      },
      {
        path: 'items',
        loadComponent: () => import('./pages/items/items.page').then((m) => m.ItemsPage),
      },
      {
        path: 'items/:code',
        loadComponent: () => import('./pages/item-detail/item-detail.page').then((m) => m.ItemDetailPage),
      },
      {
        path: 'sales-orders',
        loadComponent: () => import('./pages/sales-orders/sales-orders.page').then((m) => m.SalesOrdersPage),
      },
      {
        // Must come before ":name" so "new" isn't read as an order number.
        path: 'sales-orders/new',
        loadComponent: () => import('./pages/new-order/new-order.page').then((m) => m.NewOrderPage),
      },
      {
        path: 'sales-orders/:name',
        loadComponent: () =>
          import('./pages/sales-order-detail/sales-order-detail.page').then((m) => m.SalesOrderDetailPage),
      },
      {
        path: 'customers',
        loadComponent: () => import('./pages/customers/customers.page').then((m) => m.CustomersPage),
      },
      {
        path: 'customers/:name',
        loadComponent: () => import('./pages/customer-detail/customer-detail.page').then((m) => m.CustomerDetailPage),
      },
      {
        path: 'appointments',
        loadComponent: () => import('./pages/appointments/appointments.page').then((m) => m.AppointmentsPage),
      },
      { path: '', redirectTo: 'items', pathMatch: 'full' },
    ],
  },
  { path: '**', redirectTo: 'tabs/items' },
];
