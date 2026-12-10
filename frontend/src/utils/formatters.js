const CURRENCY_FORMATTER = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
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
