import mongoose from 'mongoose';
import Cart from '../models/Cart.js';
import Order from '../models/Order.js';
import PaymentOrder from '../models/PaymentOrder.js';
import Product from '../models/Product.js';
import razorpayService, { convertInrToPaise } from '../services/razorpayService.js';
import AppError from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { validateRazorpayVerifyInput } from '../utils/validators.js';

/**
 * Builds a deterministic snapshot signature for a set of order items and amount
 * to reuse an active pending Razorpay order when the cart has not changed.
 * @param {Array<{ product: unknown, quantity: number, price: number }>} items
 * @param {number} amountInPaise
 * @returns {string}
 */
function buildCartSnapshotKey(items, amountInPaise) {
  const normalized = items
    .map((item) => `${item.product.toString()}:${item.quantity}:${item.price}`)
    .sort()
    .join('|');
  return `${amountInPaise}::${normalized}`;
}

/**
 * Executes stock deduction, order creation, cart clearing, and payment-intent
 * completion inside a MongoDB transaction when supported, or safely falls back
 * to conditional atomic stock decrements with compensating rollback.
 */
async function finalizeOrderAndStock({ claimedPaymentOrder, razorpayPaymentId, userId }) {
  const canUseTransaction = mongoose.connection.readyState === 1;

  if (canUseTransaction) {
    const session = await mongoose.startSession();
    try {
      let createdOrder = null;
      await session.withTransaction(async () => {
        for (const item of claimedPaymentOrder.items) {
          const updatedProduct = await Product.findOneAndUpdate(
            { _id: item.product, stock: { $gte: item.quantity } },
            { $inc: { stock: -item.quantity } },
            { new: true, session }
          );

          if (!updatedProduct) {
            throw new AppError(
              `Insufficient stock for ${item.name} while finalizing order.`,
              409
            );
          }
        }

        const [order] = await Order.create(
          [
            {
              user: userId,
              items: claimedPaymentOrder.items,
              totalAmount: claimedPaymentOrder.totalAmount,
              razorpayOrderId: claimedPaymentOrder.razorpayOrderId,
              razorpayPaymentId,
              paymentStatus: 'paid',
              orderStatus: 'placed',
            },
          ],
          { session }
        );
        createdOrder = order;

        await Cart.findOneAndUpdate(
          { user: userId },
          { $set: { products: [] } },
          { session }
        );

        await PaymentOrder.findOneAndUpdate(
          { _id: claimedPaymentOrder._id },
          { $set: { status: 'paid', orderId: createdOrder._id, razorpayPaymentId } },
          { session }
        );
      });

      return createdOrder;
    } catch (error) {
      const isUnsupportedTxn =
        error?.code === 20 ||
        /Transaction numbers are only allowed on a replica set/i.test(error?.message || '');
      if (!isUnsupportedTxn) {
        throw error;
      }
    } finally {
      await session.endSession();
    }
  }

  // Fallback for standalone MongoDB or non-transactional environments:
  // conditional atomic stock updates with compensating rollback on failure.
  const deductedItems = [];

  try {
    for (const item of claimedPaymentOrder.items) {
      const updatedProduct = await Product.findOneAndUpdate(
        { _id: item.product, stock: { $gte: item.quantity } },
        { $inc: { stock: -item.quantity } },
        { new: true }
      );

      if (!updatedProduct) {
        throw new AppError(
          `Insufficient stock for ${item.name} while finalizing order.`,
          409
        );
      }
      deductedItems.push(item);
    }

    const createdOrder = await Order.create({
      user: userId,
      items: claimedPaymentOrder.items,
      totalAmount: claimedPaymentOrder.totalAmount,
      razorpayOrderId: claimedPaymentOrder.razorpayOrderId,
      razorpayPaymentId,
      paymentStatus: 'paid',
      orderStatus: 'placed',
    });

    await Cart.findOneAndUpdate({ user: userId }, { $set: { products: [] } });

    await PaymentOrder.findOneAndUpdate(
      { _id: claimedPaymentOrder._id },
      { $set: { status: 'paid', orderId: createdOrder._id, razorpayPaymentId } }
    );

    return createdOrder;
  } catch (error) {
    for (const item of deductedItems) {
      await Product.findOneAndUpdate(
        { _id: item.product },
        { $inc: { stock: item.quantity } }
      ).catch(() => {});
    }
    throw error;
  }
}

