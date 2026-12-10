import Order from '../models/Order.js';
import AppError from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { isValidObjectId, validatePaginationQuery } from '../utils/validators.js';

/**
 * Shapes an order document with safe, non-sensitive item and seller details.
 * @param {object} order
 * @param {{ includeUser?: boolean }} [options]
 */
export function formatSafeOrder(order, options = {}) {
  const obj = typeof order.toJSON === 'function' ? order.toJSON() : { ...order };
  const items = Array.isArray(obj.items)
    ? obj.items.map((item) => ({
        product:
          item.product && typeof item.product === 'object'
            ? {
                _id: item.product._id,
                name: item.product.name || item.name,
                category: item.product.category,
                imageUrl: item.product.imageUrl,
              }
            : item.product,
        seller:
          item.seller && typeof item.seller === 'object'
            ? {
                _id: item.seller._id,
                name: item.seller.name,
              }
            : item.seller,
        name: item.name || item.product?.name || 'Product',
        quantity: item.quantity,
        price: item.price,
        subtotal: Math.round(Number(item.price) * Number(item.quantity) * 100) / 100,
      }))
    : [];

  const formatted = {
    _id: obj._id,
    items,
    totalAmount: obj.totalAmount,
    razorpayOrderId: obj.razorpayOrderId,
    razorpayPaymentId: obj.razorpayPaymentId,
    paymentStatus: obj.paymentStatus,
    orderStatus: obj.orderStatus,
    createdAt: obj.createdAt,
    updatedAt: obj.updatedAt,
  };

  if (options.includeUser) {
    formatted.user =
      obj.user && typeof obj.user === 'object'
        ? {
            _id: obj.user._id,
            name: obj.user.name,
            email: obj.user.email,
          }
        : obj.user;
  }

  return formatted;
}

/**
 * GET /api/orders/my-orders
 * Returns paginated orders belonging strictly to the authenticated user.
 */
export const getMyOrders = asyncHandler(async (req, res) => {
  const { page, limit } = validatePaginationQuery(req.query);
  const skip = (page - 1) * limit;
  const filter = { user: req.user._id };

  const [orders, total] = await Promise.all([
    Order.find(filter)
      .populate('items.product', 'name category imageUrl')
      .populate('items.seller', 'name')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Order.countDocuments(filter),
  ]);

  const safeOrders = orders.map((order) => formatSafeOrder(order, { includeUser: false }));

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
 * GET /api/orders/:id
 * Returns single order details if owned by the authenticated user or requested by an admin.
 */
export const getOrderById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!isValidObjectId(id)) {
    throw new AppError('Invalid order identifier.', 400);
  }

  const order = await Order.findById(id)
    .populate('user', 'name email')
    .populate('items.product', 'name category imageUrl')
    .populate('items.seller', 'name');

  if (!order) {
    throw new AppError('Order not found.', 404);
  }

  const ownerId = order.user?._id ? order.user._id.toString() : order.user.toString();
  const isOwner = ownerId === req.user._id.toString();

  if (!isOwner && req.user.role !== 'admin') {
    throw new AppError('Access denied. You cannot view another user\'s order.', 403);
  }

  res.status(200).json({
    success: true,
    data: {
      order: formatSafeOrder(order, { includeUser: req.user.role === 'admin' || isOwner }),
    },
  });
});
