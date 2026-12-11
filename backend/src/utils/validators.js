import mongoose from 'mongoose';
import { ORDER_STATUSES, PAYMENT_STATUSES } from '../models/Order.js';
import { USER_ROLES } from '../models/User.js';
import AppError from './AppError.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Checks whether a value is a valid MongoDB ObjectId string.
 * @param {string} id
 * @returns {boolean}
 */
export function isValidObjectId(id) {
  return typeof id === 'string' && mongoose.Types.ObjectId.isValid(id);
}

/**
 * Escapes special RegExp characters in user-supplied search strings.
 * @param {string} value
 * @returns {string}
 */
export function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Extracts and validates registration input. Ignores any role or extra fields.
 * @param {Record<string, unknown>} body
 * @returns {{ name: string, email: string, password: string }}
 */
export function validateRegisterInput(body) {
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body?.password === 'string' ? body.password : '';

  if (name.length < 2 || name.length > 80) {
    throw new AppError('Name must be between 2 and 80 characters.', 400);
  }
  if (!EMAIL_REGEX.test(email)) {
    throw new AppError('Please provide a valid email address.', 400);
  }
  if (password.length < 6 || password.length > 128) {
    throw new AppError('Password must be between 6 and 128 characters.', 400);
  }

  return { name, email, password };
}

/**
 * Extracts and validates login credentials.
 * @param {Record<string, unknown>} body
 * @returns {{ email: string, password: string }}
 */
export function validateLoginInput(body) {
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body?.password === 'string' ? body.password : '';

  if (!EMAIL_REGEX.test(email) || !password) {
    throw new AppError('Valid email and password are required.', 400);
  }

  return { email, password };
}

/**
 * Extracts and validates a role assignment payload.
 * @param {Record<string, unknown>} body
 * @returns {string}
 */
export function validateRoleInput(body) {
  const role = typeof body?.role === 'string' ? body.role.trim().toLowerCase() : '';

  if (!USER_ROLES.includes(role)) {
    throw new AppError(`Role must be one of: ${USER_ROLES.join(', ')}.`, 400);
  }

  return role;
}

/**
 * Parses and validates a product price (> 0).
 * @param {unknown} rawPrice
 * @returns {number}
 */
function parseValidPrice(rawPrice) {
  if (rawPrice === undefined || rawPrice === null || String(rawPrice).trim() === '') {
    throw new AppError('Product price is required and must be greater than zero.', 400);
  }
  const price = Number(rawPrice);
  if (!Number.isFinite(price) || price <= 0) {
    throw new AppError('Product price must be a valid number greater than zero.', 400);
  }
  return Math.round(price * 100) / 100;
}

/**
 * Parses and validates a product stock count (non-negative integer).
 * @param {unknown} rawStock
 * @returns {number}
 */
function parseValidStock(rawStock) {
  if (rawStock === undefined || rawStock === null || String(rawStock).trim() === '') {
    throw new AppError('Product stock must be a non-negative integer.', 400);
  }
  const stock = Number(rawStock);
  if (!Number.isInteger(stock) || stock < 0) {
    throw new AppError('Product stock must be a non-negative whole integer.', 400);
  }
  return stock;
}

/**
 * Extracts and validates product creation fields. Ignores seller/imageUrl/extra fields.
 * @param {Record<string, unknown>} body
 * @returns {{ name: string, description: string, price: number, category: string, stock: number }}
 */
export function validateCreateProductInput(body) {
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  const description = typeof body?.description === 'string' ? body.description.trim() : '';
  const category = typeof body?.category === 'string' ? body.category.trim() : '';

  if (name.length < 2 || name.length > 140) {
    throw new AppError('Product name must be between 2 and 140 characters.', 400);
  }
  if (description.length < 5 || description.length > 4000) {
    throw new AppError('Product description must be between 5 and 4000 characters.', 400);
  }
  if (category.length < 2 || category.length > 60) {
    throw new AppError('Product category must be between 2 and 60 characters.', 400);
  }

  const price = parseValidPrice(body?.price);
  const stock =
    body?.stock === undefined || String(body.stock).trim() === ''
      ? 0
      : parseValidStock(body.stock);

  return { name, description, price, category, stock };
}

