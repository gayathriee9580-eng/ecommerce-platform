import crypto from 'node:crypto';
import Razorpay from 'razorpay';
import { env } from '../config/env.js';
import AppError from '../utils/AppError.js';

/**
 * Reads and validates Razorpay Test Mode credentials from environment variables.
 * Never returns or logs secrets in error responses.
 * @returns {{ keyId: string, keySecret: string }}
 */
function getRazorpayCredentials() {
  const keyId = process.env.RAZORPAY_KEY_ID || env.razorpay.keyId;
  const keySecret = process.env.RAZORPAY_KEY_SECRET || env.razorpay.keySecret;

  if (!keyId || !keySecret) {
    throw new AppError('Payment gateway is not configured on the server.', 500);
  }

  if (!keyId.startsWith('rzp_test_')) {
    throw new AppError('Razorpay must be configured with Test Mode credentials (rzp_test_*).', 500);
  }

  return { keyId, keySecret };
}

/**
 * Instantiates the official Razorpay SDK client in Test Mode.
 * @returns {{ client: Razorpay, keyId: string }}
 */
function getClient() {
  const { keyId, keySecret } = getRazorpayCredentials();
  const client = new Razorpay({
    key_id: keyId,
    key_secret: keySecret,
  });
  return { client, keyId };
}

/**
 * Converts an INR amount to integer paise safely.
 * @param {number} amountInInr
 * @returns {number}
 */
export function convertInrToPaise(amountInInr) {
  return Math.round(Number(amountInInr) * 100);
}

/**
 * Creates a Razorpay order using the official SDK.
 * @param {{ amountInPaise: number, currency?: string, receipt: string, notes?: Record<string, string> }} params
 * @returns {Promise<{ id: string, amount: number, currency: string, status: string, keyId: string }>}
 */
async function createOrder({ amountInPaise, currency = 'INR', receipt, notes = {} }) {
  const { client, keyId } = getClient();

  try {
    const order = await client.orders.create({
      amount: amountInPaise,
      currency,
      receipt,
      notes,
    });

    if (!order?.id) {
      throw new AppError('Payment gateway did not return a valid order ID.', 502);
    }

    return {
      id: order.id,
      amount: Number(order.amount),
      currency: order.currency || currency,
      status: order.status || 'created',
      keyId,
    };
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    throw new AppError('Unable to create Razorpay payment order.', 502);
  }
}

/**
 * Fetches trusted payment status and details directly from Razorpay.
 * @param {string} paymentId
 * @returns {Promise<object>}
 */
async function fetchPayment(paymentId) {
  const { client } = getClient();

  try {
    return await client.payments.fetch(paymentId);
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    throw new AppError('Unable to verify payment status with Razorpay.', 502);
  }
}

/**
 * Verifies a Razorpay checkout HMAC SHA256 signature using constant-time comparison.
 * @param {{ razorpayOrderId: string, razorpayPaymentId: string, razorpaySignature: string }} params
 * @returns {boolean}
 */
function verifySignature({ razorpayOrderId, razorpayPaymentId, razorpaySignature }) {
  const { keySecret } = getRazorpayCredentials();

  if (
    typeof razorpayOrderId !== 'string' ||
    typeof razorpayPaymentId !== 'string' ||
    typeof razorpaySignature !== 'string'
  ) {
    return false;
  }

  const payload = `${razorpayOrderId}|${razorpayPaymentId}`;
  const expectedDigest = crypto
    .createHmac('sha256', keySecret)
    .update(payload)
    .digest('hex');

  const expectedBuffer = Buffer.from(expectedDigest, 'utf8');
  const providedBuffer = Buffer.from(razorpaySignature.trim(), 'utf8');

  if (expectedBuffer.length !== providedBuffer.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuffer, providedBuffer);
}

export const razorpayService = {
  getKeyId: () => getRazorpayCredentials().keyId,
  createOrder,
  fetchPayment,
  verifySignature,
};

export default razorpayService;
