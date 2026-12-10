import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import AppError from './AppError.js';

/**
 * Reads JWT signing configuration from environment variables.
 * Throws if JWT_SECRET is not configured.
 * @returns {{ secret: string, expiresIn: string }}
 */
function getJwtConfig() {
  const secret = process.env.JWT_SECRET || env.jwtSecret;
  const expiresIn = process.env.JWT_EXPIRES_IN || env.jwtExpiresIn || '7d';

  if (!secret || typeof secret !== 'string' || !secret.trim()) {
    throw new AppError('Authentication is not configured on the server.', 500);
  }

  return { secret, expiresIn };
}

/**
 * Signs an access JWT containing only the user ID (sub) and role.
 * @param {{ _id: { toString(): string }, role: string }} user
 * @returns {string}
 */
export function signAuthToken(user) {
  const { secret, expiresIn } = getJwtConfig();

  return jwt.sign(
    {
      sub: user._id.toString(),
      role: user.role,
    },
    secret,
    { expiresIn }
  );
}

/**
 * Verifies an access JWT and maps JWT errors to 401 operational errors.
 * @param {string} token
 * @returns {{ sub: string, role: string, iat: number, exp: number }}
 */
export function verifyAuthToken(token) {
  const { secret } = getJwtConfig();

  try {
    const decoded = jwt.verify(token, secret);
    if (!decoded || typeof decoded !== 'object' || !decoded.sub) {
      throw new AppError('Invalid authentication token.', 401);
    }
    return decoded;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    if (error.name === 'TokenExpiredError') {
      throw new AppError('Authentication token has expired.', 401);
    }
    throw new AppError('Invalid authentication token.', 401);
  }
}
