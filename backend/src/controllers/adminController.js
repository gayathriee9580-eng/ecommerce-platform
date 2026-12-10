import Order from '../models/Order.js';
import Product from '../models/Product.js';
import User from '../models/User.js';
import AppError from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  isValidObjectId,
  validateOrderListQuery,
  validateOrderStatusInput,
} from '../utils/validators.js';
import { formatSafeOrder } from './orderController.js';

/**
 * GET /api/admin/orders
 * Lists all orders with pagination and optional orderStatus/paymentStatus filtering.
 */
export const getAdminOrders = asyncHandler(async (req, res) => {
  const { page, limit, orderStatus, paymentStatus } = validateOrderListQuery(req.query);
  const skip = (page - 1) * limit;

  const filter = {};
  if (orderStatus) {
    filter.orderStatus = orderStatus;
  }
  if (paymentStatus) {
    filter.paymentStatus = paymentStatus;
  }

  const [orders, total] = await Promise.all([
    Order.find(filter)
      .populate('user', 'name email')
      .populate('items.product', 'name category imageUrl')
      .populate('items.seller', 'name')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Order.countDocuments(filter),
  ]);

  const safeOrders = orders.map((order) => formatSafeOrder(order, { includeUser: true }));

  res.status(200).json({
    success: true,
    count: safeOrders.length,
    data: {
      orders: safeOrders,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      },
    },
  });
});

/**
 * PATCH /api/admin/orders/:id/status
 * Updates an order's fulfillment status. Admin only.
 */
export const updateAdminOrderStatus = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!isValidObjectId(id)) {
    throw new AppError('Invalid order identifier.', 400);
  }

  const nextStatus = validateOrderStatusInput(req.body);

  const order = await Order.findById(id)
    .populate('user', 'name email')
    .populate('items.product', 'name category imageUrl')
    .populate('items.seller', 'name');

  if (!order) {
    throw new AppError('Order not found.', 404);
  }

  order.orderStatus = nextStatus;
  await order.save();

  res.status(200).json({
    success: true,
    message: 'Order status updated successfully',
    data: {
      order: formatSafeOrder(order, { includeUser: true }),
    },
  });
});

/**
 * GET /api/admin/stats
 * Aggregates platform-wide user, product, order, paid revenue, and sales summary stats.
 */
export const getAdminStats = asyncHandler(async (_req, res) => {
  const [
    totalUsers,
    totalProducts,
    totalOrders,
    pendingOrders,
    revenueStats,
    salesSummary,
    recentOrderDocs,
  ] = await Promise.all([
    User.countDocuments(),
    Product.countDocuments(),
    Order.countDocuments(),
    Order.countDocuments({ orderStatus: { $in: ['placed', 'processing'] } }),
    Order.aggregate([
      { $match: { paymentStatus: 'paid' } },
      {
        $group: {
          _id: null,
          totalRevenue: { $sum: '$totalAmount' },
          paidOrdersCount: { $sum: 1 },
        },
      },
    ]),
    Order.aggregate([
      { $match: { paymentStatus: 'paid' } },
      {
        $group: {
          _id: {
            $dateToString: {
              format: '%Y-%m-%d',
              date: '$createdAt',
            },
          },
          revenue: { $sum: '$totalAmount' },
          orders: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
      { $limit: 12 },
    ]),
    Order.find({})
      .populate('user', 'name email')
      .populate('items.product', 'name category imageUrl')
      .populate('items.seller', 'name')
      .sort({ createdAt: -1 })
      .limit(5),
  ]);

  const paidStats = revenueStats[0] || { totalRevenue: 0, paidOrdersCount: 0 };
  const recentOrders = recentOrderDocs.map((order) =>
    formatSafeOrder(order, { includeUser: true })
  );

  res.status(200).json({
    success: true,
    data: {
      totalUsers,
      totalProducts,
      totalOrders,
      paidOrdersCount: paidStats.paidOrdersCount || 0,
      pendingOrders,
      totalRevenue: Math.round((paidStats.totalRevenue || 0) * 100) / 100,
      salesSummary: salesSummary.map((entry) => ({
        date: entry._id,
        revenue: Math.round((entry.revenue || 0) * 100) / 100,
        orders: entry.orders || 0,
      })),
      recentOrders,
    },
  });
});
