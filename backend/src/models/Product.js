import mongoose from 'mongoose';

const HTTP_URL_REGEX = /^https?:\/\/.+/i;

const productSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Product name is required'],
      trim: true,
      minlength: [2, 'Product name must be at least 2 characters long'],
      maxlength: [140, 'Product name cannot exceed 140 characters'],
    },
    description: {
      type: String,
      required: [true, 'Product description is required'],
      trim: true,
      minlength: [5, 'Product description must be at least 5 characters long'],
      maxlength: [4000, 'Product description cannot exceed 4000 characters'],
    },
    price: {
      type: Number,
      required: [true, 'Product price is required'],
      min: [0.01, 'Product price must be greater than zero'],
      validate: {
        validator: (value) => Number.isFinite(value),
        message: 'Product price must be a finite number',
      },
    },
    category: {
      type: String,
      required: [true, 'Product category is required'],
      trim: true,
      minlength: [2, 'Category must be at least 2 characters long'],
      maxlength: [60, 'Category cannot exceed 60 characters'],
    },
    imageUrl: {
      type: String,
      required: [true, 'Product image URL is required'],
      trim: true,
      match: [HTTP_URL_REGEX, 'Product image URL must be a valid HTTP/HTTPS URL'],
    },
    stock: {
      type: Number,
      required: [true, 'Product stock is required'],
      default: 0,
      min: [0, 'Stock cannot be negative'],
      validate: {
        validator: (value) => Number.isInteger(value),
        message: 'Stock must be a whole integer',
      },
    },
    seller: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Seller reference is required'],
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
  }
);

productSchema.index({ seller: 1, createdAt: -1 });
productSchema.index({ category: 1, price: 1 });
productSchema.index({ createdAt: -1 });
productSchema.index({ name: 'text', description: 'text', category: 'text' });

const Product = mongoose.model('Product', productSchema);

export default Product;
