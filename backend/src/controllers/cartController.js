import Cart from '../models/Cart.js';
import Product from '../models/Product.js';
import AppError from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { isValidObjectId, validateCartInput } from '../utils/validators.js';

/**
 * Computes item subtotals and cart total strictly from database product prices.
 * @param {object | null} cart
 * @returns {{ items: Array<object>, totalItems: number, totalAmount: number }}
 */
function formatCartData(cart) {
  if (!cart || !Array.isArray(cart.products)) {
    return { items: [], totalItems: 0, totalAmount: 0 };
  }

  const items = [];
  let totalItems = 0;
  let totalAmount = 0;

  for (const entry of cart.products) {
    const product = entry?.product;
    if (!product || typeof product !== 'object' || !product._id) {
      continue;
    }

    const quantity = Number(entry.quantity);
    const unitPrice = Number(product.price);
    const itemTotal = Math.round(unitPrice * quantity * 100) / 100;

    items.push({
      product,
      quantity,
      itemTotal,
    });

    totalItems += quantity;
    totalAmount += itemTotal;
  }

  return {
    items,
    totalItems,
    totalAmount: Math.round(totalAmount * 100) / 100,
  };
}

/**
 * Returns the authenticated user's cart with server-calculated totals.
 */
export const getCart = asyncHandler(async (req, res) => {
  const cart = await Cart.findOne({ user: req.user._id }).populate('products.product');

  res.status(200).json({
    success: true,
    data: formatCartData(cart),
  });
});

/**
 * Adds a product to the authenticated user's cart or increases its quantity,
 * enforcing positive integer quantities and available product stock.
 */
export const addToCart = asyncHandler(async (req, res) => {
  const { productId, quantity } = validateCartInput(req.body, {
    requireProductId: true,
    defaultQuantity: 1,
  });

  const product = await Product.findById(productId);
  if (!product) {
    throw new AppError('Product not found.', 404);
  }

  if (product.stock <= 0) {
    throw new AppError('This product is currently out of stock.', 400);
  }

  let cart = await Cart.findOne({ user: req.user._id });
  if (!cart) {
    if (quantity > product.stock) {
      throw new AppError(`Only ${product.stock} unit(s) available in stock.`, 400);
    }
    cart = new Cart({
      user: req.user._id,
      products: [{ product: product._id, quantity }],
    });
  } else {
    const existingIndex = cart.products.findIndex(
      (item) => (item.product?._id ? item.product._id.toString() : item.product.toString()) === productId
    );

    if (existingIndex >= 0) {
      const nextQuantity = cart.products[existingIndex].quantity + quantity;
      if (nextQuantity > product.stock) {
        throw new AppError(`Only ${product.stock} unit(s) available in stock.`, 400);
      }
      cart.products[existingIndex].quantity = nextQuantity;
    } else {
      if (quantity > product.stock) {
        throw new AppError(`Only ${product.stock} unit(s) available in stock.`, 400);
      }
      cart.products.push({ product: product._id, quantity });
    }
  }

  await cart.save();
  await cart.populate('products.product');

  res.status(200).json({
    success: true,
    message: 'Cart updated successfully',
    data: formatCartData(cart),
  });
});

/**
 * Updates the quantity of an existing item in the authenticated user's cart.
 */
export const updateCartItemQuantity = asyncHandler(async (req, res) => {
  const { productId } = req.params;
  if (!isValidObjectId(productId)) {
    throw new AppError('Invalid product identifier.', 400);
  }

  const { quantity } = validateCartInput(req.body, { requireProductId: false });

  const product = await Product.findById(productId);
  if (!product) {
    throw new AppError('Product not found.', 404);
  }

  if (product.stock <= 0 || quantity > product.stock) {
    throw new AppError(
      product.stock <= 0
        ? 'This product is currently out of stock.'
        : `Only ${product.stock} unit(s) available in stock.`,
      400
    );
  }

  const cart = await Cart.findOne({ user: req.user._id });
  if (!cart) {
    throw new AppError('Cart item not found.', 404);
  }

  const itemIndex = cart.products.findIndex(
    (item) => (item.product?._id ? item.product._id.toString() : item.product.toString()) === productId
  );

  if (itemIndex === -1) {
    throw new AppError('Cart item not found.', 404);
  }

  cart.products[itemIndex].quantity = quantity;
  await cart.save();
  await cart.populate('products.product');

  res.status(200).json({
    success: true,
    message: 'Cart quantity updated',
    data: formatCartData(cart),
  });
});

/**
 * Removes a single product from the authenticated user's cart.
 */
export const removeFromCart = asyncHandler(async (req, res) => {
  const { productId } = req.params;
  if (!isValidObjectId(productId)) {
    throw new AppError('Invalid product identifier.', 400);
  }

  const cart = await Cart.findOne({ user: req.user._id });
  if (!cart) {
    throw new AppError('Cart item not found.', 404);
  }

  const initialLength = cart.products.length;
  cart.products = cart.products.filter(
    (item) => (item.product?._id ? item.product._id.toString() : item.product.toString()) !== productId
  );

  if (cart.products.length === initialLength) {
    throw new AppError('Cart item not found.', 404);
  }

  await cart.save();
  await cart.populate('products.product');

  res.status(200).json({
    success: true,
    message: 'Item removed from cart',
    data: formatCartData(cart),
  });
});

/**
 * Clears all items from the authenticated user's cart.
 */
export const clearCart = asyncHandler(async (req, res) => {
  const cart = await Cart.findOne({ user: req.user._id });
  if (cart && cart.products.length > 0) {
    cart.products = [];
    await cart.save();
  }

  res.status(200).json({
    success: true,
    message: 'Cart cleared successfully',
    data: {
      items: [],
      totalItems: 0,
      totalAmount: 0,
    },
  });
});
