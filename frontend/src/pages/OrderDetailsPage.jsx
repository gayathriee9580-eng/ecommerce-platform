import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ImageOff, Receipt, Store } from 'lucide-react';
import ErrorState from '../components/ErrorState.jsx';
import LoadingState from '../components/LoadingState.jsx';
import { getApiErrorMessage } from '../services/api.js';
import { fetchOrderById } from '../services/orderService.js';
import {
  formatCurrency,
  formatDateTime,
  ORDER_STATUS_STYLES,
  PAYMENT_STATUS_STYLES,
} from '../utils/formatters.js';

/**
 * Displays detailed line-item snapshots, payment IDs, and status for a single order.
 */
export default function OrderDetailsPage({ initialData = null }) {
  const { id } = useParams();
  const [order, setOrder] = useState(initialData?.order || null);
  const [loading, setLoading] = useState(!initialData);
  const [error, setError] = useState(initialData?.error || '');

  const loadOrder = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchOrderById(id);
      setOrder(data);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to load order details.'));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadOrder();
  }, [loadOrder]);

  if (loading) {
    return <LoadingState count={2} message="Loading order details..." />;
  }

  if (error || !order) {
    return (
      <div className="space-y-4">
        <Link
          to="/orders"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-indigo-600 hover:text-indigo-700"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to My Orders
        </Link>
        <ErrorState
          title="Unable to display order"
          message={error || 'Order not found.'}
          onRetry={loadOrder}
        />
      </div>
    );
  }

  const orderStyle = ORDER_STATUS_STYLES[order.orderStatus] || ORDER_STATUS_STYLES.placed;
  const paymentStyle = PAYMENT_STATUS_STYLES[order.paymentStatus] || PAYMENT_STATUS_STYLES.paid;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/orders"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-indigo-600 hover:text-indigo-700"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Orders
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold capitalize ring-1 ring-inset ${paymentStyle}`}
          >
            Payment: {order.paymentStatus}
          </span>
          <span
            className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold capitalize ring-1 ring-inset ${orderStyle}`}
          >
            Status: {order.orderStatus}
          </span>
        </div>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-5">
          <div>
            <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900 sm:text-2xl">
              <Receipt className="h-5 w-5 text-indigo-600" aria-hidden="true" />
              Order Details
            </h1>
            <p className="mt-1 font-mono text-sm text-slate-600">#{order._id}</p>
            <p className="mt-1 text-xs text-slate-500">
              Placed on {formatDateTime(order.createdAt)}
            </p>
          </div>

          <div className="text-right">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Total Paid
            </p>
            <p className="text-xl font-bold text-slate-900">
              {formatCurrency(order.totalAmount)}
            </p>
          </div>
        </div>

        <dl className="mt-4 grid grid-cols-1 gap-4 rounded-xl bg-slate-50 p-4 text-xs sm:grid-cols-2">
          <div>
            <dt className="font-semibold uppercase tracking-wide text-slate-500">
              Razorpay Order ID
            </dt>
            <dd className="mt-1 font-mono text-slate-800">{order.razorpayOrderId}</dd>
          </div>
          <div>
            <dt className="font-semibold uppercase tracking-wide text-slate-500">
              Razorpay Payment ID
            </dt>
            <dd className="mt-1 font-mono text-slate-800">{order.razorpayPaymentId}</dd>
          </div>
        </dl>

        <div className="mt-6 space-y-4">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
            Items ({order.items?.length || 0})
          </h2>

          {(order.items || []).map((item, idx) => {
            const imageUrl =
              item.product && typeof item.product === 'object' ? item.product.imageUrl : '';
            const sellerName =
              item.seller && typeof item.seller === 'object' && item.seller.name
                ? item.seller.name
                : 'Verified Seller';

            return (
              <div
                key={`${order._id}-detail-${idx}`}
                className="flex flex-col gap-4 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-center gap-4">
                  <div className="h-16 w-20 shrink-0 overflow-hidden rounded-lg bg-slate-100">
                    {imageUrl ? (
                      <img
                        src={imageUrl}
                        alt={item.name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-slate-400">
                        <ImageOff className="h-5 w-5" aria-hidden="true" />
                      </div>
                    )}
                  </div>

                  <div>
                    <p className="font-semibold text-slate-900">{item.name}</p>
                    <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                      <Store className="h-3.5 w-3.5" aria-hidden="true" />
                      Sold by {sellerName}
                    </p>
                    <p className="mt-1 text-xs text-slate-600">
                      {formatCurrency(item.price)} × {item.quantity}
                    </p>
                  </div>
                </div>

                <p className="text-base font-bold text-slate-900">
                  {formatCurrency(item.subtotal ?? item.price * item.quantity)}
                </p>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
