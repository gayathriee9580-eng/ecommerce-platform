import api from './api.js';

/**
 * Fetches paginated, filtered products from GET /api/products.
 * @param {{
 *   keyword?: string,
 *   category?: string,
 *   minPrice?: string | number,
 *   maxPrice?: string | number,
 *   page?: number,
 *   limit?: number,
 * }} [params]
 * @param {{ signal?: AbortSignal }} [options]
 * @returns {Promise<{ products: Array<object>, pagination: { total: number, page: number, limit: number, totalPages: number } }>}
 */
export async function fetchProducts(params = {}, options = {}) {
  const queryParams = {};

  if (params.keyword && String(params.keyword).trim()) {
    queryParams.keyword = String(params.keyword).trim();
  }
  if (params.category && String(params.category).trim()) {
    queryParams.category = String(params.category).trim();
  }
  if (params.minPrice !== undefined && String(params.minPrice).trim() !== '') {
    queryParams.minPrice = Number(params.minPrice);
  }
  if (params.maxPrice !== undefined && String(params.maxPrice).trim() !== '') {
    queryParams.maxPrice = Number(params.maxPrice);
  }
  if (params.page) {
    queryParams.page = Number(params.page);
  }
  if (params.limit) {
    queryParams.limit = Number(params.limit);
  }

  const response = await api.get('/products', {
    params: queryParams,
    signal: options.signal,
  });

  return response.data.data;
}

/**
 * Fetches a single product by ID from GET /api/products/:id.
 * @param {string} productId
 * @returns {Promise<object>}
 */
export async function fetchProductById(productId) {
  const response = await api.get(`/products/${productId}`);
  return response.data.data.product;
}
