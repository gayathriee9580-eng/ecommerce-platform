import api from './api.js';

/**
 * Fetches live backend API and database health status.
 * @returns {Promise<object>}
 */
export async function fetchHealthStatus() {
  const response = await api.get('/health');
  return response.data;
}
