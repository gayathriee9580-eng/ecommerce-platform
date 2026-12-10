import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import bcrypt from 'bcryptjs';

import User from '../src/models/User.js';
import Product from '../src/models/Product.js';
import Cart from '../src/models/Cart.js';
import Order from '../src/models/Order.js';
import PaymentOrder from '../src/models/PaymentOrder.js';
import razorpayService from '../src/services/razorpayService.js';
import { createApp } from '../src/app.js';

const TEST_JWT_SECRET = crypto.randomBytes(32).toString('hex');
const TEST_RZP_KEY_ID = 'rzp_test_mockKeyId12345';
const TEST_RZP_KEY_SECRET = 'mock_razorpay_test_secret_67890';

/**
 * Generates a valid Razorpay HMAC SHA256 signature using the test secret.
 */
function signRazorpayPayload(orderId, paymentId, secret = TEST_RZP_KEY_SECRET) {
  return crypto
    .createHmac('sha256', secret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
}

/**
 * In-memory Mongoose-backed store adapter covering User, Product, Cart, PaymentOrder, and Order
 * for deterministic Razorpay payment integration testing.
 */
function createInMemoryPaymentStores() {
  const users = new Map();
  const products = new Map();
  const carts = new Map();
  const paymentOrders = new Map();
  const orders = new Map();

  const orig = {
    userFindOne: User.findOne,
    userFindById: User.findById,
    userCreate: User.create,
    productFindById: Product.findById,
    productFindOneAndUpdate: Product.findOneAndUpdate,
    productCreate: Product.create,
    cartFindOne: Cart.findOne,
    cartFindOneAndUpdate: Cart.findOneAndUpdate,
    cartSave: Cart.prototype.save,
    paymentOrderFindOne: PaymentOrder.findOne,
    paymentOrderCreate: PaymentOrder.create,
    paymentOrderUpdateMany: PaymentOrder.updateMany,
    paymentOrderFindOneAndUpdate: PaymentOrder.findOneAndUpdate,
    orderFindOne: Order.findOne,
    orderCreate: Order.create,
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

  function populateCartDoc(doc) {
    if (!doc) return doc;
    const populatedItems = doc.products
      .map((entry) => {
        const key = entry.product?._id
          ? entry.product._id.toString()
          : String(entry.product);
        const prod = cloneProduct(products.get(key));
        if (!prod) return null;
        return { product: prod, quantity: entry.quantity };
      })
      .filter(Boolean);
    doc.set('products', populatedItems, { strict: false });
    return doc;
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

  Product.findById = (id) => Promise.resolve(cloneProduct(products.get(String(id))));

  Product.create = async (data) => {
    const now = new Date();
    const doc = new Product({ ...data, createdAt: now, updatedAt: now });
    await doc.validate();
    doc.isNew = false;
    products.set(doc._id.toString(), doc);
    return cloneProduct(doc);
  };

  Product.findOneAndUpdate = async (filter = {}, update = {}) => {
    const doc = products.get(String(filter._id));
    if (!doc) return null;
    if (filter.stock?.$gte !== undefined && doc.stock < filter.stock.$gte) {
      return null;
    }
    if (update.$inc?.stock !== undefined) {
      doc.stock += update.$inc.stock;
      doc.updatedAt = new Date();
    }
    return cloneProduct(doc);
  };

  Cart.prototype.save = async function saveCartInMemory() {
    const rawItems = this.products.map((entry) => ({
      product: entry.product?._id ? entry.product._id : entry.product,
      quantity: entry.quantity,
    }));
    const docToStore = new Cart({
      _id: this._id,
      user: this.user,
      products: rawItems,
      createdAt: this.createdAt || new Date(),
      updatedAt: new Date(),
    });
    await docToStore.validate();
    docToStore.isNew = false;
    carts.set(this.user.toString(), docToStore);
    this.isNew = false;
    return this;
  };

  Cart.findOne = (query = {}) => {
    let shouldPopulate = false;
    const exec = async () => {
      const stored = carts.get(String(query.user));
      if (!stored) return null;
      const clone = new Cart({
        _id: stored._id,
        user: stored.user,
        products: stored.products.map((i) => ({ product: i.product, quantity: i.quantity })),
        createdAt: stored.createdAt,
        updatedAt: stored.updatedAt,
      });
      clone.isNew = false;
      return shouldPopulate ? populateCartDoc(clone) : clone;
    };
    return {
      populate() {
        shouldPopulate = true;
        return this;
      },
      then: (res, rej) => exec().then(res, rej),
    };
  };

  Cart.findOneAndUpdate = async (filter = {}, update = {}) => {
    const stored = carts.get(String(filter.user));
    if (!stored) return null;
    if (update.$set?.products !== undefined) {
      stored.products = update.$set.products;
      stored.updatedAt = new Date();
    }
    return stored;
  };

  function matchesPaymentOrder(doc, filter = {}) {
    if (filter._id && doc._id.toString() !== String(filter._id)) return false;
    if (filter.user && doc.user.toString() !== String(filter.user)) return false;
    if (filter.status && doc.status !== filter.status) return false;
    if (filter.razorpayOrderId && doc.razorpayOrderId !== filter.razorpayOrderId) return false;
    return true;
  }

  PaymentOrder.findOne = async (filter = {}) => {
    const matches = Array.from(paymentOrders.values()).filter((d) =>
      matchesPaymentOrder(d, filter)
    );
    if (matches.length === 0) return null;
    return matches[matches.length - 1];
  };

  PaymentOrder.create = async (data) => {
    const now = new Date();
    const doc = new PaymentOrder({ ...data, createdAt: now, updatedAt: now });
    await doc.validate();
    doc.isNew = false;
    paymentOrders.set(doc._id.toString(), doc);
    return doc;
  };

  PaymentOrder.updateMany = async (filter = {}, update = {}) => {
    let modifiedCount = 0;
    for (const doc of paymentOrders.values()) {
      if (matchesPaymentOrder(doc, filter) && update.$set) {
        Object.assign(doc, update.$set);
        doc.updatedAt = new Date();
        modifiedCount += 1;
      }
    }
    return { modifiedCount };
  };

  PaymentOrder.findOneAndUpdate = async (filter = {}, update = {}) => {
    for (const doc of paymentOrders.values()) {
      if (matchesPaymentOrder(doc, filter)) {
        if (update.$set) {
          Object.assign(doc, update.$set);
          doc.updatedAt = new Date();
        }
        return doc;
      }
    }
    return null;
  };

  Order.findOne = async (filter = {}) => {
    for (const doc of orders.values()) {
      if (filter.razorpayPaymentId && doc.razorpayPaymentId === filter.razorpayPaymentId) {
        return doc;
      }
      if (filter.razorpayOrderId && doc.razorpayOrderId === filter.razorpayOrderId) {
        return doc;
      }
    }
    return null;
  };

  Order.create = async (data) => {
    const now = new Date();
    const doc = new Order({ ...data, createdAt: now, updatedAt: now });
    await doc.validate();
    doc.isNew = false;
    orders.set(doc._id.toString(), doc);
    return doc;
  };

  return {
    clear: () => {
      users.clear();
      products.clear();
      carts.clear();
      paymentOrders.clear();
      orders.clear();
    },
    seedUser: (data) => User.create(data),
    seedProduct: (data) => Product.create(data),
    seedCart: async (userId, items) => {
      const cart = new Cart({ user: userId, products: items });
      await cart.save();
      return cart;
    },
    getProductRaw: (id) => products.get(String(id)),
    getCartRaw: (userId) => carts.get(String(userId)),
    getOrders: () => Array.from(orders.values()),
    getPaymentOrders: () => Array.from(paymentOrders.values()),
    restore: () => {
      User.findOne = orig.userFindOne;
      User.findById = orig.userFindById;
      User.create = orig.userCreate;
      Product.findById = orig.productFindById;
      Product.findOneAndUpdate = orig.productFindOneAndUpdate;
      Product.create = orig.productCreate;
      Cart.findOne = orig.cartFindOne;
      Cart.findOneAndUpdate = orig.cartFindOneAndUpdate;
      Cart.prototype.save = orig.cartSave;
      PaymentOrder.findOne = orig.paymentOrderFindOne;
      PaymentOrder.create = orig.paymentOrderCreate;
      PaymentOrder.updateMany = orig.paymentOrderUpdateMany;
      PaymentOrder.findOneAndUpdate = orig.paymentOrderFindOneAndUpdate;
      Order.findOne = orig.orderFindOne;
      Order.create = orig.orderCreate;
    },
  };
}

describe('Razorpay Test Mode Payment Integration API', () => {
  let stores;
  let server;
  let baseUrl;
  let origEnv;
  let origCreateOrder;
  let origFetchPayment;
  let orderCounter;

  before(async () => {
    origEnv = {
      JWT_SECRET: process.env.JWT_SECRET,
      RAZORPAY_KEY_ID: process.env.RAZORPAY_KEY_ID,
      RAZORPAY_KEY_SECRET: process.env.RAZORPAY_KEY_SECRET,
    };

    process.env.JWT_SECRET = TEST_JWT_SECRET;
    process.env.RAZORPAY_KEY_ID = TEST_RZP_KEY_ID;
    process.env.RAZORPAY_KEY_SECRET = TEST_RZP_KEY_SECRET;

    stores = createInMemoryPaymentStores();
    origCreateOrder = razorpayService.createOrder;
    origFetchPayment = razorpayService.fetchPayment;

    const app = createApp();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  beforeEach(() => {
    stores.clear();
    orderCounter = 0;
    process.env.RAZORPAY_KEY_ID = TEST_RZP_KEY_ID;
    process.env.RAZORPAY_KEY_SECRET = TEST_RZP_KEY_SECRET;

    razorpayService.createOrder = async ({ amountInPaise, currency }) => {
      orderCounter += 1;
      return {
        id: `order_mock_${orderCounter}`,
        amount: amountInPaise,
        currency,
        status: 'created',
        keyId: TEST_RZP_KEY_ID,
      };
    };

    razorpayService.fetchPayment = async (paymentId) => ({
      id: paymentId,
      order_id: 'order_mock_1',
      amount: 0,
      currency: 'INR',
      status: 'captured',
    });
  });

  after(async () => {
    razorpayService.createOrder = origCreateOrder;
    razorpayService.fetchPayment = origFetchPayment;
    stores.restore();

    for (const [key, val] of Object.entries(origEnv)) {
      if (val === undefined) delete process.env[key];
      else process.env[key] = val;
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
    return { status: res.status, body };
  }

  async function loginAs(user) {
    const res = await request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: user.email, password: 'Password123' }),
    });
    return res.body.data.token;
  }

  test('unauthenticated requests and missing/non-test Razorpay configuration are rejected', async () => {
    const unauthOrder = await request('/api/payments/razorpay/order', { method: 'POST' });
    assert.equal(unauthOrder.status, 401);

    const unauthVerify = await request('/api/payments/razorpay/verify', { method: 'POST' });
    assert.equal(unauthVerify.status, 401);

    const seller = await stores.seedUser({
      name: 'Seller',
      email: 'sellerrzp@example.com',
      password: 'Password123',
      role: 'sales',
    });
    const buyer = await stores.seedUser({
      name: 'Buyer',
      email: 'buyerrzp@example.com',
      password: 'Password123',
      role: 'user',
    });
    const prod = await stores.seedProduct({
      name: 'Desk Lamp',
      description: 'LED desk lamp',
      price: 500,
      category: 'Home',
      imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/lamp.jpg',
      stock: 5,
      seller: seller._id,
    });
    await stores.seedCart(buyer._id, [{ product: prod._id, quantity: 1 }]);
    const token = await loginAs(buyer);

    // Missing Razorpay config
    delete process.env.RAZORPAY_KEY_ID;
    const missingCfg = await request('/api/payments/razorpay/order', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(missingCfg.status, 500);

    // Live key rejected (test mode only)
    process.env.RAZORPAY_KEY_ID = 'rzp_live_forbidden';
    const liveCfg = await request('/api/payments/razorpay/order', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(liveCfg.status, 500);
  });

  test('empty cart, insufficient stock, server-side total calculation, and active order reuse work correctly', async () => {
    const seller = await stores.seedUser({
      name: 'Seller',
      email: 'seller2@example.com',
      password: 'Password123',
      role: 'sales',
    });
    const buyer = await stores.seedUser({
      name: 'Buyer',
      email: 'buyer2@example.com',
      password: 'Password123',
      role: 'user',
    });
    const token = await loginAs(buyer);

    // Empty cart rejected
    const emptyRes = await request('/api/payments/razorpay/order', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(emptyRes.status, 400);

    const item = await stores.seedProduct({
      name: 'Gaming Headset',
      description: 'Surround sound headset',
      price: 1250.5,
      category: 'Audio',
      imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/headset.jpg',
      stock: 2,
      seller: seller._id,
    });

    // Insufficient stock in cart
    await stores.seedCart(buyer._id, [{ product: item._id, quantity: 3 }]);
    const lowStockRes = await request('/api/payments/razorpay/order', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(lowStockRes.status, 400);

    // Valid cart: server ignores spoofed client amount/price and converts INR -> paise accurately
    await stores.seedCart(buyer._id, [{ product: item._id, quantity: 2 }]);
    const orderRes = await request('/api/payments/razorpay/order', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ amount: 1, totalAmount: 1, price: 1 }),
    });
    assert.equal(orderRes.status, 201);
    assert.equal(orderRes.body.data.razorpayOrderId, 'order_mock_1');
    assert.equal(orderRes.body.data.amount, 250100);
    assert.equal(orderRes.body.data.amountInInr, 2501);
    assert.equal(orderRes.body.data.currency, 'INR');
    assert.equal(orderRes.body.data.keyId, TEST_RZP_KEY_ID);

    // Reuses active order when cart has not changed
    const reuseRes = await request('/api/payments/razorpay/order', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(reuseRes.status, 200);
    assert.equal(reuseRes.body.data.reused, true);
    assert.equal(reuseRes.body.data.razorpayOrderId, 'order_mock_1');
  });

  test('verify rejects invalid signature, wrong user ownership, amount/currency mismatch, and failed payments without clearing cart or deducting stock', async () => {
    const seller = await stores.seedUser({
      name: 'Seller',
      email: 'seller3@example.com',
      password: 'Password123',
      role: 'sales',
    });
    const buyerA = await stores.seedUser({
      name: 'Buyer A',
      email: 'buyera3@example.com',
      password: 'Password123',
      role: 'user',
    });
    const buyerB = await stores.seedUser({
      name: 'Buyer B',
      email: 'buyerb3@example.com',
      password: 'Password123',
      role: 'user',
    });

    const item = await stores.seedProduct({
      name: 'USB Microphone',
      description: 'Condenser USB mic',
      price: 2000,
      category: 'Audio',
      imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/mic.jpg',
      stock: 5,
      seller: seller._id,
    });
    await stores.seedCart(buyerA._id, [{ product: item._id, quantity: 2 }]);

    const tokenA = await loginAs(buyerA);
    const tokenB = await loginAs(buyerB);

    const createRes = await request('/api/payments/razorpay/order', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    const rzpOrderId = createRes.body.data.razorpayOrderId;
    const paymentId = 'pay_mock_100';
    const validSignature = signRazorpayPayload(rzpOrderId, paymentId);

    // Invalid signature
    const badSigRes = await request('/api/payments/razorpay/verify', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        razorpay_order_id: rzpOrderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: 'invalid_signature_hex',
      }),
    });
    assert.equal(badSigRes.status, 400);

    // Wrong user ownership
    const wrongOwnerRes = await request('/api/payments/razorpay/verify', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenB}` },
      body: JSON.stringify({
        razorpay_order_id: rzpOrderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: validSignature,
      }),
    });
    assert.equal(wrongOwnerRes.status, 403);

    // Amount/currency mismatch from Razorpay API
    razorpayService.fetchPayment = async () => ({
      id: paymentId,
      order_id: rzpOrderId,
      amount: 100, // tampered / mismatched amount!
      currency: 'INR',
      status: 'captured',
    });
    const mismatchRes = await request('/api/payments/razorpay/verify', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        razorpay_order_id: rzpOrderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: validSignature,
      }),
    });
    assert.equal(mismatchRes.status, 400);
    assert.match(mismatchRes.body.message, /mismatch/i);

    // Failed payment reported by Razorpay API
    razorpayService.fetchPayment = async () => ({
      id: paymentId,
      order_id: rzpOrderId,
      amount: 400000,
      currency: 'INR',
      status: 'failed',
      error_description: 'Card declined',
    });
    const failedRes = await request('/api/payments/razorpay/verify', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        razorpay_order_id: rzpOrderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: validSignature,
      }),
    });
    assert.equal(failedRes.status, 400);

    // Cart, stock, and Order collection remain untouched
    assert.equal(stores.getOrders().length, 0);
    assert.equal(stores.getProductRaw(item._id).stock, 5);
    assert.equal(stores.getCartRaw(buyerA._id).products.length, 1);
  });

  test('valid payment verification creates paid Order snapshot, deducts stock exactly once, clears cart, and blocks replay', async () => {
    const seller = await stores.seedUser({
      name: 'Seller',
      email: 'seller4@example.com',
      password: 'Password123',
      role: 'sales',
    });
    const buyer = await stores.seedUser({
      name: 'Buyer',
      email: 'buyer4@example.com',
      password: 'Password123',
      role: 'user',
    });

    const item = await stores.seedProduct({
      name: 'Mechanical Keyboard',
      description: 'Hot-swappable 75% keyboard',
      price: 4500,
      category: 'Electronics',
      imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/kbd.jpg',
      stock: 5,
      seller: seller._id,
    });
    await stores.seedCart(buyer._id, [{ product: item._id, quantity: 2 }]);
    const token = await loginAs(buyer);

    const createRes = await request('/api/payments/razorpay/order', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    const rzpOrderId = createRes.body.data.razorpayOrderId;
    const paymentId = 'pay_mock_verified_1';
    const validSignature = signRazorpayPayload(rzpOrderId, paymentId);

    razorpayService.fetchPayment = async () => ({
      id: paymentId,
      order_id: rzpOrderId,
      amount: 900000,
      currency: 'INR',
      status: 'captured',
    });

    const verifyRes = await request('/api/payments/razorpay/verify', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        razorpay_order_id: rzpOrderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: validSignature,
      }),
    });

    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.body.data.order.totalAmount, 9000);
    assert.equal(verifyRes.body.data.order.paymentStatus, 'paid');
    assert.equal(verifyRes.body.data.order.items[0].price, 4500);
    assert.equal(verifyRes.body.data.order.items[0].seller, seller._id.toString());

    // Stock deducted once (5 -> 3) & cart cleared
    assert.equal(stores.getProductRaw(item._id).stock, 3);
    assert.equal(stores.getCartRaw(buyer._id).products.length, 0);

    // Duplicate verification (replay attack) rejected with 409 and stock NOT deducted again
    const replayRes = await request('/api/payments/razorpay/verify', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        razorpay_order_id: rzpOrderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: validSignature,
      }),
    });
    assert.equal(replayRes.status, 409);
    assert.equal(stores.getProductRaw(item._id).stock, 3);
    assert.equal(stores.getOrders().length, 1);
  });
});
