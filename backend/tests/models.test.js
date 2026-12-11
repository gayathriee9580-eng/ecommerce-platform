import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

import User, { USER_ROLES } from '../src/models/User.js';
import Product from '../src/models/Product.js';
import Cart from '../src/models/Cart.js';
import Wishlist from '../src/models/Wishlist.js';
import Order, { ORDER_STATUSES, PAYMENT_STATUSES } from '../src/models/Order.js';
import * as modelsIndex from '../src/models/index.js';
import { getDatabaseStatus, sanitizeDatabaseError } from '../src/config/db.js';

const makeObjectId = () => new mongoose.Types.ObjectId();

async function getValidationError(doc) {
  try {
    await doc.validate();
    assert.fail('Expected Mongoose validation error');
  } catch (err) {
    assert.equal(err.name, 'ValidationError');
    return err;
  }
}

test('all Mongoose models can be imported individually and from index.js', () => {
  assert.equal(modelsIndex.User, User);
  assert.equal(modelsIndex.Product, Product);
  assert.equal(modelsIndex.Cart, Cart);
  assert.equal(modelsIndex.Wishlist, Wishlist);
  assert.equal(modelsIndex.Order, Order);
  assert.deepEqual(USER_ROLES, ['admin', 'sales', 'user']);
  assert.deepEqual(PAYMENT_STATUSES, ['pending', 'paid', 'failed', 'refunded']);
  assert.deepEqual(ORDER_STATUSES, ['placed', 'processing', 'shipped', 'delivered', 'cancelled']);
});

test('User schema validates required fields, email format, role enum, and unique email index', async () => {
  const validUser = new User({
    name: '  Alice Tester  ',
    email: '  Alice@Example.com  ',
    password: 'StrongPassword123',
    role: 'sales',
  });

  await validUser.validate();
  assert.equal(validUser.name, 'Alice Tester');
  assert.equal(validUser.email, 'alice@example.com');
  assert.equal(validUser.role, 'sales');

  // Verify unique email constraint & index configuration
  assert.equal(User.schema.path('email').options.unique, true);
  const emailIndex = User.schema.indexes().find(([fields]) => fields.email === 1);
  assert.ok(emailIndex, 'Expected email index on User schema');
  assert.equal(emailIndex[1].unique, true);

  // Verify password is excluded from default queries and JSON serialization
  assert.equal(User.schema.path('password').options.select, false);
  const serialized = validUser.toJSON();
  assert.equal('password' in serialized, false);

  // Verify comparePassword method works against hashed password
  const hash = await bcrypt.hash('StrongPassword123', 10);
  validUser.password = hash;
  assert.equal(await validUser.comparePassword('StrongPassword123'), true);
  assert.equal(await validUser.comparePassword('WrongPassword'), false);

  // Missing required fields
  const missingErr = await getValidationError(new User({}));
  assert.ok(missingErr.errors.name);
  assert.ok(missingErr.errors.email);
  assert.ok(missingErr.errors.password);

  // Invalid email, short password, invalid role
  const invalidErr = await getValidationError(
    new User({
      name: 'A',
      email: 'not-an-email',
      password: '123',
      role: 'superadmin',
    })
  );
  assert.ok(invalidErr.errors.name);
  assert.ok(invalidErr.errors.email);
  assert.ok(invalidErr.errors.password);
  assert.ok(invalidErr.errors.role);
});

test('Product schema validates required fields, price, stock integer, URL, and seller reference', async () => {
  const sellerId = makeObjectId();
  const validProduct = new Product({
    name: 'Wireless Headphones',
    description: 'Studio quality wireless over-ear headphones',
    price: 149.99,
    category: 'Electronics',
    imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/headphones.jpg',
    stock: 25,
    seller: sellerId,
  });

  await validProduct.validate();
  assert.equal(validProduct.seller.toString(), sellerId.toString());

  // Missing required fields
  const missingErr = await getValidationError(new Product({}));
  assert.ok(missingErr.errors.name);
  assert.ok(missingErr.errors.description);
  assert.ok(missingErr.errors.price);
  assert.ok(missingErr.errors.category);
  assert.ok(missingErr.errors.imageUrl);
  assert.ok(missingErr.errors.seller);

  // Invalid values
  const invalidErr = await getValidationError(
    new Product({
      name: 'Test Item',
      description: 'Valid description text',
      price: -10,
      category: 'Tech',
      imageUrl: '/uploads/local.png',
      stock: 2.5,
      seller: sellerId,
    })
  );
  assert.ok(invalidErr.errors.price);
  assert.ok(invalidErr.errors.imageUrl);
  assert.ok(invalidErr.errors.stock);

  // Negative stock
  const negativeStockErr = await getValidationError(
    new Product({
      name: 'Test Item',
      description: 'Valid description text',
      price: 19.99,
      category: 'Tech',
      imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/item.jpg',
      stock: -1,
      seller: sellerId,
    })
  );
  assert.ok(negativeStockErr.errors.stock);

  const productIndexes = Product.schema.indexes().map(([fields]) => fields);
  assert.ok(productIndexes.some((f) => f.seller === 1));
  assert.ok(productIndexes.some((f) => f.category === 1 && f.price === 1));
  assert.ok(productIndexes.some((f) => f.name === 'text' && f.description === 'text'));
});

