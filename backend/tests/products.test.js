import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import bcrypt from 'bcryptjs';

import User from '../src/models/User.js';
import Product from '../src/models/Product.js';
import { createApp } from '../src/app.js';
import cloudinaryService, {
  extractCloudinaryPublicId,
} from '../src/services/cloudinaryService.js';

const TEST_JWT_SECRET = crypto.randomBytes(32).toString('hex');

const VALID_JPEG_BUFFER = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
]);
const VALID_PNG_BUFFER = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const VALID_WEBP_BUFFER = Buffer.from('RIFF\x00\x00\x00\x00WEBP', 'binary');

/**
 * In-memory User + Product repository adapter backed by real Mongoose models
 * for deterministic HTTP integration testing without external MongoDB.
 */
function createInMemoryStores() {
  const users = new Map();
  const products = new Map();

  const origUser = {
    findOne: User.findOne,
    findById: User.findById,
    create: User.create,
  };

  const origProduct = {
    find: Product.find,
    findById: Product.findById,
    create: Product.create,
    countDocuments: Product.countDocuments,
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

  function cloneProduct(doc, populateSeller = false) {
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

    if (populateSeller) {
      const sellerDoc = users.get(doc.seller.toString());
      if (sellerDoc) {
        cloned.set(
          'seller',
          {
            _id: sellerDoc._id,
            name: sellerDoc.name,
            email: sellerDoc.email,
            role: sellerDoc.role,
          },
          { strict: false }
        );
      }
    }

    cloned.save = async function saveProduct() {
      await cloned.validate();
      doc.name = cloned.name;
      doc.description = cloned.description;
      doc.price = cloned.price;
      doc.category = cloned.category;
      doc.imageUrl = cloned.imageUrl;
      doc.stock = cloned.stock;
      doc.seller = cloned.seller;
      doc.updatedAt = new Date();
      cloned.updatedAt = doc.updatedAt;
      products.set(doc._id.toString(), doc);
      return cloned;
    };

    cloned.deleteOne = async function deleteProduct() {
      products.delete(doc._id.toString());
      return { deletedCount: 1 };
    };

    return cloned;
  }

  function matchesFilter(doc, filter = {}) {
    if (filter.seller && doc.seller.toString() !== String(filter.seller)) {
      return false;
    }

    if (filter.$or) {
      const anyMatch = filter.$or.some((clause) => {
        const [key, pattern] = Object.entries(clause)[0];
        return pattern instanceof RegExp ? pattern.test(String(doc[key] || '')) : false;
      });
      if (!anyMatch) return false;
    }

    if (filter.category instanceof RegExp && !filter.category.test(doc.category)) {
      return false;
    }

    if (filter.price) {
      if (filter.price.$gte !== undefined && doc.price < filter.price.$gte) return false;
      if (filter.price.$lte !== undefined && doc.price > filter.price.$lte) return false;
    }

    return true;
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

  Product.find = (filter = {}) => {
    let shouldPopulate = false;
    let sortSpec = null;
    let skipCount = 0;
    let limitCount = Infinity;

    const exec = async () => {
      let list = Array.from(products.values())
        .filter((doc) => matchesFilter(doc, filter))
        .map((doc) => cloneProduct(doc, shouldPopulate));

      if (sortSpec?.createdAt === -1) {
        list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      }

      if (skipCount > 0) {
        list = list.slice(skipCount);
      }
      if (Number.isFinite(limitCount)) {
        list = list.slice(0, limitCount);
      }

      return list;
    };

    const queryChain = {
      populate() {
        shouldPopulate = true;
        return queryChain;
      },
      sort(spec) {
        sortSpec = spec;
        return queryChain;
      },
      skip(n) {
        skipCount = n;
        return queryChain;
      },
      limit(n) {
        limitCount = n;
        return queryChain;
      },
      then: (res, rej) => exec().then(res, rej),
    };

    return queryChain;
  };

  Product.findById = (id) => {
    let shouldPopulate = false;
    const exec = async () => cloneProduct(products.get(String(id)), shouldPopulate);
    const queryChain = {
      populate() {
        shouldPopulate = true;
        return queryChain;
      },
      then: (res, rej) => exec().then(res, rej),
    };
    return queryChain;
  };

  Product.create = async (data) => {
    const now = new Date();
    const doc = new Product({ ...data, createdAt: now, updatedAt: now });
    await doc.validate();
    doc.isNew = false;
    products.set(doc._id.toString(), doc);
    return cloneProduct(doc, false);
  };

  Product.countDocuments = async (filter = {}) => {
    let count = 0;
    for (const doc of products.values()) {
      if (matchesFilter(doc, filter)) count += 1;
    }
    return count;
  };

  return {
    clear: () => {
      users.clear();
      products.clear();
    },
    seedUser: (data) => User.create(data),
    seedProduct: (data) => {
      const createdAt = data.createdAt || new Date();
      const doc = new Product({ ...data, createdAt, updatedAt: createdAt });
      doc.isNew = false;
      products.set(doc._id.toString(), doc);
      return cloneProduct(doc, false);
    },
    getProductCount: () => products.size,
    getProductRaw: (id) => products.get(String(id)),
    restore: () => {
      User.findOne = origUser.findOne;
      User.findById = origUser.findById;
      User.create = origUser.create;
      Product.find = origProduct.find;
      Product.findById = origProduct.findById;
      Product.create = origProduct.create;
      Product.countDocuments = origProduct.countDocuments;
    },
  };
}

describe('Product CRUD & Cloudinary Image Upload API', () => {
  let stores;
  let server;
  let baseUrl;
  let originalJwtSecret;
  let originalUpload;
  let originalDelete;
  let uploadedCounter;
  let deletedUrls;

  before(async () => {
    originalJwtSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = TEST_JWT_SECRET;
    process.env.JWT_EXPIRES_IN = '1h';

    stores = createInMemoryStores();

    originalUpload = cloudinaryService.uploadProductImage;
    originalDelete = cloudinaryService.deleteImageByUrl;

    const app = createApp();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  beforeEach(() => {
    stores.clear();
    uploadedCounter = 0;
    deletedUrls = [];

    cloudinaryService.uploadProductImage = async (buffer) => {
      assert.ok(Buffer.isBuffer(buffer));
      uploadedCounter += 1;
      const publicId = `ecommerce-platform/products/mock-img-${uploadedCounter}`;
      return {
        secureUrl: `https://res.cloudinary.com/demo/image/upload/v1710000000/${publicId}.jpg`,
        publicId,
      };
    };

    cloudinaryService.deleteImageByUrl = async (imageUrl) => {
      deletedUrls.push(imageUrl);
      return {
        deleted: true,
        publicId: extractCloudinaryPublicId(imageUrl),
      };
    };
  });

  after(async () => {
    cloudinaryService.uploadProductImage = originalUpload;
    cloudinaryService.deleteImageByUrl = originalDelete;
    stores.restore();

    if (originalJwtSecret === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = originalJwtSecret;
    }
    await new Promise((resolve) => server.close(resolve));
  });

  async function loginAs(user) {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: user.email, password: 'Password123' }),
    });
    const body = await res.json();
    return body.data.token;
  }

  function buildProductFormData(fields, fileOptions = null) {
    const form = new FormData();
    for (const [key, value] of Object.entries(fields)) {
      if (value !== undefined) {
        form.append(key, String(value));
      }
    }
    if (fileOptions) {
      const blob = new Blob([fileOptions.buffer], { type: fileOptions.mimeType });
      form.append('image', blob, fileOptions.filename);
    }
    return form;
  }

  test('1-6. Public listing, details, keyword search, category filter, price range, and pagination', async () => {
    const seller = await stores.seedUser({
      name: 'Seller One',
      email: 'seller1@example.com',
      password: 'Password123',
      role: 'sales',
    });

    const t1 = new Date('2026-01-01T10:00:00Z');
    const t2 = new Date('2026-01-02T10:00:00Z');
    const t3 = new Date('2026-01-03T10:00:00Z');
    const t4 = new Date('2026-01-04T10:00:00Z');

    const p1 = stores.seedProduct({
      name: 'Mechanical Keyboard',
      description: 'Tactile RGB wireless mechanical keyboard',
      price: 120,
      category: 'Electronics',
      imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/kbd.jpg',
      stock: 15,
      seller: seller._id,
      createdAt: t1,
    });
    stores.seedProduct({
      name: 'Running Shoes',
      description: 'Lightweight road running sneakers',
      price: 85,
      category: 'Footwear',
      imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/shoes.jpg',
      stock: 20,
      seller: seller._id,
      createdAt: t2,
    });
    stores.seedProduct({
      name: 'Gaming Mouse',
      description: 'Ergonomic wireless gaming mouse',
      price: 60,
      category: 'Electronics',
      imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/mouse.jpg',
      stock: 30,
      seller: seller._id,
      createdAt: t3,
    });
    const newest = stores.seedProduct({
      name: 'USB-C Monitor',
      description: '27-inch 4K IPS display for creators',
      price: 399,
      category: 'Electronics',
      imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/monitor.jpg',
      stock: 8,
      seller: seller._id,
      createdAt: t4,
    });

    // Public list sorted newest-first
    const listRes = await fetch(`${baseUrl}/api/products`);
    const listBody = await listRes.json();
    assert.equal(listRes.status, 200);
    assert.equal(listBody.count, 4);
    assert.equal(listBody.data.products[0]._id, newest._id.toString());

    // Public product details
    const detailRes = await fetch(`${baseUrl}/api/products/${p1._id}`);
    const detailBody = await detailRes.json();
    assert.equal(detailRes.status, 200);
    assert.equal(detailBody.data.product.name, 'Mechanical Keyboard');

    // Keyword search
    const searchRes = await fetch(`${baseUrl}/api/products?keyword=wireless`);
    const searchBody = await searchRes.json();
    assert.equal(searchRes.status, 200);
    assert.equal(searchBody.count, 2);

    // Category filter (case-insensitive)
    const catRes = await fetch(`${baseUrl}/api/products?category=footwear`);
    const catBody = await catRes.json();
    assert.equal(catRes.status, 200);
    assert.equal(catBody.count, 1);
    assert.equal(catBody.data.products[0].name, 'Running Shoes');

    // Price range filter
    const priceRes = await fetch(`${baseUrl}/api/products?category=Electronics&minPrice=50&maxPrice=150`);
    const priceBody = await priceRes.json();
    assert.equal(priceRes.status, 200);
    assert.equal(priceBody.count, 2);

    // Pagination
    const pageRes = await fetch(`${baseUrl}/api/products?page=2&limit=2`);
    const pageBody = await pageRes.json();
    assert.equal(pageRes.status, 200);
    assert.equal(pageBody.count, 2);
    assert.equal(pageBody.data.pagination.total, 4);
    assert.equal(pageBody.data.pagination.page, 2);
    assert.equal(pageBody.data.pagination.totalPages, 2);
  });

  test('7, 8, 9 & 19. Admin & sales create products with mocked Cloudinary; users & spoofed sellers are blocked', async () => {
    const admin = await stores.seedUser({
      name: 'Admin User',
      email: 'admin@example.com',
      password: 'Password123',
      role: 'admin',
    });
    const sales = await stores.seedUser({
      name: 'Sales User',
      email: 'sales@example.com',
      password: 'Password123',
      role: 'sales',
    });
    const customer = await stores.seedUser({
      name: 'Regular User',
      email: 'user@example.com',
      password: 'Password123',
      role: 'user',
    });

    const adminToken = await loginAs(admin);
    const salesToken = await loginAs(sales);
    const userToken = await loginAs(customer);

    // Admin creates product (PNG upload)
    const adminForm = buildProductFormData(
      {
        name: 'Admin Laptop',
        description: 'High performance workstation laptop',
        price: 1299.99,
        category: 'Electronics',
        stock: 10,
      },
      { buffer: VALID_PNG_BUFFER, mimeType: 'image/png', filename: 'laptop.png' }
    );
    const adminCreate = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: adminForm,
    });
    const adminBody = await adminCreate.json();
    assert.equal(adminCreate.status, 201);
    assert.equal(adminBody.data.product.seller, admin._id.toString());
    assert.match(adminBody.data.product.imageUrl, /^https:\/\/res\.cloudinary\.com\//);

    // Sales creates product (WebP upload); spoofed seller field in body is ignored
    const salesForm = buildProductFormData(
      {
        name: 'Sales Headphones',
        description: 'Noise cancelling wireless headphones',
        price: 199.5,
        category: 'Audio',
        stock: 14,
        seller: admin._id.toString(),
        imageUrl: 'https://evil.example.com/fake.jpg',
      },
      { buffer: VALID_WEBP_BUFFER, mimeType: 'image/webp', filename: 'headphones.webp' }
    );
    const salesCreate = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${salesToken}` },
      body: salesForm,
    });
    const salesBody = await salesCreate.json();
    assert.equal(salesCreate.status, 201);
    assert.equal(salesBody.data.product.seller, sales._id.toString());
    assert.match(salesBody.data.product.imageUrl, /^https:\/\/res\.cloudinary\.com\/.*mock-img-2\.jpg$/);

    // Customer role 'user' rejected with 403
    const userForm = buildProductFormData(
      {
        name: 'Blocked Item',
        description: 'Should not be created by customer',
        price: 25,
        category: 'Misc',
        stock: 5,
      },
      { buffer: VALID_JPEG_BUFFER, mimeType: 'image/jpeg', filename: 'item.jpg' }
    );
    const userCreate = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` },
      body: userForm,
    });
    assert.equal(userCreate.status, 403);
  });

  test('10-15 & 21. Ownership protection, admin override, and Cloudinary replacement/deletion cleanup', async () => {
    const admin = await stores.seedUser({
      name: 'Admin',
      email: 'admin2@example.com',
      password: 'Password123',
      role: 'admin',
    });
    const salesA = await stores.seedUser({
      name: 'Sales A',
      email: 'salesa@example.com',
      password: 'Password123',
      role: 'sales',
    });
    const salesB = await stores.seedUser({
      name: 'Sales B',
      email: 'salesb@example.com',
      password: 'Password123',
      role: 'sales',
    });

    const adminToken = await loginAs(admin);
    const salesAToken = await loginAs(salesA);
    const salesBToken = await loginAs(salesB);

    const oldUrlA = 'https://res.cloudinary.com/demo/image/upload/v1710000000/ecommerce-platform/products/old-a.jpg';
    const productA = stores.seedProduct({
      name: 'Seller A Watch',
      description: 'Classic analog wristwatch',
      price: 150,
      category: 'Accessories',
      imageUrl: oldUrlA,
      stock: 5,
      seller: salesA._id,
    });
    const productB = stores.seedProduct({
      name: 'Seller B Jacket',
      description: 'Waterproof winter jacket',
      price: 210,
      category: 'Apparel',
      imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1710000000/ecommerce-platform/products/old-b.jpg',
      stock: 8,
      seller: salesB._id,
    });

    // Sales A cannot update Seller B's product
    const forbiddenUpdate = await fetch(`${baseUrl}/api/products/${productB._id}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${salesAToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ price: 1 }),
    });
    assert.equal(forbiddenUpdate.status, 403);

    // Sales A cannot delete Seller B's product
    const forbiddenDelete = await fetch(`${baseUrl}/api/products/${productB._id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${salesAToken}` },
    });
    assert.equal(forbiddenDelete.status, 403);
    assert.ok(stores.getProductRaw(productB._id));

    // Sales A updates own product with new image & tries to spoof seller -> seller preserved & old image deleted
    const replaceForm = buildProductFormData(
      { price: 175, seller: salesB._id.toString() },
      { buffer: VALID_JPEG_BUFFER, mimeType: 'image/jpeg', filename: 'new-watch.jpg' }
    );
    const ownUpdate = await fetch(`${baseUrl}/api/products/${productA._id}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${salesAToken}` },
      body: replaceForm,
    });
    const ownUpdateBody = await ownUpdate.json();
    assert.equal(ownUpdate.status, 200);
    assert.equal(ownUpdateBody.data.product.price, 175);
    assert.equal(ownUpdateBody.data.product.seller, salesA._id.toString());
    assert.notEqual(ownUpdateBody.data.product.imageUrl, oldUrlA);
    assert.deepEqual(deletedUrls, [oldUrlA]);

    // Admin can update any product (Seller B's product)
    const adminUpdate = await fetch(`${baseUrl}/api/products/${productB._id}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ stock: 12 }),
    });
    const adminUpdateBody = await adminUpdate.json();
    assert.equal(adminUpdate.status, 200);
    assert.equal(adminUpdateBody.data.product.stock, 12);

    // Sales A deletes own product -> associated Cloudinary image deleted
    const replacedUrlA = ownUpdateBody.data.product.imageUrl;
    const ownDelete = await fetch(`${baseUrl}/api/products/${productA._id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${salesAToken}` },
    });
    assert.equal(ownDelete.status, 200);
    assert.equal(stores.getProductRaw(productA._id), undefined);
    assert.ok(deletedUrls.includes(replacedUrlA));

    // Admin deletes Seller B's product -> Cloudinary image deleted
    const adminDelete = await fetch(`${baseUrl}/api/products/${productB._id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(adminDelete.status, 200);
    assert.equal(stores.getProductCount(), 0);

    // Also verify extractCloudinaryPublicId helper directly
    assert.equal(
      extractCloudinaryPublicId(oldUrlA),
      'ecommerce-platform/products/old-a'
    );
    assert.equal(extractCloudinaryPublicId('https://example.com/photo.jpg'), null);
  });

  test('16, 17 & 18. Unauthorized access, invalid IDs, invalid product payloads, and file content/size validation', async () => {
    const sales = await stores.seedUser({
      name: 'Sales Validator',
      email: 'validator@example.com',
      password: 'Password123',
      role: 'sales',
    });
    const salesToken = await loginAs(sales);

    // Unauthorized request
    const unauth = await fetch(`${baseUrl}/api/products`, { method: 'POST' });
    assert.equal(unauth.status, 401);

    // Invalid product ID (400) & non-existent ID (404)
    const badId = await fetch(`${baseUrl}/api/products/not-an-object-id`);
    assert.equal(badId.status, 400);

    const missingId = await fetch(`${baseUrl}/api/products/507f1f77bcf86cd799439011`);
    assert.equal(missingId.status, 404);

    // Invalid price / stock / missing image
    const invalidDataForm = buildProductFormData(
      {
        name: 'Bad Price Item',
        description: 'Valid description text',
        price: 0,
        category: 'Tech',
        stock: -2,
      },
      { buffer: VALID_JPEG_BUFFER, mimeType: 'image/jpeg', filename: 'ok.jpg' }
    );
    const invalidDataRes = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${salesToken}` },
      body: invalidDataForm,
    });
    assert.equal(invalidDataRes.status, 400);

    // Missing image file on POST
    const noImageRes = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${salesToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: 'No Image Product',
        description: 'Should be rejected without image',
        price: 50,
        category: 'Tech',
        stock: 5,
      }),
    });
    assert.equal(noImageRes.status, 400);

    // Spoofed image content (text bytes with image/jpeg mime type)
    const spoofedForm = buildProductFormData(
      {
        name: 'Spoofed File Product',
        description: 'Valid description text',
        price: 50,
        category: 'Tech',
        stock: 5,
      },
      {
        buffer: Buffer.from('this is plain text masquerading as a jpeg'),
        mimeType: 'image/jpeg',
        filename: 'spoof.jpg',
      }
    );
    const spoofedRes = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${salesToken}` },
      body: spoofedForm,
    });
    assert.equal(spoofedRes.status, 400);

    // Unsupported MIME type
    const badMimeForm = buildProductFormData(
      {
        name: 'GIF Product',
        description: 'Valid description text',
        price: 50,
        category: 'Tech',
        stock: 5,
      },
      { buffer: Buffer.from('GIF89a123456'), mimeType: 'image/gif', filename: 'anim.gif' }
    );
    const badMimeRes = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${salesToken}` },
      body: badMimeForm,
    });
    assert.equal(badMimeRes.status, 400);

    // Oversized (> 5 MB) file
    const oversizedBuffer = Buffer.alloc(5 * 1024 * 1024 + 32, 0x00);
    VALID_JPEG_BUFFER.copy(oversizedBuffer);
    const oversizedForm = buildProductFormData(
      {
        name: 'Huge Image Product',
        description: 'Valid description text',
        price: 50,
        category: 'Tech',
        stock: 5,
      },
      { buffer: oversizedBuffer, mimeType: 'image/jpeg', filename: 'huge.jpg' }
    );
    const oversizedRes = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${salesToken}` },
      body: oversizedForm,
    });
    assert.equal(oversizedRes.status, 400);
    assert.equal(stores.getProductCount(), 0);
  });

  test('20. Cloudinary upload failure does not create incomplete products or corrupt existing products', async () => {
    const sales = await stores.seedUser({
      name: 'Sales Failure Tester',
      email: 'failtest@example.com',
      password: 'Password123',
      role: 'sales',
    });
    const salesToken = await loginAs(sales);

    const existingUrl = 'https://res.cloudinary.com/demo/image/upload/v1/ecommerce-platform/products/keep.jpg';
    const existing = stores.seedProduct({
      name: 'Existing Product',
      description: 'Must remain intact on failed upload',
      price: 99,
      category: 'Gadgets',
      imageUrl: existingUrl,
      stock: 4,
      seller: sales._id,
    });

    // Simulate Cloudinary outage
    cloudinaryService.uploadProductImage = async () => {
      throw new Error('Simulated Cloudinary outage');
    };

    const createForm = buildProductFormData(
      {
        name: 'Failed Upload Product',
        description: 'Should not persist in database',
        price: 45,
        category: 'Gadgets',
        stock: 3,
      },
      { buffer: VALID_JPEG_BUFFER, mimeType: 'image/jpeg', filename: 'fail.jpg' }
    );
    const createRes = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${salesToken}` },
      body: createForm,
    });
    assert.equal(createRes.status, 500);
    assert.equal(stores.getProductCount(), 1);

    // Failed image replacement during PATCH must leave existing product & image untouched
    const updateForm = buildProductFormData(
      { name: 'Should Not Update Name' },
      { buffer: VALID_JPEG_BUFFER, mimeType: 'image/jpeg', filename: 'fail-update.jpg' }
    );
    const updateRes = await fetch(`${baseUrl}/api/products/${existing._id}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${salesToken}` },
      body: updateForm,
    });
    assert.equal(updateRes.status, 500);
    const stored = stores.getProductRaw(existing._id);
    assert.equal(stored.name, 'Existing Product');
    assert.equal(stored.imageUrl, existingUrl);
    assert.equal(deletedUrls.length, 0);
  });

  test('22. Public listing supports ?seller= filtering and rejects invalid seller ObjectId', async () => {
    const sellerA = await stores.seedUser({
      name: 'Seller Alpha',
      email: 'selleralpha@example.com',
      password: 'Password123',
      role: 'sales',
    });
    const sellerB = await stores.seedUser({
      name: 'Seller Beta',
      email: 'sellerbeta@example.com',
      password: 'Password123',
      role: 'sales',
    });

    stores.seedProduct({
      name: 'Alpha Item',
      description: 'Owned by Seller Alpha',
      price: 120,
      category: 'Audio',
      imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/alpha.jpg',
      stock: 5,
      seller: sellerA._id,
    });
    stores.seedProduct({
      name: 'Beta Item',
      description: 'Owned by Seller Beta',
      price: 220,
      category: 'Audio',
      imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/beta.jpg',
      stock: 5,
      seller: sellerB._id,
    });

    const filteredRes = await fetch(`${baseUrl}/api/products?seller=${sellerA._id}`);
    const filteredBody = await filteredRes.json();
    assert.equal(filteredRes.status, 200);
    assert.equal(filteredBody.count, 1);
    assert.equal(filteredBody.data.products[0].name, 'Alpha Item');

    const invalidSellerRes = await fetch(`${baseUrl}/api/products?seller=not-an-id`);
    assert.equal(invalidSellerRes.status, 400);
  });
});