/**
 * Extracts and validates partial product update fields. Ignores seller/ownership fields.
 * @param {Record<string, unknown>} body
 * @returns {Record<string, unknown>}
 */
export function validateUpdateProductInput(body) {
  const updates = {};

  if (body?.name !== undefined) {
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (name.length < 2 || name.length > 140) {
      throw new AppError('Product name must be between 2 and 140 characters.', 400);
    }
    updates.name = name;
  }

  if (body?.description !== undefined) {
    const description = typeof body.description === 'string' ? body.description.trim() : '';
    if (description.length < 5 || description.length > 4000) {
      throw new AppError('Product description must be between 5 and 4000 characters.', 400);
    }
    updates.description = description;
  }

  if (body?.category !== undefined) {
    const category = typeof body.category === 'string' ? body.category.trim() : '';
    if (category.length < 2 || category.length > 60) {
      throw new AppError('Product category must be between 2 and 60 characters.', 400);
    }
    updates.category = category;
  }

  if (body?.price !== undefined) {
    updates.price = parseValidPrice(body.price);
  }

  if (body?.stock !== undefined) {
    updates.stock = parseValidStock(body.stock);
  }

  return updates;
}

/**
 * Validates and parses query parameters for product listing.
 * @param {Record<string, unknown>} query
 * @returns {{ keyword: string, category: string, minPrice: number | undefined, maxPrice: number | undefined, page: number, limit: number }}
 */
export function validateProductQuery(query) {
  const rawKeyword = query?.keyword ?? query?.search;
  const keyword = typeof rawKeyword === 'string' ? rawKeyword.trim() : '';
  const category = typeof query?.category === 'string' ? query.category.trim() : '';

  let minPrice;
  if (query?.minPrice !== undefined && String(query.minPrice).trim() !== '') {
    minPrice = Number(query.minPrice);
    if (!Number.isFinite(minPrice) || minPrice < 0) {
      throw new AppError('minPrice must be a non-negative number.', 400);
    }
  }

  let maxPrice;
  if (query?.maxPrice !== undefined && String(query.maxPrice).trim() !== '') {
    maxPrice = Number(query.maxPrice);
    if (!Number.isFinite(maxPrice) || maxPrice < 0) {
      throw new AppError('maxPrice must be a non-negative number.', 400);
    }
  }

  if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
    throw new AppError('minPrice cannot be greater than maxPrice.', 400);
  }

  const page = query?.page !== undefined ? Number(query.page) : 1;
  if (!Number.isInteger(page) || page < 1) {
    throw new AppError('page must be a positive integer.', 400);
  }

  const limit = query?.limit !== undefined ? Number(query.limit) : 12;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new AppError('limit must be an integer between 1 and 100.', 400);
  }

  let seller = '';
  if (query?.seller !== undefined && String(query.seller).trim() !== '') {
    seller = String(query.seller).trim();
    if (!isValidObjectId(seller)) {
      throw new AppError('seller filter must be a valid user identifier.', 400);
    }
  }

  return { keyword, category, minPrice, maxPrice, page, limit, seller };
}

/**
 * Extracts and validates cart add/update input.
 * Ignores any client-supplied user IDs or prices.
 * @param {Record<string, unknown>} body
 * @param {{ requireProductId?: boolean, defaultQuantity?: number }} [options]
 * @returns {{ productId?: string, quantity: number }}
 */
export function validateCartInput(body, options = {}) {
  const { requireProductId = false, defaultQuantity } = options;
  const result = {};

  if (requireProductId) {
    const productId = typeof body?.productId === 'string' ? body.productId.trim() : '';
    if (!isValidObjectId(productId)) {
      throw new AppError('Valid productId is required.', 400);
    }
    result.productId = productId;
  }

  const rawQty = body?.quantity;
  if (rawQty === undefined && defaultQuantity !== undefined) {
    result.quantity = defaultQuantity;
    return result;
  }

  if (rawQty === undefined || rawQty === null || String(rawQty).trim() === '') {
    throw new AppError('Quantity is required and must be a positive integer.', 400);
  }

  const quantity = Number(rawQty);
  if (!Number.isInteger(quantity) || quantity < 1) {
    throw new AppError('Quantity must be a positive whole integer.', 400);
  }

  result.quantity = quantity;
  return result;
}

