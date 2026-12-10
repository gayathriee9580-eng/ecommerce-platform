import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, ImageOff, ShoppingCart, Trash2 } from 'lucide-react';
import AuthPromptCard from '../components/AuthPromptCard.jsx';
import EmptyState from '../components/EmptyState.jsx';
import ErrorState from '../components/ErrorState.jsx';
import LoadingState from '../components/LoadingState.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { useWishlist } from '../context/WishlistContext.jsx';
import { formatCurrency, getStockStatus } from '../utils/formatters.js';

/**
 * Displays the authenticated user's persisted wishlist with cart transfer and removal controls.
 */
export default function WishlistPage() {
  const { isAuthenticated, loading: authLoading } = useAuth();
  const {
    items,
    loading,
    error,
    pendingIds: wishlistPendingIds,
    removeItem,
    refreshWishlist,
  } = useWishlist();
  const { addItem: addToCart, pendingIds: cartPendingIds } = useCart();

  const [feedback, setFeedback] = useState(null);
  const [failedImages, setFailedImages] = useState({});

  if (authLoading) {
    return <LoadingState count={4} message="Checking session..." />;
  }

  if (!isAuthenticated) {
    return (
      <AuthPromptCard
        title="Login to view your wishlist"
        message="Sign in to save your favorite products and access them across devices."
      />
    );
  }

  async function handleRemove(productId) {
    const result = await removeItem(productId);
    if (!result.pending) {
      setFeedback(result);
    }
  }

  async function handleAddToCart(productId) {
    const result = await addToCart(productId, 1);
    if (!result.pending) {
      setFeedback(result);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            <Heart className="h-6 w-6 text-rose-500" aria-hidden="true" />
            My Wishlist
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Saved items synced with your account ({items.length} items).
          </p>
        </div>

        <Link
          to="/products"
          className="inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
        >
          Browse Catalog
        </Link>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            feedback.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {feedback.message}
        </div>
      )}

      {loading && <LoadingState count={4} message="Loading wishlist..." />}

      {!loading && error && (
        <ErrorState
          title="Unable to load wishlist"
          message={error}
          onRetry={refreshWishlist}
        />
      )}

      {!loading && !error && items.length === 0 && (
        <EmptyState
          title="Your wishlist is empty"
          message="Tap the heart icon on any product in the catalog to save it here."
        />
      )}

      {!loading && !error && items.length > 0 && (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {items.map((product) => {
            const stockInfo = getStockStatus(product.stock);
            const isOutOfStock = Number(product.stock) <= 0;
            const isRemoving = Boolean(wishlistPendingIds[product._id]);
            const isAdding = Boolean(cartPendingIds[product._id]);
            const showImg = Boolean(product.imageUrl) && !failedImages[product._id];

            return (
              <article
                key={product._id}
                className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs"
              >
                <div className="aspect-[4/3] w-full overflow-hidden bg-slate-100">
                  {showImg ? (
                    <img
                      src={product.imageUrl}
                      alt={product.name}
                      onError={() =>
                        setFailedImages((prev) => ({ ...prev, [product._id]: true }))
                      }
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-slate-400">
                      <ImageOff className="h-7 w-7" aria-hidden="true" />
                      <span className="text-xs">Image unavailable</span>
                    </div>
                  )}
                </div>

                <div className="flex flex-1 flex-col justify-between p-4">
                  <div>
                    <span className="text-xs font-medium uppercase tracking-wide text-indigo-600">
                      {product.category}
                    </span>
                    <h2 className="mt-1 line-clamp-1 text-base font-semibold text-slate-900">
                      {product.name}
                    </h2>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="text-lg font-bold text-slate-900">
                        {formatCurrency(product.price)}
                      </span>
                      <span className="text-xs font-medium text-slate-600">
                        {stockInfo.label}
                      </span>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-col gap-2 border-t border-slate-100 pt-3">
                    <button
                      type="button"
                      onClick={() => handleAddToCart(product._id)}
                      disabled={isOutOfStock || isAdding || isRemoving}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
                    >
                      <ShoppingCart className="h-4 w-4" aria-hidden="true" />
                      {isOutOfStock ? 'Out of Stock' : isAdding ? 'Adding...' : 'Add to Cart'}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleRemove(product._id)}
                      disabled={isRemoving}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                      {isRemoving ? 'Removing...' : 'Remove'}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
