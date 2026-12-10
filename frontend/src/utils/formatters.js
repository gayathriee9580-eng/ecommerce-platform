const CURRENCY_FORMATTER = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
});

const DATE_FORMATTER = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

/**
 * Formats numeric product price values consistently.
 * @param {number} amount
 * @returns {string}
 */
export function formatCurrency(amount) {
  const numeric = Number(amount);
  if (!Number.isFinite(numeric)) {
    return CURRENCY_FORMATTER.format(0);
  }
  return CURRENCY_FORMATTER.format(numeric);
}

/**
 * Formats ISO date strings consistently.
 * @param {string | Date} value
 * @returns {string}
 */
export function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return DATE_FORMATTER.format(date);
}

/**
 * Returns a display label and visual badge tone for product stock level.
 * @param {number} stock
 * @returns {{ label: string, tone: 'in_stock' | 'low_stock' | 'out_of_stock' }}
 */
export function getStockStatus(stock) {
  const count = Number(stock);
  if (!Number.isFinite(count) || count <= 0) {
    return { label: 'Out of stock', tone: 'out_of_stock' };
  }
  if (count <= 5) {
    return { label: `Only ${count} left`, tone: 'low_stock' };
  }
  return { label: `In stock (${count})`, tone: 'in_stock' };
}

export const ORDER_STATUS_STYLES = {
  placed: 'bg-sky-50 text-sky-700 ring-sky-200',
  processing: 'bg-amber-50 text-amber-700 ring-amber-200',
  shipped: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
  delivered: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  cancelled: 'bg-rose-50 text-rose-700 ring-rose-200',
};

export const PAYMENT_STATUS_STYLES = {
  paid: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  pending: 'bg-amber-50 text-amber-700 ring-amber-200',
  failed: 'bg-rose-50 text-rose-700 ring-rose-200',
  refunded: 'bg-slate-100 text-slate-700 ring-slate-200',
};
