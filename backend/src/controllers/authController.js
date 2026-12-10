import User from '../models/User.js';
import AppError from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { signAuthToken } from '../utils/jwt.js';
import {
  formatSafeUser,
  validateLoginInput,
  validateRegisterInput,
} from '../utils/validators.js';

/**
 * Registers a new customer account.
 * Always forces role = 'user' and ignores any client-supplied role.
 */
export const register = asyncHandler(async (req, res) => {
  const { name, email, password } = validateRegisterInput(req.body);

  const existingUser = await User.findOne({ email });
  if (existingUser) {
    throw new AppError('An account with this email already exists.', 409);
  }

  const user = await User.create({
    name,
    email,
    password,
    role: 'user',
  });

  const token = signAuthToken(user);

  res.status(201).json({
    success: true,
    message: 'User registered successfully',
    data: {
      token,
      user: formatSafeUser(user),
    },
  });
});

/**
 * Authenticates an existing user with email and password and issues a JWT.
 */
export const login = asyncHandler(async (req, res) => {
  const { email, password } = validateLoginInput(req.body);

  const user = await User.findOne({ email }).select('+password');
  if (!user || !(await user.comparePassword(password))) {
    throw new AppError('Invalid email or password.', 401);
  }

  const token = signAuthToken(user);

  res.status(200).json({
    success: true,
    message: 'Login successful',
    data: {
      token,
      user: formatSafeUser(user),
    },
  });
});

/**
 * Returns the authenticated user's profile loaded from the database.
 */
export const getMe = asyncHandler(async (req, res) => {
  res.status(200).json({
    success: true,
    data: {
      user: formatSafeUser(req.user),
    },
  });
});
