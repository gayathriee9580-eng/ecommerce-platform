import User, { USER_ROLES } from '../models/User.js';
import AppError from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  formatSafeUser,
  isValidObjectId,
  validateRoleInput,
} from '../utils/validators.js';

/**
 * Lists all users for administrators, with optional role filtering.
 */
export const getAllUsers = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.role !== undefined) {
    const roleFilter = String(req.query.role).trim().toLowerCase();
    if (!USER_ROLES.includes(roleFilter)) {
      throw new AppError(`Role filter must be one of: ${USER_ROLES.join(', ')}.`, 400);
    }
    filter.role = roleFilter;
  }

  const users = await User.find(filter).sort({ createdAt: -1 });
  const safeUsers = users.map(formatSafeUser);

  res.status(200).json({
    success: true,
    count: safeUsers.length,
    data: {
      users: safeUsers,
    },
  });
});

/**
 * Returns a single user by ID for administrators.
 */
export const getUserById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!isValidObjectId(id)) {
    throw new AppError('Invalid user identifier.', 400);
  }

  const user = await User.findById(id);
  if (!user) {
    throw new AppError('User not found.', 404);
  }

  res.status(200).json({
    success: true,
    data: {
      user: formatSafeUser(user),
    },
  });
});

/**
 * Updates another user's role while preventing self-modification and last-admin demotion.
 */
export const updateUserRole = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!isValidObjectId(id)) {
    throw new AppError('Invalid user identifier.', 400);
  }

  const nextRole = validateRoleInput(req.body);

  if (id === req.user._id.toString()) {
    throw new AppError('You cannot modify your own role.', 403);
  }

  const targetUser = await User.findById(id);
  if (!targetUser) {
    throw new AppError('User not found.', 404);
  }

  if (targetUser.role === 'admin' && nextRole !== 'admin') {
    const adminCount = await User.countDocuments({ role: 'admin' });
    if (adminCount <= 1) {
      throw new AppError('Cannot demote the last remaining admin.', 400);
    }
  }

  targetUser.role = nextRole;
  await targetUser.save();

  res.status(200).json({
    success: true,
    message: 'User role updated successfully',
    data: {
      user: formatSafeUser(targetUser),
    },
  });
});

/**
 * Deletes a user account while protecting the last remaining admin and preventing self-deletion.
 */
export const deleteUser = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!isValidObjectId(id)) {
    throw new AppError('Invalid user identifier.', 400);
  }

  const targetUser = await User.findById(id);
  if (!targetUser) {
    throw new AppError('User not found.', 404);
  }

  if (targetUser.role === 'admin') {
    const adminCount = await User.countDocuments({ role: 'admin' });
    if (adminCount <= 1) {
      throw new AppError('Cannot delete the last remaining admin.', 400);
    }
  }

  if (targetUser._id.toString() === req.user._id.toString()) {
    throw new AppError('You cannot delete your own account.', 403);
  }

  await targetUser.deleteOne();

  res.status(200).json({
    success: true,
    message: 'User deleted successfully',
  });
});