/**
 * POST /api/payments/razorpay/order
 * Calculates cart totals exclusively from database prices, validates stock,
 * and creates (or reuses an identical active) Razorpay order in Test Mode.
 */
export const createRazorpayOrder = asyncHandler(async (req, res) => {
  const configuredKeyId = razorpayService.getKeyId();
  const cart = await Cart.findOne({ user: req.user._id }).populate('products.product');

  if (!cart || !Array.isArray(cart.products) || cart.products.length === 0) {
    throw new AppError('Your cart is empty.', 400);
  }

  const orderItems = [];
  let totalAmount = 0;

  for (const entry of cart.products) {
    const product = entry?.product;
    if (!product || typeof product !== 'object' || !product._id) {
      throw new AppError('One or more items in your cart are no longer available.', 400);
    }

    const quantity = Number(entry.quantity);
    if (!Number.isInteger(quantity) || quantity < 1) {
      throw new AppError(`Invalid quantity for ${product.name}.`, 400);
    }

    if (product.stock <= 0 || product.stock < quantity) {
      throw new AppError(
        product.stock <= 0
          ? `${product.name} is currently out of stock.`
          : `Insufficient stock for ${product.name}. Only ${product.stock} available.`,
        400
      );
    }

    const unitPrice = Number(product.price);
    orderItems.push({
      product: product._id,
      seller: product.seller,
      name: product.name,
      quantity,
      price: unitPrice,
    });

    totalAmount += unitPrice * quantity;
  }

  totalAmount = Math.round(totalAmount * 100) / 100;
  const amountInPaise = convertInrToPaise(totalAmount);

  if (!Number.isInteger(amountInPaise) || amountInPaise < 100) {
    throw new AppError('Order total must be at least INR 1.00.', 400);
  }

  const existingActive = await PaymentOrder.findOne({
    user: req.user._id,
    status: 'created',
  });

  if (existingActive) {
    const existingKey = buildCartSnapshotKey(
      existingActive.items,
      existingActive.amountInPaise
    );
    const currentKey = buildCartSnapshotKey(orderItems, amountInPaise);

    if (existingKey === currentKey) {
      return res.status(200).json({
        success: true,
        message: 'Active Razorpay order reused',
        data: {
          razorpayOrderId: existingActive.razorpayOrderId,
          amount: existingActive.amountInPaise,
          amountInInr: existingActive.totalAmount,
          currency: existingActive.currency,
          keyId: configuredKeyId,
          reused: true,
        },
      });
    }

    await PaymentOrder.updateMany(
      { user: req.user._id, status: 'created' },
      { $set: { status: 'superseded' } }
    );
  }

  const receipt = `rcpt_${req.user._id.toString().slice(-8)}_${Date.now()}`;
  const rzpOrder = await razorpayService.createOrder({
    amountInPaise,
    currency: 'INR',
    receipt,
    notes: {
      userId: req.user._id.toString(),
    },
  });

  await PaymentOrder.create({
    user: req.user._id,
    items: orderItems,
    totalAmount,
    amountInPaise,
    currency: rzpOrder.currency || 'INR',
    razorpayOrderId: rzpOrder.id,
    status: 'created',
  });

  return res.status(201).json({
    success: true,
    message: 'Razorpay order created successfully',
    data: {
      razorpayOrderId: rzpOrder.id,
      amount: amountInPaise,
      amountInInr: totalAmount,
      currency: rzpOrder.currency || 'INR',
      keyId: rzpOrder.keyId || configuredKeyId,
      reused: false,
    },
  });
});

