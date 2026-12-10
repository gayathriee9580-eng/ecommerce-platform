export const RAZORPAY_CHECKOUT_SCRIPT_URL = 'https://checkout.razorpay.com/v1/checkout.js';

let scriptLoadPromise = null;

/**
 * Safely loads the official Razorpay Checkout script once in browser environments.
 * Deduplicates concurrent calls and resets on failure so retries work.
 * @param {Document} [doc]
 * @returns {Promise<boolean>}
 */
export function loadRazorpayScript(doc = typeof document !== 'undefined' ? document : null) {
  if (typeof window !== 'undefined' && typeof window.Razorpay === 'function') {
    return Promise.resolve(true);
  }

  if (!doc) {
    return Promise.resolve(false);
  }

  if (scriptLoadPromise) {
    return scriptLoadPromise;
  }

  const existing = doc.querySelector(`script[src="${RAZORPAY_CHECKOUT_SCRIPT_URL}"]`);
  if (existing && typeof window !== 'undefined' && typeof window.Razorpay === 'function') {
    return Promise.resolve(true);
  }

  scriptLoadPromise = new Promise((resolve) => {
    const script = existing || doc.createElement('script');
    script.src = RAZORPAY_CHECKOUT_SCRIPT_URL;
    script.async = true;

    const handleLoad = () => resolve(true);
    const handleError = () => {
      scriptLoadPromise = null;
      resolve(false);
    };

    script.addEventListener('load', handleLoad, { once: true });
    script.addEventListener('error', handleError, { once: true });

    if (!existing) {
      doc.body.appendChild(script);
    }
  });

  return scriptLoadPromise;
}

/**
 * Resets cached script promise (for automated testing).
 */
export function resetRazorpayScriptLoader() {
  scriptLoadPromise = null;
}
