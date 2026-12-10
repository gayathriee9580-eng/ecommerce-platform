import api from './api.js';

/**
 * Fetches the authenticated user's cart from GET /api/cart.
 * @returns {Promise<{ items: Array<object>, totalItems: number, totalAmount: number }>}
 */
export async function fetchCart() {
  const response = await api.get('/cart');
  return response.data.data;
}

/**
 * Adds a product or increments its quantity in the cart.
 * @param {string} productId
 * @param {number} [quantity=1]
 * @returns {Promise<{ items: Array<object>, totalItems: number, totalAmount: number }>}
 */
export async function addToCart(productId, quantity = 1) {
  const response = await api.post('/cart', { productId, quantity });
  return response.data.data;
}

/**
 * Sets an explicit positive integer quantity for a cart item.
 * @param {string} productId
 * @param {number} quantity
 * @returns {Promise<{ items: Array<object>, totalItems: number, totalAmount: number }>}
 */
export async function updateCartItemQuantity(productId, quantity) {
  const response = await api.patch(`/cart/${productId}`, { quantity });
  return response.data.data;
}

/**
 * Removes a single product from the cart.
 * @param {string} productId
 * @returns {Promise<{ items: Array<object>, totalItems: number, totalAmount: number }>}
 */
export async function removeFromCart(productId) {
  const response = await api.delete(`/cart/${productId}`);
  return response.data.data;
}

/**
 * Clears all items from the authenticated user's cart.
 * @returns {Promise<{ items: Array<object>, totalItems: number, totalAmount: number }>}
 */
export async function clearCart() {
  const response = await api.delete('/cart');
  return response.data.data;
}
