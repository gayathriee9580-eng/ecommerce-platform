import api from './api.js';

/**
 * Fetches the currently authenticated user profile from GET /api/auth/me.
 * @returns {Promise<object>}
 */
export async function fetchCurrentUser() {
  const response = await api.get('/auth/me');
  return response.data.data.user;
}

/**
 * Authenticates a user via POST /api/auth/login.
 * @param {{ email: string, password: string }} credentials
 * @returns {Promise<{ token: string, user: object }>}
 */
export async function loginUser(credentials) {
  const response = await api.post('/auth/login', credentials);
  return response.data.data;
}

/**
 * Registers a new user via POST /api/auth/register (always assigned role='user' by backend).
 * @param {{ name: string, email: string, password: string }} payload
 * @returns {Promise<{ token: string, user: object }>}
 */
export async function registerUser(payload) {
  const response = await api.post('/auth/register', payload);
  return response.data.data;
}
