import mongoose from 'mongoose';

export const PAYMENT_INTENT_STATUSES = [
  'created',
  'processing',
  'paid',
  'failed',
  'superseded',
];

const paymentOrderItemSchema = new mongoose.Schema(
  {
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
    },
    seller: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    quantity: {
      type: Number,
      required: true,
      min: 1,
    },
    price: {
      type: Number,
      required: true,
      min: 0.01,
    },
  },
  { _id: false }
);

const paymentOrderSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    items: {
      type: [paymentOrderItemSchema],
      required: true,
      validate: {
        validator: (items) => Array.isArray(items) && items.length > 0,
        message: 'Payment order must contain at least one item',
      },
    },
    totalAmount: {
      type: Number,
      required: true,
      min: 0.01,
    },
    amountInPaise: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: 'amountInPaise must be an integer',
      },
    },
    currency: {
      type: String,
      required: true,
      default: 'INR',
      uppercase: true,
      trim: true,
    },
    razorpayOrderId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    razorpayPaymentId: {
      type: String,
      trim: true,
      default: null,
    },
    status: {
      type: String,
      enum: PAYMENT_INTENT_STATUSES,
      default: 'created',
      required: true,
    },
    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      default: null,
    },
    failureReason: {
      type: String,
      trim: true,
      default: null,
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

paymentOrderSchema.index({ user: 1, status: 1, createdAt: -1 });

const PaymentOrder = mongoose.model('PaymentOrder', paymentOrderSchema);

export default PaymentOrder;
