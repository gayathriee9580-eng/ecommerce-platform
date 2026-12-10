import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import bcrypt from 'bcryptjs';

import User from '../src/models/User.js';
import Product from '../src/models/Product.js';
import Order from '../src/models/Order.js';
import { createApp } from '../src/app.js';

const TEST_JWT_SECRET = crypto.randomBytes(32).toString('hex');

/**
 * In-memory Mongoose-backed repository adapter supporting Order queries,
 * population, sorting, pagination, and MongoDB-style aggregation pipelines
 * for deterministic Task 8 testing.
 */
function createInMemoryOrderStores() {
  const users = new Map();
  const products = new Map();
  const orders = new Map();

  const orig = {
    userFindOne: User.findOne,
    userFindById: User.findById,
    userCreate: User.create,
    userCountDocuments: User.countDocuments,
    productCreate: Product.create,
    productCountDocuments: Product.countDocuments,
    orderFind: Order.find,
    orderFindById: Order.findById,
    orderCreate: Order.create,
    orderCountDocuments: Order.countDocuments,
    orderAggregate: Order.aggregate,
  };

  function cloneUser(doc, includePassword = false) {
    if (!doc) return null;
    const cloned = new User({
      _id: doc._id,
      name: doc.name,
      email: doc.email,
      role: doc.role,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
      ...(includePassword ? { password: doc.password } : {}),
    });
    cloned.isNew = false;
    cloned.comparePassword = doc.comparePassword.bind(doc);
    return cloned;
  }

  function cloneProduct(doc) {
    if (!doc) return null;
    const cloned = new Product({
      _id: doc._id,
      name: doc.name,
      description: doc.description,
      price: doc.price,
      category: doc.category,
      imageUrl: doc.imageUrl,
      stock: doc.stock,
      seller: doc.seller,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    });
    cloned.isNew = false;
    return cloned;
  }

  function matchesOrderFilter(doc, filter = {}) {
    if (filter.user && doc.user.toString() !== String(filter.user)) return false;
    if (filter.orderStatus) {
      if (typeof filter.orderStatus === 'string' && doc.orderStatus !== filter.orderStatus) {
        return false;
      }
      if (
        Array.isArray(filter.orderStatus?.$in) &&
        !filter.orderStatus.$in.includes(doc.orderStatus)
      ) {
        return false;
      }
    }
    if (filter.paymentStatus && doc.paymentStatus !== filter.paymentStatus) return false;
    if (filter['items.seller']) {
      const targetSeller = String(filter['items.seller']);
      const hasSeller = doc.items.some((item) => item.seller.toString() === targetSeller);
      if (!hasSeller) return false;
    }
    return true;
  }

  function cloneOrder(doc, populateFields = new Map()) {
    if (!doc) return null;
    const cloned = new Order({
      _id: doc._id,
      user: doc.user,
      items: doc.items.map((i) => ({
        product: i.product,
        seller: i.seller,
        name: i.name,
        quantity: i.quantity,
        price: i.price,
      })),
      totalAmount: doc.totalAmount,
      razorpayOrderId: doc.razorpayOrderId,
      razorpayPaymentId: doc.razorpayPaymentId,
      paymentStatus: doc.paymentStatus,
      orderStatus: doc.orderStatus,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    });
    cloned.isNew = false;

    let populatedUser = doc.user;
    if (populateFields.has('user')) {
      const selectStr = populateFields.get('user') || '';
      const u = users.get(doc.user.toString());
      if (u) {
        const userObj = { _id: u._id, name: u.name };
        if (selectStr.includes('email')) {
          userObj.email = u.email;
        }
        populatedUser = userObj;
        Object.defineProperty(cloned, 'user', {
          value: userObj,
          enumerable: true,
          configurable: true,
        });
      }
    }

    let populatedItems = cloned.items.map((item) => ({
      product: item.product,
      seller: item.seller,
      name: item.name,
      quantity: item.quantity,
      price: item.price,
    }));

    if (populateFields.has('items.product') || populateFields.has('items.seller')) {
      populatedItems = cloned.items.map((item) => {
        const plain = {
          product: item.product,
          seller: item.seller,
          name: item.name,
          quantity: item.quantity,
          price: item.price,
        };
        if (populateFields.has('items.product')) {
          const p = products.get(item.product.toString());
          if (p) {
            plain.product = {
              _id: p._id,
              name: p.name,
              category: p.category,
              imageUrl: p.imageUrl,
            };
          }
        }
        if (populateFields.has('items.seller')) {
          const s = users.get(item.seller.toString());
          if (s) {
            plain.seller = { _id: s._id, name: s.name };
          }
        }
        return plain;
      });
      Object.defineProperty(cloned, 'items', {
        value: populatedItems,
        enumerable: true,
        configurable: true,
      });
    }

    cloned.toJSON = () => ({
      _id: cloned._id,
      user: populatedUser,
      items: populatedItems,
      totalAmount: cloned.totalAmount,
      razorpayOrderId: cloned.razorpayOrderId,
      razorpayPaymentId: cloned.razorpayPaymentId,
      paymentStatus: cloned.paymentStatus,
      orderStatus: cloned.orderStatus,
      createdAt: cloned.createdAt,
      updatedAt: cloned.updatedAt,
    });

    cloned.save = async function saveOrderInMemory() {
      doc.orderStatus = cloned.orderStatus;
      doc.paymentStatus = cloned.paymentStatus;
      doc.updatedAt = new Date();
      cloned.updatedAt = doc.updatedAt;
      orders.set(doc._id.toString(), doc);
      return cloned;
    };

    return cloned;
  }

  User.findOne = (query = {}) => {
    let includePassword = false;
    const exec = async () => {
      for (const doc of users.values()) {
        if (query.email && doc.email === query.email) {
          return cloneUser(doc, includePassword);
        }
      }
      return null;
    };
    return {
      select(fields) {
        if (typeof fields === 'string' && fields.includes('+password')) {
          includePassword = true;
        }
        return exec();
      },
      then: (res, rej) => exec().then(res, rej),
    };
  };

  User.findById = (id) => Promise.resolve(cloneUser(users.get(String(id)), false));

  User.create = async (data) => {
    const now = new Date();
    const doc = new User({ ...data, createdAt: now, updatedAt: now });
    await doc.validate();
    doc.password = await bcrypt.hash(doc.password, 10);
    doc.isNew = false;
    users.set(doc._id.toString(), doc);
    return cloneUser(doc, false);
  };

  User.countDocuments = async () => users.size;

  Product.create = async (data) => {
    const now = new Date();
    const doc = new Product({ ...data, createdAt: now, updatedAt: now });
    await doc.validate();
    doc.isNew = false;
    products.set(doc._id.toString(), doc);
    return cloneProduct(doc);
  };

  Product.countDocuments = async (filter = {}) => {
    if (!filter.seller) return products.size;
    let count = 0;
    for (const doc of products.values()) {
      if (doc.seller.toString() === String(filter.seller)) count += 1;
    }
    return count;
  };

  Order.find = (filter = {}) => {
    const populateFields = new Map();
    let sortSpec = null;
    let skipCount = 0;
    let limitCount = Infinity;

    const exec = async () => {
      let list = Array.from(orders.values())
        .filter((doc) => matchesOrderFilter(doc, filter))
        .map((doc) => cloneOrder(doc, populateFields));

      if (sortSpec?.createdAt === -1) {
        list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      }
      if (skipCount > 0) list = list.slice(skipCount);
      if (Number.isFinite(limitCount)) list = list.slice(0, limitCount);
      return list;
    };

    const chain = {
      populate(path, select = '') {
        populateFields.set(path, select);
        return chain;
      },
      sort(spec) {
        sortSpec = spec;
        return chain;
      },
      skip(n) {
        skipCount = n;
        return chain;
      },
      limit(n) {
        limitCount = n;
        return chain;
      },
      then: (res, rej) => exec().then(res, rej),
    };
    return chain;
  };

  Order.findById = (id) => {
    const populateFields = new Map();
    const exec = async () => cloneOrder(orders.get(String(id)), populateFields);
    const chain = {
      populate(path, select = '') {
        populateFields.set(path, select);
        return chain;
      },
      then: (res, rej) => exec().then(res, rej),
    };
    return chain;
  };

  Order.create = async (data) => {
    const createdAt = data.createdAt || new Date();
    const doc = new Order({ ...data, createdAt, updatedAt: createdAt });
    await doc.validate();
    doc.isNew = false;
    orders.set(doc._id.toString(), doc);
    return cloneOrder(doc);
  };

  Order.countDocuments = async (filter = {}) => {
    let count = 0;
    for (const doc of orders.values()) {
      if (matchesOrderFilter(doc, filter)) count += 1;
    }
    return count;
  };

  Order.aggregate = async (pipeline = []) => {
    const firstMatch = pipeline[0]?.$match || {};
    const hasUnwind = pipeline.some((stage) => stage.$unwind === '$items');

    if (hasUnwind) {
      const sellerMatch = pipeline[2]?.$match?.['items.seller'];
      const groupStage = pipeline[3]?.$group || {};
      const matchedItems = [];

      for (const doc of orders.values()) {
        if (!matchesOrderFilter(doc, firstMatch)) continue;
        for (const item of doc.items) {
          if (!sellerMatch || item.seller.toString() === String(sellerMatch)) {
            matchedItems.push(item);
          }
        }
      }

      if (matchedItems.length === 0) return [];

      if (groupStage._id === null) {
        return [
          {
            _id: null,
            totalRevenue: matchedItems.reduce((s, i) => s + i.price * i.quantity, 0),
            totalUnitsSold: matchedItems.reduce((s, i) => s + i.quantity, 0),
          },
        ];
      }

      const byProduct = new Map();
      for (const item of matchedItems) {
        const key = item.product.toString();
        const curr = byProduct.get(key) || {
          _id: item.product,
          name: item.name,
          unitsSold: 0,
          revenue: 0,
        };
        curr.unitsSold += item.quantity;
        curr.revenue += item.price * item.quantity;
        byProduct.set(key, curr);
      }
      return Array.from(byProduct.values()).sort((a, b) => b.revenue - a.revenue);
    }

    const paidOrders = Array.from(orders.values()).filter((doc) =>
      matchesOrderFilter(doc, firstMatch)
    );
    if (paidOrders.length === 0) return [];

    const groupStage = pipeline[1]?.$group || {};
    if (groupStage._id === null) {
      return [
        {
          _id: null,
          totalRevenue: paidOrders.reduce((sum, o) => sum + o.totalAmount, 0),
          paidOrdersCount: paidOrders.length,
        },
      ];
    }

    const byDate = new Map();
    for (const order of paidOrders) {
      const dateStr = new Date(order.createdAt).toISOString().slice(0, 10);
      const curr = byDate.get(dateStr) || { _id: dateStr, revenue: 0, orders: 0 };
      curr.revenue += order.totalAmount;
      curr.orders += 1;
      byDate.set(dateStr, curr);
    }
    return Array.from(byDate.values()).sort((a, b) => a._id.localeCompare(b._id));
  };

  return {
    clear: () => {
      users.clear();
      products.clear();
      orders.clear();
    },
    seedUser: (data) => User.create(data),
    seedProduct: (data) => Product.create(data),
    seedOrder: (data) => Order.create(data),
    restore: () => {
      User.findOne = orig.userFindOne;
      User.findById = orig.userFindById;
      User.create = orig.userCreate;
      User.countDocuments = orig.userCountDocuments;
      Product.create = orig.productCreate;
      Product.countDocuments = orig.productCountDocuments;
      Order.find = orig.orderFind;
      Order.findById = orig.orderFindById;
      Order.create = orig.orderCreate;
      Order.countDocuments = orig.orderCountDocuments;
      Order.aggregate = orig.orderAggregate;
    },
  };
}

