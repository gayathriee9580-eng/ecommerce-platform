import mongoose from 'mongoose';
import { USER_ROLES } from '../models/User.js';
import AppError from './AppError.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Checks whether a value is a valid MongoDB ObjectId string.
 * @param {string} id
 * @returns {boolean}
 */
export function isValidObjectId(id) {
  return typeof id === 'string' && mongoose.Types.ObjectId.isValid(id);
}

/**
 * Extracts and validates registration input. Ignores any role or extra fields.
 * @param {Record<string, unknown>} body
 * @returns {{ name: string, email: string, password: string }}
 */
export function validateRegisterInput(body) {
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body?.password === 'string' ? body.password : '';

  if (name.length < 2 || name.length > 80) {
    throw new AppError('Name must be between 2 and 80 characters.', 400);
  }
  if (!EMAIL_REGEX.test(email)) {
    throw new AppError('Please provide a valid email address.', 400);
  }
  if (password.length < 6 || password.length > 128) {
    throw new AppError('Password must be between 6 and 128 characters.', 400);
  }

  return { name, email, password };
}

/**
 * Extracts and validates login credentials.
 * @param {Record<string, unknown>} body
 * @returns {{ email: string, password: string }}
 */
export function validateLoginInput(body) {
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body?.password === 'string' ? body.password : '';

  if (!EMAIL_REGEX.test(email) || !password) {
    throw new AppError('Valid email and password are required.', 400);
  }

  return { email, password };
}

/**
 * Extracts and validates a role assignment payload.
 * @param {Record<string, unknown>} body
 * @returns {string}
 */
export function validateRoleInput(body) {
  const role = typeof body?.role === 'string' ? body.role.trim().toLowerCase() : '';

  if (!USER_ROLES.includes(role)) {
    throw new AppError(`Role must be one of: ${USER_ROLES.join(', ')}.`, 400);
  }

  return role;
}

/**
 * Returns a sanitized public representation of a user without password hash.
 * @param {object} user
 * @returns {{ _id: unknown, name: string, email: string, role: string, createdAt?: unknown, updatedAt?: unknown }}
 */
export function formatSafeUser(user) {
  return {
    _id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}
