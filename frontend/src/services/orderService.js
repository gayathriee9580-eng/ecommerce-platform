import api from './api.js';

/**
 * Fetches the logged-in user's paginated order history.
 * @param {{ page?: number, limit?: number }} [params]
 */
export async function fetchMyOrders(params = {}) {
  const response = await api.get('/orders/my-orders', { params });
  return response.data.data;
}

/**
 * Fetches single order details (owned by user or admin).
 * @param {string} orderId
 */
export async function fetchOrderById(orderId) {
  const response = await api.get(`/orders/${orderId}`);
  return response.data.data.order;
}

/**
 * Lists all platform orders for administrators.
 * @param {{ page?: number, limit?: number, status?: string }} [params]
 */
export async function fetchAdminOrders(params = {}) {
  const cleanParams = { ...params };
  if (!cleanParams.status) delete cleanParams.status;
  const response = await api.get('/admin/orders', { params: cleanParams });
  return response.data.data;
}

/**
 * Updates an order's fulfillment status (Admin only).
 * @param {string} orderId
 * @param {string} orderStatus
 */
export async function updateAdminOrderStatus(orderId, orderStatus) {
  const response = await api.patch(`/admin/orders/${orderId}/status`, { orderStatus });
  return response.data.data.order;
}

/**
 * Fetches platform-wide admin dashboard statistics.
 */
export async function fetchAdminStats() {
  const response = await api.get('/admin/stats');
  return response.data.data;
}

/**
 * Fetches orders containing products owned by the authenticated sales person.
 * @param {{ page?: number, limit?: number, status?: string }} [params]
 */
export async function fetchSalesOrders(params = {}) {
  const cleanParams = { ...params };
  if (!cleanParams.status) delete cleanParams.status;
  const response = await api.get('/sales/orders', { params: cleanParams });
  return response.data.data;
}

/**
 * Fetches seller-specific dashboard statistics for the authenticated sales person.
 */
export async function fetchSalesStats() {
  const response = await api.get('/sales/stats');
  return response.data.data;
}
