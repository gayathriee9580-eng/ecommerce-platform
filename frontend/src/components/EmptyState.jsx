import { PackageSearch, RotateCcw } from 'lucide-react';

/**
 * Empty state displayed when no products match the current query or catalog is empty.
 */
export default function EmptyState({
  title = 'No products found',
  message = 'Try adjusting your search keyword, category, or price range.',
  hasActiveFilters = false,
  onClearFilters,
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500">
        <PackageSearch className="h-6 w-6" aria-hidden="true" />
      </div>
      <h2 className="mt-4 text-lg font-semibold text-slate-900">{title}</h2>
      <p className="mt-1 max-w-md text-sm text-slate-600">{message}</p>
      {hasActiveFilters && typeof onClearFilters === 'function' && (
        <button
          type="button"
          onClick={onClearFilters}
          className="mt-5 inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          Clear all filters
        </button>
      )}
    </div>
  );
}
