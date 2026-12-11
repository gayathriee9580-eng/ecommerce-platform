import Product from '../models/Product.js';
import cloudinaryService from '../services/cloudinaryService.js';
import AppError from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  escapeRegex,
  isValidObjectId,
  validateCreateProductInput,
  validateProductQuery,
  validateUpdateProductInput,
} from '../utils/validators.js';

/**
 * Verifies whether the authenticated user can mutate the given product.
 * Admins can manage all products; sales users can manage only their own products.
 * @param {object} product
 * @param {object} user
 */
function assertProductOwnership(product, user) {
  if (user.role === 'admin') {
    return;
  }

  const sellerId = product.seller?._id ? product.seller._id.toString() : product.seller.toString();
  if (sellerId !== user._id.toString()) {
    throw new AppError('Access denied. You can only manage your own products.', 403);
  }
}

/**
 * Lists products with keyword search, category filter, price range filter,
 * pagination, and newest-first sorting.
 */
export const getProducts = asyncHandler(async (req, res) => {
  const { keyword, category, minPrice, maxPrice, page, limit, seller } = validateProductQuery(
    req.query
  );

  const filter = {};

  if (seller) {
    filter.seller = seller;
  }

  if (keyword) {
    const regex = new RegExp(escapeRegex(keyword), 'i');
    filter.$or = [{ name: regex }, { description: regex }, { category: regex }];
  }

  if (category) {
    filter.category = new RegExp(`^${escapeRegex(category)}$`, 'i');
  }

  if (minPrice !== undefined || maxPrice !== undefined) {
    filter.price = {
      ...(minPrice !== undefined && { $gte: minPrice }),
      ...(maxPrice !== undefined && { $lte: maxPrice }),
    };
  }

  const skip = (page - 1) * limit;

  const [products, total] = await Promise.all([
    Product.find(filter)
      .populate('seller', 'name email role')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Product.countDocuments(filter),
  ]);

  res.status(200).json({
    success: true,
    count: products.length,
    data: {
      products,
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
 * Fetches a single product by ID.
 */
export const getProductById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!isValidObjectId(id)) {
    throw new AppError('Invalid product identifier.', 400);
  }

  const product = await Product.findById(id).populate('seller', 'name email role');
  if (!product) {
    throw new AppError('Product not found.', 404);
  }

  res.status(200).json({
    success: true,
    data: {
      product,
    },
  });
});

/**
 * Creates a new product with Cloudinary image upload.
 * Always derives seller from req.user._id.
 */
export const createProduct = asyncHandler(async (req, res) => {
  const productData = validateCreateProductInput(req.body);

  if (!req.file) {
    throw new AppError('Product image file is required.', 400);
  }

  const uploadResult = await cloudinaryService.uploadProductImage(req.file.buffer);

  try {
    const product = await Product.create({
      ...productData,
      imageUrl: uploadResult.secureUrl,
      seller: req.user._id,
    });

    res.status(201).json({
      success: true,
      message: 'Product created successfully',
      data: {
        product,
      },
    });
  } catch (error) {
    await cloudinaryService.deleteImageByUrl(uploadResult.secureUrl).catch(() => {});
    throw error;
  }
});

/**
 * Updates an existing product and replaces its Cloudinary image when a new file is uploaded.
 * Enforces ownership for sales users and prevents seller reassignment.
 */
export const updateProduct = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!isValidObjectId(id)) {
    throw new AppError('Invalid product identifier.', 400);
  }

  const product = await Product.findById(id);
  if (!product) {
    throw new AppError('Product not found.', 404);
  }

  assertProductOwnership(product, req.user);

  const updates = validateUpdateProductInput(req.body);
  if (Object.keys(updates).length === 0 && !req.file) {
    throw new AppError('Provide at least one valid field or image file to update.', 400);
  }

  const previousImageUrl = product.imageUrl;
  let uploadedImageUrl = null;

  if (req.file) {
    const uploadResult = await cloudinaryService.uploadProductImage(req.file.buffer);
    uploadedImageUrl = uploadResult.secureUrl;
    updates.imageUrl = uploadedImageUrl;
  }

  try {
    Object.assign(product, updates);
    await product.save();
  } catch (error) {
    if (uploadedImageUrl) {
      await cloudinaryService.deleteImageByUrl(uploadedImageUrl).catch(() => {});
    }
    throw error;
  }

  if (uploadedImageUrl && previousImageUrl && previousImageUrl !== uploadedImageUrl) {
    await cloudinaryService.deleteImageByUrl(previousImageUrl).catch((err) => {
      console.warn(`[Cloudinary] Failed to remove replaced image: ${err.message}`);
    });
  }

  res.status(200).json({
    success: true,
    message: 'Product updated successfully',
    data: {
      product,
    },
  });
});

/**
 * Deletes a product and cleans up its associated Cloudinary image.
 * Enforces ownership for sales users.
 */
export const deleteProduct = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!isValidObjectId(id)) {
    throw new AppError('Invalid product identifier.', 400);
  }

  const product = await Product.findById(id);
  if (!product) {
    throw new AppError('Product not found.', 404);
  }

  assertProductOwnership(product, req.user);

  const imageUrl = product.imageUrl;
  await product.deleteOne();

  await cloudinaryService.deleteImageByUrl(imageUrl).catch((err) => {
    console.warn(`[Cloudinary] Failed to delete product image: ${err.message}`);
  });

  res.status(200).json({
    success: true,
    message: 'Product deleted successfully',
  });
});