describe('Order History & Role-Based Dashboards API', () => {
  let stores;
  let server;
  let baseUrl;
  let originalJwtSecret;

  before(async () => {
    originalJwtSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = TEST_JWT_SECRET;
    process.env.JWT_EXPIRES_IN = '1h';

    stores = createInMemoryOrderStores();
    const app = createApp();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  beforeEach(() => {
    stores.clear();
  });

  after(async () => {
    stores.restore();
    if (originalJwtSecret === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = originalJwtSecret;
    }
    await new Promise((resolve) => server.close(resolve));
  });

  async function request(path, options = {}) {
    const res = await fetch(`${baseUrl}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
    });
    const body = await res.json();
    return { status: res.status, body, raw: JSON.stringify(body) };
  }

  async function loginAs(user) {
    const res = await request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: user.email, password: 'Password123' }),
    });
    return res.body.data.token;
  }

  async function seedScenario() {
    const admin = await stores.seedUser({
      name: 'Admin One',
      email: 'admin@shop.com',
      password: 'Password123',
      role: 'admin',
    });
    const salesA = await stores.seedUser({
      name: 'Seller Alpha',
      email: 'sellera@shop.com',
      password: 'Password123',
      role: 'sales',
    });
    const salesB = await stores.seedUser({
      name: 'Seller Beta',
      email: 'sellerb@shop.com',
      password: 'Password123',
      role: 'sales',
    });
    const buyer1 = await stores.seedUser({
      name: 'Buyer One',
      email: 'buyer1@shop.com',
      password: 'Password123',
      role: 'user',
    });
    const buyer2 = await stores.seedUser({
      name: 'Buyer Two',
      email: 'buyer2@shop.com',
      password: 'Password123',
      role: 'user',
    });

    const prodA = await stores.seedProduct({
      name: 'Alpha Headphones',
      description: 'Wireless ANC headphones',
      price: 2000,
      category: 'Audio',
      imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/alpha.jpg',
      stock: 10,
      seller: salesA._id,
    });
    const prodB = await stores.seedProduct({
      name: 'Beta Keyboard',
      description: 'Mechanical keyboard',
      price: 3500,
      category: 'Electronics',
      imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/beta.jpg',
      stock: 10,
      seller: salesB._id,
    });

    // Multi-seller paid order for Buyer 1
    const order1 = await stores.seedOrder({
      user: buyer1._id,
      items: [
        { product: prodA._id, seller: salesA._id, name: 'Alpha Headphones', quantity: 2, price: 2000 },
        { product: prodB._id, seller: salesB._id, name: 'Beta Keyboard', quantity: 1, price: 3500 },
      ],
      totalAmount: 7500,
      razorpayOrderId: 'order_1',
      razorpayPaymentId: 'pay_1',
      paymentStatus: 'paid',
      orderStatus: 'placed',
      createdAt: new Date('2026-05-01T10:00:00Z'),
    });

    // Single-seller failed order for Buyer 1 (must NOT count toward paid revenue)
    const order2 = await stores.seedOrder({
      user: buyer1._id,
      items: [
        { product: prodA._id, seller: salesA._id, name: 'Alpha Headphones', quantity: 1, price: 2000 },
      ],
      totalAmount: 2000,
      razorpayOrderId: 'order_2',
      razorpayPaymentId: 'pay_2',
      paymentStatus: 'failed',
      orderStatus: 'cancelled',
      createdAt: new Date('2026-05-02T10:00:00Z'),
    });

    // Paid order for Buyer 2 containing only Seller B
    const order3 = await stores.seedOrder({
      user: buyer2._id,
      items: [
        { product: prodB._id, seller: salesB._id, name: 'Beta Keyboard', quantity: 2, price: 3500 },
      ],
      totalAmount: 7000,
      razorpayOrderId: 'order_3',
      razorpayPaymentId: 'pay_3',
      paymentStatus: 'paid',
      orderStatus: 'delivered',
      createdAt: new Date('2026-05-03T10:00:00Z'),
    });

    return { admin, salesA, salesB, buyer1, buyer2, prodA, prodB, order1, order2, order3 };
  }

  test('user order history enforces isolation, pagination, ObjectId validation, and privacy', async () => {
    const { admin, buyer1, buyer2, order1, order3 } = await seedScenario();
    const token1 = await loginAs(buyer1);
    const token2 = await loginAs(buyer2);
    const adminToken = await loginAs(admin);

    // Unauthenticated rejected
    const unauth = await request('/api/orders/my-orders');
    assert.equal(unauth.status, 401);

    // Buyer 1 sees only their 2 orders, paginated
    const myPage1 = await request('/api/orders/my-orders?page=1&limit=1', {
      headers: { Authorization: `Bearer ${token1}` },
    });
    assert.equal(myPage1.status, 200);
    assert.equal(myPage1.body.count, 1);
    assert.equal(myPage1.body.data.pagination.total, 2);
    assert.equal(myPage1.body.data.pagination.totalPages, 2);
    assert.equal(myPage1.raw.includes('password'), false);

    // Owner can view own order details
    const ownDetail = await request(`/api/orders/${order1._id}`, {
      headers: { Authorization: `Bearer ${token1}` },
    });
    assert.equal(ownDetail.status, 200);
    assert.equal(ownDetail.body.data.order.items.length, 2);
    assert.equal(ownDetail.body.data.order.items[0].seller.name, 'Seller Alpha');

    // Buyer 2 cannot view Buyer 1's order (403)
    const crossUserDetail = await request(`/api/orders/${order1._id}`, {
      headers: { Authorization: `Bearer ${token2}` },
    });
    assert.equal(crossUserDetail.status, 403);

    // Admin can view any user's order details
    const adminDetail = await request(`/api/orders/${order3._id}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(adminDetail.status, 200);

    // Invalid ObjectId & missing order
    const badId = await request('/api/orders/not-valid-id', {
      headers: { Authorization: `Bearer ${token1}` },
    });
    assert.equal(badId.status, 400);

    const missingOrder = await request('/api/orders/507f1f77bcf86cd799439011', {
      headers: { Authorization: `Bearer ${token1}` },
    });
    assert.equal(missingOrder.status, 404);
  });

  test('admin endpoints enforce role checks, list/filter orders, update status, and aggregate paid revenue', async () => {
    const { admin, salesA, buyer1, order1 } = await seedScenario();
    const adminToken = await loginAs(admin);
    const salesToken = await loginAs(salesA);
    const userToken = await loginAs(buyer1);

    // Non-admins blocked with 403
    assert.equal(
      (await request('/api/admin/orders', { headers: { Authorization: `Bearer ${userToken}` } })).status,
      403
    );
    assert.equal(
      (await request('/api/admin/stats', { headers: { Authorization: `Bearer ${salesToken}` } })).status,
      403
    );

    // Admin orders list with status filter & pagination
    const placedOrders = await request('/api/admin/orders?status=placed&page=1&limit=10', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(placedOrders.status, 200);
    assert.equal(placedOrders.body.count, 1);
    assert.equal(placedOrders.body.data.orders[0].user.email, 'buyer1@shop.com');

    // Invalid status rejected
    const badStatus = await request(`/api/admin/orders/${order1._id}/status`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ orderStatus: 'lost_in_transit' }),
    });
    assert.equal(badStatus.status, 400);

    // Valid status update
    const patchRes = await request(`/api/admin/orders/${order1._id}/status`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ orderStatus: 'shipped' }),
    });
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.body.data.order.orderStatus, 'shipped');

    // Admin stats count only paid orders toward revenue (7500 + 7000 = 14500, ignoring failed 2000)
    const statsRes = await request('/api/admin/stats', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(statsRes.status, 200);
    assert.equal(statsRes.body.data.totalUsers, 5);
    assert.equal(statsRes.body.data.totalProducts, 2);
    assert.equal(statsRes.body.data.totalOrders, 3);
    assert.equal(statsRes.body.data.paidOrdersCount, 2);
    assert.equal(statsRes.body.data.totalRevenue, 14500);
    assert.equal(statsRes.body.data.pendingOrders, 0);
    assert.equal(statsRes.body.data.salesSummary.length, 2);
    assert.equal(statsRes.body.data.recentOrders.length, 3);
  });

  test('sales endpoints enforce seller-only access, item isolation, privacy, and seller revenue calculations', async () => {
    const { admin, salesA, buyer1 } = await seedScenario();
    const salesAToken = await loginAs(salesA);
    const adminToken = await loginAs(admin);
    const userToken = await loginAs(buyer1);

    // Non-sales blocked with 403
    assert.equal(
      (await request('/api/sales/orders', { headers: { Authorization: `Bearer ${userToken}` } })).status,
      403
    );
    assert.equal(
      (await request('/api/sales/stats', { headers: { Authorization: `Bearer ${adminToken}` } })).status,
      403
    );

    // Seller Alpha sees only orders containing Seller Alpha's items (order1 + order2, NOT order3)
    // and only Seller Alpha's items (never Seller Beta's keyboard or buyer's email)
    const salesOrdersRes = await request('/api/sales/orders', {
      headers: { Authorization: `Bearer ${salesAToken}` },
    });
    assert.equal(salesOrdersRes.status, 200);
    assert.equal(salesOrdersRes.body.count, 2);
    assert.equal(salesOrdersRes.raw.includes('Beta Keyboard'), false);
    assert.equal(salesOrdersRes.raw.includes('buyer1@shop.com'), false);

    const firstOrder = salesOrdersRes.body.data.orders.find((o) => o.paymentStatus === 'paid');
    assert.equal(firstOrder.items.length, 1);
    assert.equal(firstOrder.items[0].name, 'Alpha Headphones');
    assert.equal(firstOrder.sellerTotal, 4000);
    assert.equal(firstOrder.buyerName, 'Buyer One');

    // Seller Alpha stats: 1 owned product, 2 matching orders, 2 paid units, 4000 paid revenue (failed order2 excluded)
    const salesStatsRes = await request('/api/sales/stats', {
      headers: { Authorization: `Bearer ${salesAToken}` },
    });
    assert.equal(salesStatsRes.status, 200);
    assert.equal(salesStatsRes.body.data.totalProducts, 1);
    assert.equal(salesStatsRes.body.data.totalOrders, 2);
    assert.equal(salesStatsRes.body.data.totalUnitsSold, 2);
    assert.equal(salesStatsRes.body.data.totalRevenue, 4000);
    assert.equal(salesStatsRes.body.data.productSummary[0].name, 'Alpha Headphones');
  });
});
