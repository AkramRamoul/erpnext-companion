import type { SalesOrderStatus } from './erpnext.service';

/** Ionic color for a Sales Order status badge. Always shown with the status text. */
export function statusColor(status: SalesOrderStatus): string {
  switch (status) {
    case 'Completed':
      return 'success';
    case 'To Deliver and Bill':
    case 'To Deliver':
    case 'To Bill':
      return 'warning';
    case 'Cancelled':
    case 'Closed':
      return 'medium';
    case 'On Hold':
      return 'danger';
    default:
      return 'light';
  }
}

export function isOpen(status: SalesOrderStatus): boolean {
  return status === 'To Deliver and Bill' || status === 'To Deliver';
}

export function stockColor(qty = 0): string {
  if (qty <= 0) return 'danger';
  if (qty < 10) return 'warning';
  return 'success';
}