/**
 * Extracts and validates Razorpay payment verification payload.
 * @param {Record<string, unknown>} body
 * @returns {{ razorpayOrderId: string, razorpayPaymentId: string, razorpaySignature: string }}
 */
export function validateRazorpayVerifyInput(body) {
  const rawOrderId = body?.razorpay_order_id ?? body?.razorpayOrderId;
  const rawPaymentId = body?.razorpay_payment_id ?? body?.razorpayPaymentId;
  const rawSignature = body?.razorpay_signature ?? body?.razorpaySignature;

  const razorpayOrderId = typeof rawOrderId === 'string' ? rawOrderId.trim() : '';
  const razorpayPaymentId = typeof rawPaymentId === 'string' ? rawPaymentId.trim() : '';
  const razorpaySignature = typeof rawSignature === 'string' ? rawSignature.trim() : '';

  if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
    throw new AppError(
      'razorpay_order_id, razorpay_payment_id, and razorpay_signature are required.',
      400
    );
  }

  return { razorpayOrderId, razorpayPaymentId, razorpaySignature };
}

/**
 * Validates pagination query parameters (page and limit).
 * @param {Record<string, unknown>} query
 * @returns {{ page: number, limit: number }}
 */
export function validatePaginationQuery(query) {
  const page = query?.page !== undefined ? Number(query.page) : 1;
  if (!Number.isInteger(page) || page < 1) {
    throw new AppError('page must be a positive integer.', 400);
  }

  const limit = query?.limit !== undefined ? Number(query.limit) : 10;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new AppError('limit must be an integer between 1 and 100.', 400);
  }

  return { page, limit };
}

/**
 * Validates order status update payload against ORDER_STATUSES.
 * @param {Record<string, unknown>} body
 * @returns {string}
 */
export function validateOrderStatusInput(body) {
  const rawStatus = body?.orderStatus ?? body?.status;
  const orderStatus = typeof rawStatus === 'string' ? rawStatus.trim().toLowerCase() : '';

  if (!ORDER_STATUSES.includes(orderStatus)) {
    throw new AppError(`orderStatus must be one of: ${ORDER_STATUSES.join(', ')}.`, 400);
  }

  return orderStatus;
}

/**
 * Validates optional orderStatus and paymentStatus query filters.
 * @param {Record<string, unknown>} query
 * @returns {{ page: number, limit: number, orderStatus: string, paymentStatus: string }}
 */
export function validateOrderListQuery(query) {
  const { page, limit } = validatePaginationQuery(query);
  const rawOrderStatus = query?.status ?? query?.orderStatus;
  const orderStatus =
    typeof rawOrderStatus === 'string' ? rawOrderStatus.trim().toLowerCase() : '';
  const paymentStatus =
    typeof query?.paymentStatus === 'string' ? query.paymentStatus.trim().toLowerCase() : '';

  if (orderStatus && !ORDER_STATUSES.includes(orderStatus)) {
    throw new AppError(`Invalid order status filter. Allowed: ${ORDER_STATUSES.join(', ')}.`, 400);
  }

  if (paymentStatus && !PAYMENT_STATUSES.includes(paymentStatus)) {
    throw new AppError(
      `Invalid payment status filter. Allowed: ${PAYMENT_STATUSES.join(', ')}.`,
      400
    );
  }

  return { page, limit, orderStatus, paymentStatus };
}

/**
 * Returns a sanitized public representation of a user without password hash.
 * @param {object} user
 * @returns {{ _id: unknown, name: string, email: string, role: string, createdAt?: unknown, updatedAt?: unknown }}
 */
export function formatSafeUser(user) {
  return {
    _id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}
