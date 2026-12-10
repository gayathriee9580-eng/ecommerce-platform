import api from './api.js';

/**
 * Fetches the currently authenticated user profile from GET /api/auth/me.
 * @returns {Promise<object>}
 */
export async function fetchCurrentUser() {
  const response = await api.get('/auth/me');
  return response.data.data.user;
}