/**
 * POST /api/payments/razorpay/verify
 * Verifies Razorpay HMAC SHA256 signature, validates order ownership, confirms
 * captured status & amount/currency via Razorpay API, creates the paid Order,
 * deducts stock exactly once, and clears the user's cart.
 */
export const verifyRazorpayPayment = asyncHandler(async (req, res) => {
  const { razorpayOrderId, razorpayPaymentId, razorpaySignature } =
    validateRazorpayVerifyInput(req.body);

  const paymentOrder = await PaymentOrder.findOne({ razorpayOrderId });
  if (!paymentOrder) {
    throw new AppError('Payment order not found.', 404);
  }

  if (paymentOrder.user.toString() !== req.user._id.toString()) {
    throw new AppError('Access denied. You cannot verify another user\'s order.', 403);
  }

  if (paymentOrder.status === 'paid') {
    throw new AppError('Payment has already been verified for this order.', 409);
  }

  if (paymentOrder.status === 'processing') {
    throw new AppError('Payment verification is already in progress.', 409);
  }

  if (paymentOrder.status !== 'created') {
    throw new AppError('This payment order is no longer active for verification.', 400);
  }

  const existingOrderWithPayment = await Order.findOne({ razorpayPaymentId });
  if (existingOrderWithPayment) {
    throw new AppError('This payment has already been processed.', 409);
  }

  const isSignatureValid = razorpayService.verifySignature({
    razorpayOrderId,
    razorpayPaymentId,
    razorpaySignature,
  });

  if (!isSignatureValid) {
    throw new AppError('Invalid Razorpay payment signature.', 400);
  }

  const trustedPayment = await razorpayService.fetchPayment(razorpayPaymentId);
  if (!trustedPayment || trustedPayment.id !== razorpayPaymentId) {
    throw new AppError('Unable to confirm payment details with Razorpay.', 400);
  }

  if (trustedPayment.order_id !== razorpayOrderId) {
    throw new AppError('Payment does not belong to the specified Razorpay order.', 400);
  }

  if (trustedPayment.status === 'failed') {
    await PaymentOrder.findOneAndUpdate(
      { _id: paymentOrder._id, status: 'created' },
      {
        $set: {
          status: 'failed',
          razorpayPaymentId,
          failureReason: trustedPayment.error_description || 'Payment failed',
        },
      }
    );
    throw new AppError('Payment failed and was not captured.', 400);
  }

  if (trustedPayment.status !== 'captured') {
    throw new AppError(
      `Payment is not captured (current status: ${trustedPayment.status || 'unknown'}).`,
      400
    );
  }

  if (
    Number(trustedPayment.amount) !== paymentOrder.amountInPaise ||
    String(trustedPayment.currency || '').toUpperCase() !== paymentOrder.currency
  ) {
    throw new AppError('Payment amount or currency mismatch detected.', 400);
  }

  const claimed = await PaymentOrder.findOneAndUpdate(
    { _id: paymentOrder._id, user: req.user._id, status: 'created' },
    { $set: { status: 'processing', razorpayPaymentId } },
    { new: true }
  );

  if (!claimed) {
    throw new AppError('Payment has already been verified or is in progress.', 409);
  }

  try {
    const order = await finalizeOrderAndStock({
      claimedPaymentOrder: claimed,
      razorpayPaymentId,
      userId: req.user._id,
    });

    return res.status(200).json({
      success: true,
      message: 'Payment verified and order placed successfully',
      data: {
        order,
      },
    });
  } catch (error) {
    await PaymentOrder.findOneAndUpdate(
      { _id: claimed._id, status: 'processing' },
      { $set: { status: 'failed', failureReason: error.message } }
    ).catch(() => {});
    throw error;
  }
});
