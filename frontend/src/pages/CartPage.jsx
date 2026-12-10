import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, CreditCard, ImageOff, Minus, Plus, ShieldCheck, ShoppingCart, Trash2 } from 'lucide-react';
import AuthPromptCard from '../components/AuthPromptCard.jsx';
import EmptyState from '../components/EmptyState.jsx';
import ErrorState from '../components/ErrorState.jsx';
import LoadingState from '../components/LoadingState.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { runRazorpayCheckout } from '../services/paymentService.js';
import { formatCurrency } from '../utils/formatters.js';

/**
 * Displays the authenticated user's persisted shopping cart with quantity
 * controls, stock limit enforcement, server-calculated totals, and Razorpay Test Mode checkout.
 */
export default function CartPage() {
  const { user, isAuthenticated, loading: authLoading } = useAuth();
  const {
    items,
    totalItems,
    totalAmount,
    loading,
    error,
    pendingIds,
    clearing,
    updateQuantity,
    removeItem,
    clearAll,
    refreshCart,
  } = useCart();

  const [feedback, setFeedback] = useState(null);
  const [failedImages, setFailedImages] = useState({});
  const [checkoutPhase, setCheckoutPhase] = useState('idle');
  const [confirmedOrder, setConfirmedOrder] = useState(null);

  if (authLoading) {
    return <LoadingState count={3} message="Checking session..." />;
  }

  if (!isAuthenticated) {
    return (
      <AuthPromptCard
        title="Login to view your shopping cart"
        message="Sign in to add products, adjust quantities, and proceed toward checkout."
      />
    );
  }

  const isCheckoutBusy =
    checkoutPhase === 'preparing' ||
    checkoutPhase === 'checkout_open' ||
    checkoutPhase === 'verifying';

  async function handleQuantityChange(productId, nextQty) {
    const result = await updateQuantity(productId, nextQty);
    if (!result.pending) {
      setFeedback(result);
    }
  }

  async function handleRemove(productId) {
    const result = await removeItem(productId);
    if (!result.pending) {
      setFeedback(result);
    }
  }

  async function handleClearCart() {
    const result = await clearAll();
    if (!result.pending) {
      setFeedback(result);
    }
  }

  async function handleCheckout() {
    if (isCheckoutBusy || clearing || items.length === 0) return;

    setFeedback(null);
    setConfirmedOrder(null);

    const result = await runRazorpayCheckout({
      user,
      onPhaseChange: (phase) => setCheckoutPhase(phase),
    });

    setCheckoutPhase('idle');

    if (result.ok) {
      setConfirmedOrder(result.order);
      setFeedback({ ok: true, message: result.message });
      await refreshCart();
    } else {
      setFeedback({ ok: false, message: result.message });
    }
  }

  const checkoutButtonLabel =
    checkoutPhase === 'preparing'
      ? 'Preparing Checkout...'
      : checkoutPhase === 'verifying'
        ? 'Verifying Payment...'
        : checkoutPhase === 'checkout_open'
          ? 'Checkout Open...'
          : `Pay ${formatCurrency(totalAmount)}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            <ShoppingCart className="h-6 w-6 text-indigo-600" aria-hidden="true" />
            Shopping Cart
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Review items and adjust quantities ({totalItems} total units).
          </p>
        </div>

        <Link
          to="/products"
          className="inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
        >
          Continue Shopping
        </Link>
      </div>

      {confirmedOrder && (
        <div
          role="status"
          className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-900 shadow-xs"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
            <div className="space-y-1 text-sm">
              <p className="font-semibold">Order placed and payment verified!</p>
              <p>
                Order ID: <span className="font-mono font-medium">{confirmedOrder._id}</span>
              </p>
              <p>
                Payment ID:{' '}
                <span className="font-mono font-medium">{confirmedOrder.razorpayPaymentId}</span> —
                Total paid: <span className="font-semibold">{formatCurrency(confirmedOrder.totalAmount)}</span>
              </p>
              <Link
                to={`/orders/${confirmedOrder._id}`}
                className="mt-1 inline-block font-semibold text-emerald-800 underline hover:text-emerald-950"
              >
                View Order Details
              </Link>
            </div>
          </div>
        </div>
      )}

      {feedback && !confirmedOrder && (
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

      {loading && <LoadingState count={3} message="Loading shopping cart..." />}

      {!loading && error && (
        <ErrorState
          title="Unable to load shopping cart"
          message={error}
          onRetry={refreshCart}
        />
      )}

      {!loading && !error && items.length === 0 && !confirmedOrder && (
        <EmptyState
          title="Your shopping cart is empty"
          message="Explore the catalog and add products to your cart."
        />
      )}

      {!loading && !error && items.length > 0 && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            {items.map((entry) => {
              const { product, quantity, itemTotal } = entry;
              const isPending = Boolean(pendingIds[product._id] || clearing || isCheckoutBusy);
              const atMinQty = quantity <= 1;
              const atMaxStock = quantity >= Number(product.stock);
              const showImg = Boolean(product.imageUrl) && !failedImages[product._id];

              return (
                <article
                  key={product._id}
                  className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-start gap-4">
                    <div className="h-20 w-24 shrink-0 overflow-hidden rounded-xl bg-slate-100">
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
                        <div className="flex h-full w-full items-center justify-center text-slate-400">
                          <ImageOff className="h-6 w-6" aria-hidden="true" />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0">
                      <span className="text-xs font-medium uppercase tracking-wide text-indigo-600">
                        {product.category}
                      </span>
                      <h2 className="truncate text-base font-semibold text-slate-900">
                        {product.name}
                      </h2>
                      <p className="mt-1 text-sm text-slate-600">
                        Unit price: {formatCurrency(product.price)}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Available stock: {product.stock}
                        {atMaxStock && (
                          <span className="ml-2 font-medium text-amber-700">
                            (Max stock reached)
                          </span>
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-4 sm:flex-col sm:items-end">
                    <span className="text-base font-bold text-slate-900">
                      {formatCurrency(itemTotal)}
                    </span>

                    <div className="flex items-center gap-2">
                      <div className="inline-flex items-center rounded-xl border border-slate-300 bg-white">
                        <button
                          type="button"
                          onClick={() => handleQuantityChange(product._id, quantity - 1)}
                          disabled={atMinQty || isPending}
                          aria-label={`Decrease quantity for ${product.name}`}
                          className="p-2 text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Minus className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <span
                          aria-label={`Quantity for ${product.name}`}
                          className="min-w-9 text-center text-sm font-semibold text-slate-900"
                        >
                          {quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleQuantityChange(product._id, quantity + 1)}
                          disabled={atMaxStock || isPending}
                          aria-label={`Increase quantity for ${product.name}`}
                          className="p-2 text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Plus className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleRemove(product._id)}
                        disabled={isPending}
                        aria-label={`Remove ${product.name} from cart`}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                        <span className="sr-only sm:not-sr-only">Remove</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          <aside className="h-fit rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <h2 className="text-lg font-bold text-slate-900">Order Summary</h2>
            <dl className="mt-4 space-y-3 border-t border-slate-100 pt-4 text-sm">
              <div className="flex items-center justify-between text-slate-600">
                <dt>Total items</dt>
                <dd className="font-semibold text-slate-900">{totalItems}</dd>
              </div>
              <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-base font-bold text-slate-900">
                <dt>Cart Total (INR)</dt>
                <dd>{formatCurrency(totalAmount)}</dd>
              </div>
            </dl>

            <div className="mt-6 space-y-3">
              <button
                type="button"
                onClick={handleCheckout}
                disabled={isCheckoutBusy || clearing}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <CreditCard className="h-4 w-4" aria-hidden="true" />
                {checkoutButtonLabel}
              </button>

              <p className="flex items-center justify-center gap-1.5 text-xs text-slate-500">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                Secured by Razorpay Test Mode
              </p>

              <button
                type="button"
                onClick={handleClearCart}
                disabled={clearing || isCheckoutBusy}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-medium text-rose-700 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                {clearing ? 'Clearing Cart...' : 'Clear Cart'}
              </button>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
