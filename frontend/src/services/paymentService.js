import api, { getApiErrorMessage } from './api.js';
import { loadRazorpayScript } from '../utils/razorpay.js';

/**
 * Requests a backend-calculated Razorpay Test Mode order from the active cart.
 * @returns {Promise<{ razorpayOrderId: string, amount: number, amountInInr: number, currency: string, keyId: string, reused?: boolean }>}
 */
export async function createRazorpayOrder() {
  const response = await api.post('/payments/razorpay/order');
  return response.data.data;
}

/**
 * Sends Razorpay payment response fields to the backend for cryptographic and API verification.
 * @param {{ razorpay_order_id: string, razorpay_payment_id: string, razorpay_signature: string }} payload
 * @returns {Promise<{ order: object }>}
 */
export async function verifyRazorpayPayment(payload) {
  const response = await api.post('/payments/razorpay/verify', payload);
  return response.data.data;
}

/**
 * Orchestrates Razorpay script loading, backend order creation, modal checkout,
 * and backend payment verification without ever trusting client payment claims.
 */
export async function runRazorpayCheckout({
  user = null,
  loadScript = loadRazorpayScript,
  createOrder = createRazorpayOrder,
  verifyPayment = verifyRazorpayPayment,
  getRazorpayCtor = () => (typeof window !== 'undefined' ? window.Razorpay : null),
  onPhaseChange = () => {},
} = {}) {
  onPhaseChange('preparing');

  let orderData;
  try {
    orderData = await createOrder();
  } catch (err) {
    return {
      ok: false,
      phase: 'error',
      message: getApiErrorMessage(err, 'Unable to start checkout.'),
    };
  }

  const scriptLoaded = await loadScript();
  const RazorpayCtor = getRazorpayCtor();
  if (!scriptLoaded || typeof RazorpayCtor !== 'function') {
    return {
      ok: false,
      phase: 'error',
      message: 'Unable to load Razorpay Checkout. Please check your connection and try again.',
    };
  }

  return new Promise((resolve) => {
    let settled = false;
    const settle = (result) => {
      if (!settled) {
        settled = true;
        resolve(result);
      }
    };

    const options = {
      key: orderData.keyId,
      amount: orderData.amount,
      currency: orderData.currency || 'INR',
      name: 'ShopSphere',
      description: 'Order Checkout (Test Mode)',
      order_id: orderData.razorpayOrderId,
      prefill: {
        name: user?.name || '',
        email: user?.email || '',
      },
      theme: {
        color: '#4f46e5',
      },
      handler: async (rzpResponse) => {
        onPhaseChange('verifying');
        try {
          const verified = await verifyPayment({
            razorpay_order_id: rzpResponse.razorpay_order_id,
            razorpay_payment_id: rzpResponse.razorpay_payment_id,
            razorpay_signature: rzpResponse.razorpay_signature,
          });
          settle({
            ok: true,
            phase: 'verified',
            order: verified.order,
            message: 'Payment verified and order placed successfully!',
          });
        } catch (err) {
          settle({
            ok: false,
            phase: 'error',
            message: getApiErrorMessage(
              err,
              'Payment verification failed. Your cart was not cleared.'
            ),
          });
        }
      },
      modal: {
        ondismiss: () => {
          settle({
            ok: false,
            dismissed: true,
            phase: 'dismissed',
            message: 'Payment checkout was closed before completion.',
          });
        },
      },
    };

    const rzpInstance = new RazorpayCtor(options);

    if (typeof rzpInstance.on === 'function') {
      rzpInstance.on('payment.failed', (failureEvent) => {
        const reason =
          failureEvent?.error?.description ||
          failureEvent?.error?.reason ||
          'Payment failed in Razorpay Checkout.';
        settle({
          ok: false,
          failed: true,
          phase: 'failed',
          message: reason,
        });
      });
    }

    onPhaseChange('checkout_open');
    rzpInstance.open();
  });
}
