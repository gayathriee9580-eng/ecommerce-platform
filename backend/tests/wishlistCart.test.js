import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import bcrypt from 'bcryptjs';

import User from '../src/models/User.js';
import Product from '../src/models/Product.js';
import Wishlist from '../src/models/Wishlist.js';
import Cart from '../src/models/Cart.js';
import { createApp } from '../src/app.js';

const TEST_JWT_SECRET = crypto.randomBytes(32).toString('hex');

/**
 * In-memory Mongoose-backed repository adapter for testing Wishlist and Cart
 * endpoints end-to-end without requiring an external MongoDB server.
 */
function createInMemoryStores() {
  const users = new Map();
  const products = new Map();
  const wishlists = new Map();
  const carts = new Map();

  const orig = {
    userFindOne: User.findOne,
    userFindById: User.findById,
    userCreate: User.create,
    productFindById: Product.findById,
    productCreate: Product.create,
    wishlistFindOne: Wishlist.findOne,
    wishlistSave: Wishlist.prototype.save,
    wishlistPopulate: Wishlist.prototype.populate,
    cartFindOne: Cart.findOne,
    cartSave: Cart.prototype.save,
    cartPopulate: Cart.prototype.populate,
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

  function populateWishlistDoc(doc) {
    if (!doc) return doc;
    const populated = doc.products
      .map((id) => {
        const key = id?._id ? id._id.toString() : String(id);
        return cloneProduct(products.get(key));
      })
      .filter(Boolean);
    doc.set('products', populated, { strict: false });
    return doc;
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

  Wishlist.prototype.save = async function saveWishlistInMemory() {
    const rawIds = this.products.map((p) => (p?._id ? p._id : p));
    const docToStore = new Wishlist({
      _id: this._id,
      user: this.user,
      products: rawIds,
      createdAt: this.createdAt || new Date(),
      updatedAt: new Date(),
    });
    await docToStore.validate();
    docToStore.isNew = false;
    wishlists.set(this.user.toString(), docToStore);
    this.isNew = false;
    return this;
  };

  Wishlist.prototype.populate = async function populateWishlistInMemory() {
    return populateWishlistDoc(this);
  };

  Wishlist.findOne = (query = {}) => {
    let shouldPopulate = false;
    const exec = async () => {
      const stored = wishlists.get(String(query.user));
      if (!stored) return null;
      const clone = new Wishlist({
        _id: stored._id,
        user: stored.user,
        products: [...stored.products],
        createdAt: stored.createdAt,
        updatedAt: stored.updatedAt,
      });
      clone.isNew = false;
      return shouldPopulate ? populateWishlistDoc(clone) : clone;
    };
    return {
      populate() {
        shouldPopulate = true;
        return this;
      },
      then: (res, rej) => exec().then(res, rej),
    };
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

  Cart.prototype.populate = async function populateCartInMemory() {
    return populateCartDoc(this);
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

  return {
    clear: () => {
      users.clear();
      products.clear();
      wishlists.clear();
      carts.clear();
    },
    seedUser: (data) => User.create(data),
    seedProduct: (data) => Product.create(data),
    restore: () => {
      User.findOne = orig.userFindOne;
      User.findById = orig.userFindById;
      User.create = orig.userCreate;
      Product.findById = orig.productFindById;
      Product.create = orig.productCreate;
      Wishlist.findOne = orig.wishlistFindOne;
      Wishlist.prototype.save = orig.wishlistSave;
      Wishlist.prototype.populate = orig.wishlistPopulate;
      Cart.findOne = orig.cartFindOne;
      Cart.prototype.save = orig.cartSave;
      Cart.prototype.populate = orig.cartPopulate;
    },
  };
}

describe('Wishlist & Shopping Cart API', () => {
  let stores;
  let server;
  let baseUrl;
  let originalJwtSecret;

  before(async () => {
    originalJwtSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = TEST_JWT_SECRET;
    process.env.JWT_EXPIRES_IN = '1h';

    stores = createInMemoryStores();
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
    return { status: res.status, body };
  }

  async function loginAs(user) {
    const res = await request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: user.email, password: 'Password123' }),
    });
    return res.body.data.token;
  }

  test('unauthenticated requests to wishlist and cart endpoints are rejected with 401', async () => {
    const endpoints = [
      ['GET', '/api/wishlist'],
      ['POST', '/api/wishlist/507f1f77bcf86cd799439011'],
      ['DELETE', '/api/wishlist/507f1f77bcf86cd799439011'],
      ['GET', '/api/cart'],
      ['POST', '/api/cart'],
      ['PATCH', '/api/cart/507f1f77bcf86cd799439011'],
      ['DELETE', '/api/cart/507f1f77bcf86cd799439011'],
      ['DELETE', '/api/cart'],
    ];

    for (const [method, path] of endpoints) {
      const res = await request(path, { method });
      assert.equal(res.status, 401, `Expected 401 for ${method} ${path}`);
    }
  });

  test('wishlist handles empty state, add/remove, duplicates, invalid/missing IDs, and user isolation', async () => {
    const seller = await stores.seedUser({
      name: 'Seller',
      email: 'seller@example.com',
      password: 'Password123',
      role: 'sales',
    });
    const userA = await stores.seedUser({
      name: 'Buyer A',
      email: 'buyera@example.com',
      password: 'Password123',
      role: 'user',
    });
    const userB = await stores.seedUser({
      name: 'Buyer B',
      email: 'buyerb@example.com',
      password: 'Password123',
      role: 'user',
    });

    const product = await stores.seedProduct({
      name: 'Smart Watch',
      description: 'Fitness and health tracking smartwatch',
      price: 2999,
      category: 'Electronics',
      imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/watch.jpg',
      stock: 10,
      seller: seller._id,
    });

    const tokenA = await loginAs(userA);
    const tokenB = await loginAs(userB);

    // Empty wishlist initially
    const emptyRes = await request('/api/wishlist', {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(emptyRes.status, 200);
    assert.equal(emptyRes.body.count, 0);
    assert.deepEqual(emptyRes.body.data.products, []);

    // Invalid ObjectId & missing product
    const badId = await request('/api/wishlist/bad-id', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(badId.status, 400);

    const missingProd = await request('/api/wishlist/507f1f77bcf86cd799439011', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(missingProd.status, 404);

    // Add product to User A wishlist
    const addRes = await request(`/api/wishlist/${product._id}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(addRes.status, 201);
    assert.equal(addRes.body.count, 1);
    assert.equal(addRes.body.data.products[0].name, 'Smart Watch');

    // Duplicate prevention
    const dupRes = await request(`/api/wishlist/${product._id}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(dupRes.status, 409);

    // User isolation: User B still has empty wishlist and cannot remove User A's item
    const userBWishlist = await request('/api/wishlist', {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    assert.equal(userBWishlist.body.count, 0);

    const userBDeleteAttempt = await request(`/api/wishlist/${product._id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    assert.equal(userBDeleteAttempt.status, 404);

    // Remove from User A wishlist
    const removeRes = await request(`/api/wishlist/${product._id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(removeRes.status, 200);
    assert.equal(removeRes.body.count, 0);
  });

  test('cart enforces stock limits, valid quantities, server-side pricing, isolation, removal, and clear', async () => {
    const seller = await stores.seedUser({
      name: 'Seller Two',
      email: 'seller2@example.com',
      password: 'Password123',
      role: 'sales',
    });
    const userA = await stores.seedUser({
      name: 'Cart User A',
      email: 'carta@example.com',
      password: 'Password123',
      role: 'user',
    });
    const userB = await stores.seedUser({
      name: 'Cart User B',
      email: 'cartb@example.com',
      password: 'Password123',
      role: 'user',
    });

    const laptop = await stores.seedProduct({
      name: 'Ultrabook 14',
      description: 'Lightweight developer laptop',
      price: 50000,
      category: 'Electronics',
      imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/laptop.jpg',
      stock: 3,
      seller: seller._id,
    });
    const outOfStockItem = await stores.seedProduct({
      name: 'Sold Out Speaker',
      description: 'Bluetooth speaker currently out of stock',
      price: 3500,
      category: 'Audio',
      imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/speaker.jpg',
      stock: 0,
      seller: seller._id,
    });

    const tokenA = await loginAs(userA);
    const tokenB = await loginAs(userB);

    // Empty cart initially
    const emptyCart = await request('/api/cart', {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(emptyCart.status, 200);
    assert.deepEqual(emptyCart.body.data, { items: [], totalItems: 0, totalAmount: 0 });

    // Invalid quantities rejected
    for (const badQty of [0, -1, 1.5, 'abc']) {
      const res = await request('/api/cart', {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA}` },
        body: JSON.stringify({ productId: laptop._id.toString(), quantity: badQty }),
      });
      assert.equal(res.status, 400, `Expected 400 for quantity=${badQty}`);
    }

    // Out-of-stock rejected
    const oosRes = await request('/api/cart', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ productId: outOfStockItem._id.toString(), quantity: 1 }),
    });
    assert.equal(oosRes.status, 400);

    // Server-side price calculation ignores spoofed price, totalAmount, and user fields
    const addRes = await request('/api/cart', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        productId: laptop._id.toString(),
        quantity: 2,
        price: 1,
        totalAmount: 1,
        user: userB._id.toString(),
      }),
    });
    assert.equal(addRes.status, 200);
    assert.equal(addRes.body.data.totalItems, 2);
    assert.equal(addRes.body.data.items[0].itemTotal, 100000);
    assert.equal(addRes.body.data.totalAmount, 100000);

    // Stock limit enforced when adding cumulatively (2 + 2 > 3)
    const exceedAdd = await request('/api/cart', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ productId: laptop._id.toString(), quantity: 2 }),
    });
    assert.equal(exceedAdd.status, 400);

    // PATCH quantity update within stock (3) succeeds; exceeding stock (4) rejected
    const patchOk = await request(`/api/cart/${laptop._id}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ quantity: 3 }),
    });
    assert.equal(patchOk.status, 200);
    assert.equal(patchOk.body.data.totalItems, 3);
    assert.equal(patchOk.body.data.totalAmount, 150000);

    const patchExceed = await request(`/api/cart/${laptop._id}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ quantity: 4 }),
    });
    assert.equal(patchExceed.status, 400);

    // User isolation: User B's cart is empty and cannot modify/delete User A's cart
    const userBCart = await request('/api/cart', {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    assert.equal(userBCart.body.data.totalItems, 0);

    const userBRemove = await request(`/api/cart/${laptop._id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    assert.equal(userBRemove.status, 404);

    // Remove item from User A cart
    const removeItem = await request(`/api/cart/${laptop._id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(removeItem.status, 200);
    assert.equal(removeItem.body.data.items.length, 0);

    // Add again and clear cart
    await request('/api/cart', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ productId: laptop._id.toString(), quantity: 1 }),
    });
    const clearRes = await request('/api/cart', {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(clearRes.status, 200);
    assert.deepEqual(clearRes.body.data, { items: [], totalItems: 0, totalAmount: 0 });
  });
});
