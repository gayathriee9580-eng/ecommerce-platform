import { RotateCcw, SlidersHorizontal } from 'lucide-react';

export const DEFAULT_CATEGORIES = [
  'Electronics',
  'Audio',
  'Footwear',
  'Apparel',
  'Accessories',
  'Home & Kitchen',
  'Books',
  'Sports',
];

/**
 * Category and price-range filter bar with clear-filters action.
 */
export default function ProductFilters({
  category,
  minPrice,
  maxPrice,
  categories = DEFAULT_CATEGORIES,
  hasActiveFilters = false,
  priceError = '',
  onCategoryChange,
  onMinPriceChange,
  onMaxPriceChange,
  onClearFilters,
}) {
  return (
    <section
      aria-label="Product filters"
      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5"
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="grid flex-1 grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label
              htmlFor="filter-category"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-indigo-600" aria-hidden="true" />
              Category
            </label>
            <select
              id="filter-category"
              value={category}
              onChange={(e) => onCategoryChange(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            >
              <option value="">All Categories</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="filter-min-price"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600"
            >
              Min Price (INR)
            </label>
            <input
              id="filter-min-price"
              type="number"
              min="0"
              step="1"
              inputMode="decimal"
              placeholder="0"
              value={minPrice}
              onChange={(e) => onMinPriceChange(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <div>
            <label
              htmlFor="filter-max-price"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600"
            >
              Max Price (INR)
            </label>
            <input
              id="filter-max-price"
              type="number"
              min="0"
              step="1"
              inputMode="decimal"
              placeholder="Any"
              value={maxPrice}
              onChange={(e) => onMaxPriceChange(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>
        </div>

        <div className="flex items-center justify-end">
          <button
            type="button"
            onClick={onClearFilters}
            disabled={!hasActiveFilters}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-1"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Clear Filters
          </button>
        </div>
      </div>

      {priceError && (
        <p role="alert" className="mt-3 text-xs font-medium text-rose-600">
          {priceError}
        </p>
      )}
    </section>
  );
}
