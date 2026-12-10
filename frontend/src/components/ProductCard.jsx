import { useContext, useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, ImageOff, ShoppingCart, Store, Tag } from 'lucide-react';
import CartContext from '../context/CartContext.jsx';
import WishlistContext from '../context/WishlistContext.jsx';
import { formatCurrency, getStockStatus } from '../utils/formatters.js';

const STOCK_BADGE_CLASSES = {
  in_stock: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  low_stock: 'bg-amber-50 text-amber-700 ring-amber-200',
  out_of_stock: 'bg-rose-50 text-rose-700 ring-rose-200',
};

/**
 * Displays a single product card with responsive image fallback, price,
 * category, stock badge, seller attribution, and wishlist/cart actions.
 */
export default function ProductCard({ product }) {
  const [imageError, setImageError] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const wishlistCtx = useContext(WishlistContext);
  const cartCtx = useContext(CartContext);

  const stockInfo = getStockStatus(product.stock);
  const badgeStyle = STOCK_BADGE_CLASSES[stockInfo.tone];
  const sellerName =
    typeof product.seller === 'object' && product.seller?.name
      ? product.seller.name
      : 'Verified Seller';
  const showImage = Boolean(product.imageUrl) && !imageError;

  const wishlisted = wishlistCtx?.isWishlisted ? wishlistCtx.isWishlisted(product._id) : false;
  const wishlistPending = Boolean(wishlistCtx?.pendingIds?.[product._id]);
  const cartPending = Boolean(cartCtx?.pendingIds?.[product._id] || cartCtx?.clearing);
  const isOutOfStock = Number(product.stock) <= 0;

  async function handleWishlistClick() {
    if (!wishlistCtx?.toggleWishlist) return;
    const result = await wishlistCtx.toggleWishlist(product._id);
    if (!result.pending) {
      setFeedback(result);
    }
  }

  async function handleAddToCart() {
    if (!cartCtx?.addItem) return;
    const result = await cartCtx.addItem(product._id, 1);
    if (!result.pending) {
      setFeedback(result);
    }
  }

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

        <button
          type="button"
          onClick={handleWishlistClick}
          disabled={wishlistPending}
          aria-pressed={wishlisted}
          aria-label={wishlisted ? `Remove ${product.name} from wishlist` : `Add ${product.name} to wishlist`}
          className={`absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full shadow-xs transition focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-60 ${
            wishlisted
              ? 'bg-rose-500 text-white hover:bg-rose-600'
              : 'bg-white/90 text-slate-600 hover:bg-white hover:text-rose-500'
          }`}
        >
          <Heart className={`h-4 w-4 ${wishlisted ? 'fill-current' : ''}`} aria-hidden="true" />
        </button>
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

          <button
            type="button"
            onClick={handleAddToCart}
            disabled={isOutOfStock || cartPending}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-1"
          >
            <ShoppingCart className="h-4 w-4" aria-hidden="true" />
            {isOutOfStock ? 'Out of Stock' : cartPending ? 'Adding...' : 'Add to Cart'}
          </button>

          {feedback && (
            <div
              role="status"
              className={`rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                feedback.ok
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'bg-amber-50 text-amber-800'
              }`}
            >
              <span>{feedback.message}</span>
              {feedback.requiresAuth && (
                <>
                  {' '}
                  <Link to="/login" className="underline font-semibold hover:text-amber-950">
                    Login
                  </Link>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
