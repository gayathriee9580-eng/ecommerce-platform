import User from '../models/User.js';
import AppError from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { verifyAuthToken } from '../utils/jwt.js';
import { isValidObjectId } from '../utils/validators.js';

/**
 * Verifies the Bearer JWT, loads the authenticated user from MongoDB,
 * and attaches the sanitized user document to req.user.
 */
export const authenticate = asyncHandler(async (req, _res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
    throw new AppError('Authentication required. Provide a valid Bearer token.', 401);
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    throw new AppError('Authentication required. Token is missing.', 401);
  }

  const decoded = verifyAuthToken(token);
  const userId = decoded.sub;

  if (!isValidObjectId(userId)) {
    throw new AppError('Invalid authentication token.', 401);
  }

  const user = await User.findById(userId);
  if (!user) {
    throw new AppError('Authenticated user no longer exists.', 401);
  }

  req.user = user;
  req.auth = { id: user._id.toString(), role: user.role };
  next();
});

/**
 * Restricts route access to users whose database-verified role is in allowedRoles.
 * @param {...string} allowedRoles
 * @returns {import('express').RequestHandler}
 */
export function authorizeRoles(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError('Authentication required.', 401));
    }

    if (!allowedRoles.includes(req.user.role)) {
      return next(new AppError('Access denied. Insufficient permissions.', 403));
    }

    return next();
  };
}
