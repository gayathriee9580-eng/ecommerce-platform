/**
 * Accessible skeleton loading grid shown while products are fetched.
 */
export default function LoadingState({ count = 8, message = 'Loading products...' }) {
  return (
    <div role="status" aria-live="polite" className="space-y-4">
      <p className="sr-only">{message}</p>
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {Array.from({ length: count }).map((_, index) => (
          <div
            key={index}
            className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
          >
            <div className="aspect-[4/3] w-full animate-pulse bg-slate-200" />
            <div className="space-y-3 p-4">
              <div className="h-4 w-20 animate-pulse rounded-full bg-slate-200" />
              <div className="h-5 w-3/4 animate-pulse rounded bg-slate-200" />
              <div className="h-4 w-full animate-pulse rounded bg-slate-100" />
              <div className="flex items-center justify-between pt-2">
                <div className="h-6 w-24 animate-pulse rounded bg-slate-200" />
                <div className="h-5 w-20 animate-pulse rounded-full bg-slate-100" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
