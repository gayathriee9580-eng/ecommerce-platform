import { useCallback, useEffect, useState } from 'react';
import { IndianRupee, Package, ShoppingBag, TrendingUp } from 'lucide-react';
import EmptyState from '../components/EmptyState.jsx';
import ErrorState from '../components/ErrorState.jsx';
import LoadingState from '../components/LoadingState.jsx';
import Pagination from '../components/Pagination.jsx';
import { getApiErrorMessage } from '../services/api.js';
import { fetchSalesOrders, fetchSalesStats } from '../services/orderService.js';
import {
  formatCurrency,
  formatDateTime,
  ORDER_STATUS_STYLES,
  PAYMENT_STATUS_STYLES,
} from '../utils/formatters.js';

/**
 * Sales Person dashboard displaying owned products count, seller-only order
 * revenue, top product summaries, and orders filtered strictly to the seller's items.
 */
export default function SalesDashboardPage({ initialData = null }) {
  const [stats, setStats] = useState(initialData?.stats || null);
  const [orders, setOrders] = useState(initialData?.orders || []);
  const [pagination, setPagination] = useState(
    initialData?.pagination || { total: 0, page: 1, limit: 10, totalPages: 1 }
  );
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(!initialData);
  const [error, setError] = useState(initialData?.error || '');

  const loadSalesDashboard = useCallback(async (targetPage = page) => {
    setLoading(true);
    setError('');
    try {
      const [statsData, ordersData] = await Promise.all([
        fetchSalesStats(),
        fetchSalesOrders({ page: targetPage, limit: 10 }),
      ]);
      setStats(statsData);
      setOrders(Array.isArray(ordersData?.orders) ? ordersData.orders : []);
      setPagination(
        ordersData?.pagination || { total: 0, page: targetPage, limit: 10, totalPages: 1 }
      );
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to load sales dashboard data.'));
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    loadSalesDashboard(page);
  }, [page, loadSalesDashboard]);

  if (loading && !stats) {
    return <LoadingState count={4} message="Loading sales dashboard..." />;
  }

  if (error && !stats) {
    return (
      <ErrorState
        title="Unable to load Sales Dashboard"
        message={error}
        onRetry={() => loadSalesDashboard(page)}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          Sales Person Dashboard
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Track your products, seller-specific paid revenue, and orders containing your items.
        </p>
      </div>

      {stats && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-xs font-semibold uppercase tracking-wide">
                  Products Owned
                </span>
                <Package className="h-5 w-5 text-indigo-600" aria-hidden="true" />
              </div>
              <p className="mt-3 text-2xl font-bold text-slate-900">{stats.totalProducts}</p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-xs font-semibold uppercase tracking-wide">
                  Orders With Your Items
                </span>
                <ShoppingBag className="h-5 w-5 text-indigo-600" aria-hidden="true" />
              </div>
              <p className="mt-3 text-2xl font-bold text-slate-900">{stats.totalOrders}</p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-xs font-semibold uppercase tracking-wide">Units Sold</span>
                <TrendingUp className="h-5 w-5 text-indigo-600" aria-hidden="true" />
              </div>
              <p className="mt-3 text-2xl font-bold text-slate-900">{stats.totalUnitsSold}</p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-xs font-semibold uppercase tracking-wide">
                  Paid Seller Revenue
                </span>
                <IndianRupee className="h-5 w-5 text-emerald-600" aria-hidden="true" />
              </div>
              <p className="mt-3 text-2xl font-bold text-slate-900">
                {formatCurrency(stats.totalRevenue)}
              </p>
            </div>
          </div>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="text-base font-bold text-slate-900">Top Selling Products</h2>
            {!stats.productSummary || stats.productSummary.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">No paid product sales recorded yet.</p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[460px] text-left text-sm">
                  <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="py-2.5 pr-4">Product</th>
                      <th className="py-2.5 pr-4">Units Sold</th>
                      <th className="py-2.5">Paid Revenue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {stats.productSummary.map((prod, idx) => (
                      <tr key={prod.productId || idx}>
                        <td className="py-2.5 pr-4 font-medium text-slate-900">{prod.name}</td>
                        <td className="py-2.5 pr-4 text-slate-700">{prod.unitsSold}</td>
                        <td className="py-2.5 font-semibold text-slate-900">
                          {formatCurrency(prod.revenue)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <h2 className="border-b border-slate-100 pb-3 text-lg font-bold text-slate-900">
          Orders Containing Your Products
        </h2>

        {orders.length === 0 ? (
          <div className="py-8">
            <EmptyState
              title="No orders yet"
              message="Orders containing your products will appear here once customers purchase them."
            />
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            {orders.map((order) => {
              const paymentStyle =
                PAYMENT_STATUS_STYLES[order.paymentStatus] || PAYMENT_STATUS_STYLES.paid;
              const orderStyle =
                ORDER_STATUS_STYLES[order.orderStatus] || ORDER_STATUS_STYLES.placed;

              return (
                <article
                  key={order._id}
                  className="rounded-xl border border-slate-200 p-4"
                >
                  <div className="flex flex-col gap-2 border-b border-slate-100 pb-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="font-mono text-xs font-semibold text-slate-700">#{order._id}</p>
                      <p className="text-xs text-slate-500">
                        Buyer: {order.buyerName} • {formatDateTime(order.createdAt)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ring-1 ring-inset ${paymentStyle}`}
                      >
                        {order.paymentStatus}
                      </span>
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ring-1 ring-inset ${orderStyle}`}
                      >
                        {order.orderStatus}
                      </span>
                    </div>
                  </div>

                  <div className="mt-3 space-y-1.5">
                    {(order.items || []).map((item, idx) => (
                      <div
                        key={`${order._id}-seller-item-${idx}`}
                        className="flex items-center justify-between text-sm"
                      >
                        <span className="text-slate-800">
                          {item.name} × {item.quantity}
                        </span>
                        <span className="font-medium text-slate-900">
                          {formatCurrency(item.subtotal ?? item.price * item.quantity)}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="mt-3 flex justify-end border-t border-slate-100 pt-2 text-sm font-bold text-slate-900">
                    Your Subtotal: {formatCurrency(order.sellerTotal)}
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
      </section>
    </div>
  );
}
