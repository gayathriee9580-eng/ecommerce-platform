import Order from '../models/Order.js';
import Product from '../models/Product.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { validateOrderListQuery } from '../utils/validators.js';

/**
 * Projects an order down to only the authenticated seller's items and safe buyer summary.
 * Prevents leaking other sellers' items or private buyer details.
 * @param {object} order
 * @param {string} sellerId
 */
function formatSellerOrder(order, sellerId) {
  const sellerItems = (order.items || [])
    .filter((item) => {
      const itemSellerId = item.seller?._id ? item.seller._id.toString() : String(item.seller);
      return itemSellerId === sellerId;
    })
    .map((item) => ({
      product:
        item.product && typeof item.product === 'object'
          ? {
              _id: item.product._id,
              name: item.product.name || item.name,
              category: item.product.category,
              imageUrl: item.product.imageUrl,
            }
          : item.product,
      name: item.name || item.product?.name || 'Product',
      quantity: item.quantity,
      price: item.price,
      subtotal: Math.round(Number(item.price) * Number(item.quantity) * 100) / 100,
    }));

  const sellerTotal =
    Math.round(sellerItems.reduce((sum, item) => sum + item.subtotal, 0) * 100) / 100;

  return {
    _id: order._id,
    buyerName: order.user?.name || 'Customer',
    items: sellerItems,
    sellerTotal,
    paymentStatus: order.paymentStatus,
    orderStatus: order.orderStatus,
    createdAt: order.createdAt,
  };
}

/**
 * GET /api/sales/orders
 * Returns paginated orders containing at least one product owned by the authenticated seller,
 * filtered so only that seller's items and revenue are visible.
 */
export const getSalesOrders = asyncHandler(async (req, res) => {
  const { page, limit, orderStatus, paymentStatus } = validateOrderListQuery(req.query);
  const skip = (page - 1) * limit;
  const sellerId = req.user._id.toString();

  const filter = { 'items.seller': req.user._id };
  if (orderStatus) {
    filter.orderStatus = orderStatus;
  }
  if (paymentStatus) {
    filter.paymentStatus = paymentStatus;
  }

  const [orders, total] = await Promise.all([
    Order.find(filter)
      .populate('user', 'name')
      .populate('items.product', 'name category imageUrl')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Order.countDocuments(filter),
  ]);

  const sellerOrders = orders.map((order) => formatSellerOrder(order, sellerId));

  res.status(200).json({
    success: true,
    count: sellerOrders.length,
    data: {
      orders: sellerOrders,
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
 * GET /api/sales/stats
 * Aggregates seller-specific product count, matching order count, paid units sold,
 * paid seller revenue, product performance summary, and recent orders.
 */
export const getSalesStats = asyncHandler(async (req, res) => {
  const sellerObjectId = req.user._id;
  const sellerId = sellerObjectId.toString();

  const [totalProducts, totalOrders, paidItemAgg, productSummaryAgg, recentOrderDocs] =
    await Promise.all([
      Product.countDocuments({ seller: sellerObjectId }),
      Order.countDocuments({ 'items.seller': sellerObjectId }),
      Order.aggregate([
        { $match: { paymentStatus: 'paid', 'items.seller': sellerObjectId } },
        { $unwind: '$items' },
        { $match: { 'items.seller': sellerObjectId } },
        {
          $group: {
            _id: null,
            totalRevenue: {
              $sum: { $multiply: ['$items.price', '$items.quantity'] },
            },
            totalUnitsSold: { $sum: '$items.quantity' },
          },
        },
      ]),
      Order.aggregate([
        { $match: { paymentStatus: 'paid', 'items.seller': sellerObjectId } },
        { $unwind: '$items' },
        { $match: { 'items.seller': sellerObjectId } },
        {
          $group: {
            _id: '$items.product',
            name: { $first: '$items.name' },
            unitsSold: { $sum: '$items.quantity' },
            revenue: {
              $sum: { $multiply: ['$items.price', '$items.quantity'] },
            },
          },
        },
        { $sort: { revenue: -1 } },
        { $limit: 5 },
      ]),
      Order.find({ 'items.seller': sellerObjectId })
        .populate('user', 'name')
        .populate('items.product', 'name category imageUrl')
        .sort({ createdAt: -1 })
        .limit(5),
    ]);

  const paidStats = paidItemAgg[0] || { totalRevenue: 0, totalUnitsSold: 0 };

  res.status(200).json({
    success: true,
    data: {
      totalProducts,
      totalOrders,
      totalUnitsSold: paidStats.totalUnitsSold || 0,
      totalRevenue: Math.round((paidStats.totalRevenue || 0) * 100) / 100,
      productSummary: productSummaryAgg.map((entry) => ({
        productId: entry._id,
        name: entry.name || 'Product',
        unitsSold: entry.unitsSold || 0,
        revenue: Math.round((entry.revenue || 0) * 100) / 100,
      })),
      recentOrders: recentOrderDocs.map((order) => formatSellerOrder(order, sellerId)),
    },
  });
});
