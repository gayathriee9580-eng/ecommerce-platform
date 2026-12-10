import { env } from '../config/env.js';

/**
 * Handles requests to undefined API routes.
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
export function notFound(req, res, next) {
  const error = new Error(`Route not found: ${req.originalUrl}`);
  res.status(404);
  next(error);
}

/**
 * Normalizes known operational errors into safe HTTP status codes and messages.
 * @param {Error & { statusCode?: number, code?: number, type?: string, errors?: Record<string, { message: string }> }} err
 * @param {import('express').Response} res
 * @returns {{ statusCode: number, message: string }}
 */
function resolveErrorResponse(err, res) {
  if (err.statusCode) {
    return { statusCode: err.statusCode, message: err.message };
  }

  if (err.type === 'entity.parse.failed') {
    return { statusCode: 400, message: 'Malformed JSON request body.' };
  }

  if (err.name === 'CastError') {
    return { statusCode: 400, message: 'Invalid resource identifier.' };
  }

  if (err.name === 'ValidationError' && err.errors) {
    const firstMessage = Object.values(err.errors)[0]?.message || 'Validation failed.';
    return { statusCode: 400, message: firstMessage };
  }

  if (err.code === 11000) {
    return { statusCode: 409, message: 'A record with these unique details already exists.' };
  }

  if (err.name === 'TokenExpiredError') {
    return { statusCode: 401, message: 'Authentication token has expired.' };
  }

  if (err.name === 'JsonWebTokenError') {
    return { statusCode: 401, message: 'Invalid authentication token.' };
  }

  const fallbackStatus = res.statusCode && res.statusCode !== 200 ? res.statusCode : 500;
  return {
    statusCode: fallbackStatus,
    message: fallbackStatus === 500 ? 'Internal server error' : err.message || 'Request failed',
  };
}

/**
 * Centralized Express error handler returning consistent JSON responses.
 * @param {Error} err
 * @param {import('express').Request} _req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} _next
 */
export function errorHandler(err, _req, res, _next) {
  const { statusCode, message } = resolveErrorResponse(err, res);
  const nodeEnv = process.env.NODE_ENV || env.nodeEnv;

  res.status(statusCode).json({
    success: false,
    message,
    ...(nodeEnv === 'development' && statusCode >= 500 && { stack: err.stack }),
  });
}
