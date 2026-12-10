import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, PackageCheck, ShoppingBag } from 'lucide-react';
import EmptyState from '../components/EmptyState.jsx';
import ErrorState from '../components/ErrorState.jsx';
import LoadingState from '../components/LoadingState.jsx';
import Pagination from '../components/Pagination.jsx';
import { getApiErrorMessage } from '../services/api.js';
import { fetchMyOrders } from '../services/orderService.js';
import {
  formatCurrency,
  formatDateTime,
  ORDER_STATUS_STYLES,
  PAYMENT_STATUS_STYLES,
} from '../utils/formatters.js';

/**
 * Displays the logged-in user's paginated order history with statuses and detail links.
 */
export default function MyOrdersPage({ initialData = null }) {
  const [orders, setOrders] = useState(initialData?.orders || []);
  const [pagination, setPagination] = useState(
    initialData?.pagination || { total: 0, page: 1, limit: 10, totalPages: 1 }
  );
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(!initialData);
  const [error, setError] = useState(initialData?.error || '');

  const loadOrders = useCallback(async (targetPage = page) => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchMyOrders({ page: targetPage, limit: 10 });
      setOrders(Array.isArray(data?.orders) ? data.orders : []);
      setPagination(data?.pagination || { total: 0, page: targetPage, limit: 10, totalPages: 1 });
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to load your order history.'));
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    loadOrders(page);
  }, [page, loadOrders]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            <PackageCheck className="h-6 w-6 text-indigo-600" aria-hidden="true" />
            My Orders
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Track your verified purchases and fulfillment status.
          </p>
        </div>

        <Link
          to="/products"
          className="inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
        >
          Browse Catalog
        </Link>
      </div>

      {loading && <LoadingState count={3} message="Loading your orders..." />}

      {!loading && error && (
        <ErrorState
          title="Unable to load order history"
          message={error}
          onRetry={() => loadOrders(page)}
        />
      )}

      {!loading && !error && orders.length === 0 && (
        <EmptyState
          title="No orders placed yet"
          message="Once you complete checkout, your verified orders will appear here."
        />
      )}

      {!loading && !error && orders.length > 0 && (
        <div className="space-y-4">
          {orders.map((order) => {
            const orderStyle =
              ORDER_STATUS_STYLES[order.orderStatus] || ORDER_STATUS_STYLES.placed;
            const paymentStyle =
              PAYMENT_STATUS_STYLES[order.paymentStatus] || PAYMENT_STATUS_STYLES.paid;

            return (
              <article
                key={order._id}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:shadow-sm"
              >
                <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                      Order ID
                    </p>
                    <p className="font-mono text-sm font-semibold text-slate-900">{order._id}</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Placed on {formatDateTime(order.createdAt)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold capitalize ring-1 ring-inset ${paymentStyle}`}
                    >
                      Payment: {order.paymentStatus}
                    </span>
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold capitalize ring-1 ring-inset ${orderStyle}`}
                    >
                      Status: {order.orderStatus}
                    </span>
                  </div>
                </div>

                <div className="mt-4 space-y-2">
                  {(order.items || []).map((item, idx) => (
                    <div
                      key={`${order._id}-item-${idx}`}
                      className="flex items-center justify-between gap-4 text-sm"
                    >
                      <div className="flex items-center gap-2 text-slate-700">
                        <ShoppingBag className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                        <span className="font-medium text-slate-900">{item.name}</span>
                        <span className="text-slate-500">× {item.quantity}</span>
                      </div>
                      <span className="font-medium text-slate-900">
                        {formatCurrency(item.subtotal ?? item.price * item.quantity)}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="mt-4 flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="text-sm text-slate-600">
                    Total Paid:{' '}
                    <span className="text-base font-bold text-slate-900">
                      {formatCurrency(order.totalAmount)}
                    </span>
                  </div>

                  <Link
                    to={`/orders/${order._id}`}
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600 hover:text-indigo-700"
                  >
                    View Order Details
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </div>
              </article>
            );
          })}

          <Pagination
            page={pagination.page}
            totalPages={pagination.totalPages}
            totalItems={pagination.total}
            onPageChange={setPage}
          />
        </div>
      )}
    </div>
  );
}
