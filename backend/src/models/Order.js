import mongoose from 'mongoose';

export const PAYMENT_STATUSES = ['pending', 'paid', 'failed', 'refunded'];
export const ORDER_STATUSES = ['placed', 'processing', 'shipped', 'delivered', 'cancelled'];

const orderItemSchema = new mongoose.Schema(
  {
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: [true, 'Order item product reference is required'],
    },
    seller: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Order item seller reference is required'],
    },
    name: {
      type: String,
      trim: true,
    },
    quantity: {
      type: Number,
      required: [true, 'Order item quantity is required'],
      min: [1, 'Order item quantity must be at least 1'],
      validate: {
        validator: (value) => Number.isInteger(value),
        message: 'Order item quantity must be a positive integer',
      },
    },
    price: {
      type: Number,
      required: [true, 'Price at purchase time is required'],
      min: [0.01, 'Price at purchase time must be greater than zero'],
      validate: {
        validator: (value) => Number.isFinite(value),
        message: 'Price at purchase time must be a finite number',
      },
    },
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User reference is required'],
    },
    items: {
      type: [orderItemSchema],
      required: [true, 'Order items are required'],
      validate: {
        validator: (items) => Array.isArray(items) && items.length > 0,
        message: 'Order must contain at least one item',
      },
    },
    totalAmount: {
      type: Number,
      required: [true, 'Total amount is required'],
      min: [0.01, 'Total amount must be greater than zero'],
      validate: {
        validator: (value) => Number.isFinite(value),
        message: 'Total amount must be a finite number',
      },
    },
    razorpayOrderId: {
      type: String,
      required: [true, 'Razorpay order ID is required'],
      unique: true,
      trim: true,
    },
    razorpayPaymentId: {
      type: String,
      required: [true, 'Razorpay payment ID is required'],
      unique: true,
      trim: true,
    },
    paymentStatus: {
      type: String,
      enum: {
        values: PAYMENT_STATUSES,
        message: 'Invalid payment status',
      },
      default: 'paid',
      required: true,
    },
    orderStatus: {
      type: String,
      enum: {
        values: ORDER_STATUSES,
        message: 'Invalid order status',
      },
      default: 'placed',
      required: true,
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

orderSchema.index({ user: 1, createdAt: -1 });
orderSchema.index({ 'items.seller': 1, createdAt: -1 });
orderSchema.index({ orderStatus: 1, createdAt: -1 });

const Order = mongoose.model('Order', orderSchema);

export default Order;