test('Cart schema enforces positive integer quantities, required refs, and no duplicate products', async () => {
  const userId = makeObjectId();
  const productId = makeObjectId();

  const validCart = new Cart({
    user: userId,
    products: [{ product: productId, quantity: 3 }],
  });
  await validCart.validate();
  assert.equal(Cart.schema.path('user').options.unique, true);

  // Reject zero, negative, and fractional quantities
  for (const badQty of [0, -1, 1.5]) {
    const err = await getValidationError(
      new Cart({
        user: userId,
        products: [{ product: productId, quantity: badQty }],
      })
    );
    assert.ok(err.errors['products.0.quantity'], `Expected validation error for quantity=${badQty}`);
  }

  // Reject duplicate product entries in the same cart
  const dupErr = await getValidationError(
    new Cart({
      user: userId,
      products: [
        { product: productId, quantity: 1 },
        { product: productId, quantity: 2 },
      ],
    })
  );
  assert.ok(dupErr.errors.products);
});

test('Wishlist schema enforces user ref and prevents duplicate product entries', async () => {
  const userId = makeObjectId();
  const productA = makeObjectId();
  const productB = makeObjectId();

  const validWishlist = new Wishlist({
    user: userId,
    products: [productA, productB],
  });
  await validWishlist.validate();
  assert.equal(Wishlist.schema.path('user').options.unique, true);

  const dupErr = await getValidationError(
    new Wishlist({
      user: userId,
      products: [productA, productA],
    })
  );
  assert.ok(dupErr.errors.products);
  assert.match(dupErr.errors.products.message, /duplicate/i);

  const missingUserErr = await getValidationError(new Wishlist({ products: [productA] }));
  assert.ok(missingUserErr.errors.user);
});

test('Order schema enforces item snapshots, Razorpay IDs, valid statuses, and unique payment indexes', async () => {
  const userId = makeObjectId();
  const sellerId = makeObjectId();
  const productId = makeObjectId();

  const validOrder = new Order({
    user: userId,
    items: [
      {
        product: productId,
        seller: sellerId,
        name: 'Wireless Headphones',
        quantity: 2,
        price: 149.99,
      },
    ],
    totalAmount: 299.98,
    razorpayOrderId: 'order_Test123456',
    razorpayPaymentId: 'pay_Test123456',
    paymentStatus: 'paid',
    orderStatus: 'placed',
  });

  await validOrder.validate();
  assert.equal(Order.schema.path('razorpayOrderId').options.unique, true);
  assert.equal(Order.schema.path('razorpayPaymentId').options.unique, true);

  // Missing required fields & empty items
  const missingErr = await getValidationError(new Order({ items: [] }));
  assert.ok(missingErr.errors.user);
  assert.ok(missingErr.errors.items);
  assert.ok(missingErr.errors.totalAmount);
  assert.ok(missingErr.errors.razorpayOrderId);
  assert.ok(missingErr.errors.razorpayPaymentId);

  // Invalid item quantity, price, and status enums
  const invalidErr = await getValidationError(
    new Order({
      user: userId,
      items: [
        {
          product: productId,
          seller: sellerId,
          quantity: 0,
          price: 0,
        },
      ],
      totalAmount: -5,
      razorpayOrderId: 'order_Test999',
      razorpayPaymentId: 'pay_Test999',
      paymentStatus: 'unknown',
      orderStatus: 'lost',
    })
  );
  assert.ok(invalidErr.errors['items.0.quantity']);
  assert.ok(invalidErr.errors['items.0.price']);
  assert.ok(invalidErr.errors.totalAmount);
  assert.ok(invalidErr.errors.paymentStatus);
  assert.ok(invalidErr.errors.orderStatus);

  const orderIndexes = Order.schema.indexes().map(([fields]) => fields);
  assert.ok(orderIndexes.some((f) => f.user === 1 && f.createdAt === -1));
  assert.ok(orderIndexes.some((f) => f['items.seller'] === 1 && f.createdAt === -1));
});

test('database helpers redact embedded credentials and report unconfigured status cleanly', () => {
  const redacted = sanitizeDatabaseError(
    new Error('Failed to connect to mongodb+srv://dbuser:SuperSecretPass@cluster0.example.mongodb.net/shop')
  );
  assert.equal(redacted.includes('SuperSecretPass'), false);
  assert.equal(redacted.includes('dbuser'), false);
  assert.match(redacted, /mongodb\+srv:\/\/\*\*\*:\*\*\*@cluster0\.example\.mongodb\.net/);

  const originalMongoUri = process.env.MONGO_URI;
  delete process.env.MONGO_URI;
  try {
    const status = getDatabaseStatus();
    assert.equal(status.status, 'not_configured');
  } finally {
    if (originalMongoUri === undefined) {
      delete process.env.MONGO_URI;
    } else {
      process.env.MONGO_URI = originalMongoUri;
    }
  }
});
