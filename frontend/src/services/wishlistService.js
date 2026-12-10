import api from './api.js';

/**
 * Fetches the authenticated user's wishlist from GET /api/wishlist.
 * @returns {Promise<Array<object>>}
 */
export async function fetchWishlist() {
  const response = await api.get('/wishlist');
  return response.data.data.products || [];
}

/**
 * Adds a product to the authenticated user's wishlist.
 * @param {string} productId
 * @returns {Promise<Array<object>>}
 */
export async function addToWishlist(productId) {
  const response = await api.post(`/wishlist/${productId}`);
  return response.data.data.products || [];
}

/**
 * Removes a product from the authenticated user's wishlist.
 * @param {string} productId
 * @returns {Promise<Array<object>>}
 */
export async function removeFromWishlist(productId) {
  const response = await api.delete(`/wishlist/${productId}`);
  return response.data.data.products || [];
}
