import { useState } from 'react';
import { ImageOff, Store, Tag } from 'lucide-react';
import { formatCurrency, getStockStatus } from '../utils/formatters.js';

const STOCK_BADGE_CLASSES = {
  in_stock: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  low_stock: 'bg-amber-50 text-amber-700 ring-amber-200',
  out_of_stock: 'bg-rose-50 text-rose-700 ring-rose-200',
};

/**
 * Displays a single product card with responsive image fallback, price,
 * category, stock badge, and seller attribution.
 */
export default function ProductCard({ product }) {
  const [imageError, setImageError] = useState(false);

  const stockInfo = getStockStatus(product.stock);
  const badgeStyle = STOCK_BADGE_CLASSES[stockInfo.tone];
  const sellerName =
    typeof product.seller === 'object' && product.seller?.name
      ? product.seller.name
      : 'Verified Seller';
  const showImage = Boolean(product.imageUrl) && !imageError;

  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs transition duration-200 hover:-translate-y-0.5 hover:shadow-md">
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100">
        {showImage ? (
          <img
            src={product.imageUrl}
            alt={product.name}
            loading="lazy"
            onError={() => setImageError(true)}
            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
          />
        ) : (
          <div
            aria-label={`${product.name} image unavailable`}
            className="flex h-full w-full flex-col items-center justify-center gap-2 bg-slate-100 text-slate-400"
          >
            <ImageOff className="h-8 w-8" aria-hidden="true" />
            <span className="text-xs font-medium">Image unavailable</span>
          </div>
        )}

        <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-white/90 px-2.5 py-1 text-xs font-medium text-slate-700 shadow-xs backdrop-blur-xs">
          <Tag className="h-3 w-3 text-indigo-600" aria-hidden="true" />
          {product.category}
        </span>
      </div>

      <div className="flex flex-1 flex-col justify-between p-4">
        <div>
          <h3 className="line-clamp-1 text-base font-semibold text-slate-900">
            {product.name}
          </h3>
          <p className="mt-1.5 line-clamp-2 text-sm text-slate-600">
            {product.description}
          </p>
        </div>

        <div className="mt-4 space-y-3 border-t border-slate-100 pt-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-lg font-bold tracking-tight text-slate-900">
              {formatCurrency(product.price)}
            </span>
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${badgeStyle}`}
            >
              {stockInfo.label}
            </span>
          </div>

          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <Store className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
            <span className="truncate">Sold by {sellerName}</span>
          </div>
        </div>
      </div>
    </article>
  );
}
