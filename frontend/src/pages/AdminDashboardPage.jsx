import { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  IndianRupee,
  Package,
  ShoppingBag,
  Users,
} from 'lucide-react';
import EmptyState from '../components/EmptyState.jsx';
import ErrorState from '../components/ErrorState.jsx';
import LoadingState from '../components/LoadingState.jsx';
import Pagination from '../components/Pagination.jsx';
import { getApiErrorMessage } from '../services/api.js';
import {
  fetchAdminOrders,
  fetchAdminStats,
  updateAdminOrderStatus,
} from '../services/orderService.js';
import {
  formatCurrency,
  formatDateTime,
  ORDER_STATUS_STYLES,
  PAYMENT_STATUS_STYLES,
} from '../utils/formatters.js';

const ORDER_STATUS_OPTIONS = ['placed', 'processing', 'shipped', 'delivered', 'cancelled'];

/**
 * Admin dashboard displaying platform KPIs, paid sales summary chart,
 * recent orders, and order fulfillment status controls.
 */
export default function AdminDashboardPage({ initialData = null }) {
  const [stats, setStats] = useState(initialData?.stats || null);
  const [orders, setOrders] = useState(initialData?.orders || []);
  const [pagination, setPagination] = useState(
    initialData?.pagination || { total: 0, page: 1, limit: 10, totalPages: 1 }
  );
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(!initialData);
  const [error, setError] = useState(initialData?.error || '');
  const [updatingId, setUpdatingId] = useState('');
  const [feedback, setFeedback] = useState(null);

  const loadDashboard = useCallback(
    async (targetPage = page, targetStatus = statusFilter) => {
      setLoading(true);
      setError('');
      try {
        const [statsData, ordersData] = await Promise.all([
          fetchAdminStats(),
          fetchAdminOrders({ page: targetPage, limit: 10, status: targetStatus }),
        ]);
        setStats(statsData);
        setOrders(Array.isArray(ordersData?.orders) ? ordersData.orders : []);
        setPagination(
          ordersData?.pagination || { total: 0, page: targetPage, limit: 10, totalPages: 1 }
        );
      } catch (err) {
        setError(getApiErrorMessage(err, 'Unable to load admin dashboard data.'));
      } finally {
        setLoading(false);
      }
    },
    [page, statusFilter]
  );

  useEffect(() => {
    loadDashboard(page, statusFilter);
  }, [page, statusFilter, loadDashboard]);

  async function handleStatusChange(orderId, nextStatus) {
    setUpdatingId(orderId);
    setFeedback(null);
    try {
      const updated = await updateAdminOrderStatus(orderId, nextStatus);
      setOrders((prev) => prev.map((o) => (o._id === orderId ? updated : o)));
      const refreshedStats = await fetchAdminStats();
      setStats(refreshedStats);
      setFeedback({ ok: true, message: `Order ${orderId} updated to ${nextStatus}.` });
    } catch (err) {
      setFeedback({ ok: false, message: getApiErrorMessage(err, 'Failed to update order status.') });
    } finally {
      setUpdatingId('');
    }
  }

  if (loading && !stats) {
    return <LoadingState count={4} message="Loading admin dashboard..." />;
  }

  if (error && !stats) {
    return (
      <ErrorState
        title="Unable to load Admin Dashboard"
        message={error}
        onRetry={() => loadDashboard(page, statusFilter)}
      />
    );
  }

  const maxDailyRevenue = Math.max(
    1,
    ...((stats?.salesSummary || []).map((entry) => Number(entry.revenue) || 0))
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          Admin Dashboard
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Platform statistics, paid revenue summary, and order fulfillment management.
        </p>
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

      {stats && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-xs font-semibold uppercase tracking-wide">Total Users</span>
                <Users className="h-5 w-5 text-indigo-600" aria-hidden="true" />
              </div>
              <p className="mt-3 text-2xl font-bold text-slate-900">{stats.totalUsers}</p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-xs font-semibold uppercase tracking-wide">Total Products</span>
                <Package className="h-5 w-5 text-indigo-600" aria-hidden="true" />
              </div>
              <p className="mt-3 text-2xl font-bold text-slate-900">{stats.totalProducts}</p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-xs font-semibold uppercase tracking-wide">Total Orders</span>
                <ShoppingBag className="h-5 w-5 text-indigo-600" aria-hidden="true" />
              </div>
              <p className="mt-3 text-2xl font-bold text-slate-900">{stats.totalOrders}</p>
              <p className="mt-1 text-xs text-slate-500">
                {stats.pendingOrders} pending fulfillment
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-xs font-semibold uppercase tracking-wide">Paid Revenue</span>
                <IndianRupee className="h-5 w-5 text-emerald-600" aria-hidden="true" />
              </div>
              <p className="mt-3 text-2xl font-bold text-slate-900">
                {formatCurrency(stats.totalRevenue)}
              </p>
              <p className="mt-1 text-xs text-slate-500">{stats.paidOrdersCount} paid orders</p>
            </div>
          </div>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-5 w-5 text-indigo-600" aria-hidden="true" />
              <h2 className="text-base font-bold text-slate-900">Sales Summary (Paid Orders)</h2>
            </div>

            {(!stats.salesSummary || stats.salesSummary.length === 0) ? (
              <p className="mt-4 text-sm text-slate-500">No paid order history available yet.</p>
            ) : (
              <div className="mt-4 space-y-3">
                {stats.salesSummary.map((point) => {
                  const widthPct = Math.max(
                    6,
                    Math.round((Number(point.revenue) / maxDailyRevenue) * 100)
                  );
                  return (
                    <div key={point.date} className="space-y-1">
                      <div className="flex items-center justify-between text-xs text-slate-600">
                        <span className="font-medium text-slate-800">{point.date}</span>
                        <span>
                          {formatCurrency(point.revenue)} ({point.orders} orders)
                        </span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-indigo-600"
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-lg font-bold text-slate-900">Manage All Orders</h2>

          <div className="flex items-center gap-2">
            <label htmlFor="admin-order-status-filter" className="text-xs font-semibold text-slate-600">
              Filter status:
            </label>
            <select
              id="admin-order-status-filter"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none"
            >
              <option value="">All Statuses</option>
              {ORDER_STATUS_OPTIONS.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
          </div>
        </div>

        {orders.length === 0 ? (
          <div className="py-8">
            <EmptyState
              title="No matching orders"
              message="No orders match the selected filter."
            />
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[700px] text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-3 pr-4">Order</th>
                  <th className="py-3 pr-4">Customer</th>
                  <th className="py-3 pr-4">Date</th>
                  <th className="py-3 pr-4">Total</th>
                  <th className="py-3 pr-4">Payment</th>
                  <th className="py-3">Order Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orders.map((order) => {
                  const paymentStyle =
                    PAYMENT_STATUS_STYLES[order.paymentStatus] || PAYMENT_STATUS_STYLES.paid;
                  const orderStyle =
                    ORDER_STATUS_STYLES[order.orderStatus] || ORDER_STATUS_STYLES.placed;

                  return (
                    <tr key={order._id}>
                      <td className="py-3 pr-4 font-mono text-xs text-slate-700">{order._id}</td>
                      <td className="py-3 pr-4">
                        <p className="font-medium text-slate-900">
                          {order.user?.name || 'Customer'}
                        </p>
                        <p className="text-xs text-slate-500">{order.user?.email || ''}</p>
                      </td>
                      <td className="py-3 pr-4 text-xs text-slate-600">
                        {formatDateTime(order.createdAt)}
                      </td>
                      <td className="py-3 pr-4 font-semibold text-slate-900">
                        {formatCurrency(order.totalAmount)}
                      </td>
                      <td className="py-3 pr-4">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ring-1 ring-inset ${paymentStyle}`}
                        >
                          {order.paymentStatus}
                        </span>
                      </td>
                      <td className="py-3">
                        <select
                          aria-label={`Update status for order ${order._id}`}
                          value={order.orderStatus}
                          disabled={updatingId === order._id}
                          onChange={(e) => handleStatusChange(order._id, e.target.value)}
                          className={`rounded-lg px-2.5 py-1 text-xs font-semibold capitalize ring-1 ring-inset focus:outline-none ${orderStyle}`}
                        >
                          {ORDER_STATUS_OPTIONS.map((status) => (
                            <option key={status} value={status}>
                              {status}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="mt-4">
          <Pagination
            page={pagination.page}
            totalPages={pagination.totalPages}
            totalItems={pagination.total}
            onPageChange={setPage}
          />
        </div>
      </section>
    </div>
  );
}
