import { getDatabaseStatus } from '../config/db.js';
import { env } from '../config/env.js';

/**
 * Handles GET /api/health to report API availability and live database status.
 * @param {import('express').Request} _req
 * @param {import('express').Response} res
 */
export function getHealthStatus(_req, res) {
  const database = getDatabaseStatus();

  res.status(200).json({
    success: true,
    message: 'API server is running',
    environment: env.nodeEnv,
    timestamp: new Date().toISOString(),
    database,
  });
}
