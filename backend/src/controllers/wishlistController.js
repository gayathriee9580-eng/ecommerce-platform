import Product from '../models/Product.js';
import Wishlist from '../models/Wishlist.js';
import AppError from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { isValidObjectId } from '../utils/validators.js';

/**
 * Formats populated wishlist products, filtering out any deleted product references.
 * @param {object | null} wishlist
 * @returns {Array<object>}
 */
function extractPopulatedProducts(wishlist) {
  if (!wishlist || !Array.isArray(wishlist.products)) {
    return [];
  }
  return wishlist.products.filter((item) => item && typeof item === 'object' && item._id);
}

/**
 * Returns the authenticated user's wishlist with populated product details.
 */
export const getWishlist = asyncHandler(async (req, res) => {
  const wishlist = await Wishlist.findOne({ user: req.user._id }).populate('products');
  const products = extractPopulatedProducts(wishlist);

  res.status(200).json({
    success: true,
    count: products.length,
    data: {
      products,
    },
  });
});

/**
 * Adds a valid existing product to the authenticated user's wishlist.
 * Prevents duplicate entries.
 */
export const addToWishlist = asyncHandler(async (req, res) => {
  const { productId } = req.params;
  if (!isValidObjectId(productId)) {
    throw new AppError('Invalid product identifier.', 400);
  }

  const product = await Product.findById(productId);
  if (!product) {
    throw new AppError('Product not found.', 404);
  }

  let wishlist = await Wishlist.findOne({ user: req.user._id });
  if (!wishlist) {
    wishlist = new Wishlist({
      user: req.user._id,
      products: [product._id],
    });
  } else {
    const alreadyExists = wishlist.products.some(
      (id) => (id?._id ? id._id.toString() : id.toString()) === productId
    );
    if (alreadyExists) {
      throw new AppError('Product is already in your wishlist.', 409);
    }
    wishlist.products.push(product._id);
  }

  await wishlist.save();
  await wishlist.populate('products');
  const products = extractPopulatedProducts(wishlist);

  res.status(201).json({
    success: true,
    message: 'Product added to wishlist',
    count: products.length,
    data: {
      products,
    },
  });
});

/**
 * Removes a product from the authenticated user's wishlist.
 */
export const removeFromWishlist = asyncHandler(async (req, res) => {
  const { productId } = req.params;
  if (!isValidObjectId(productId)) {
    throw new AppError('Invalid product identifier.', 400);
  }

  const wishlist = await Wishlist.findOne({ user: req.user._id });
  if (!wishlist) {
    throw new AppError('Product not found in your wishlist.', 404);
  }

  const initialLength = wishlist.products.length;
  wishlist.products = wishlist.products.filter(
    (id) => (id?._id ? id._id.toString() : id.toString()) !== productId
  );

  if (wishlist.products.length === initialLength) {
    throw new AppError('Product not found in your wishlist.', 404);
  }

  await wishlist.save();
  await wishlist.populate('products');
  const products = extractPopulatedProducts(wishlist);

  res.status(200).json({
    success: true,
    message: 'Product removed from wishlist',
    count: products.length,
    data: {
      products,
    },
  });
});
