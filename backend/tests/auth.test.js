import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import bcrypt from 'bcryptjs';
import express from 'express';
import jwt from 'jsonwebtoken';

import User from '../src/models/User.js';
import { createApp } from '../src/app.js';
import { authenticate, authorizeRoles } from '../src/middleware/authMiddleware.js';
import { errorHandler } from '../src/middleware/errorMiddleware.js';

const TEST_JWT_SECRET = crypto.randomBytes(32).toString('hex');

/**
 * Creates an in-memory User collection adapter backed by real Mongoose User instances
 * and bcrypt password hashing so HTTP/controller/middleware tests run deterministically
 * without requiring an external MongoDB server.
 */
function createInMemoryUserStore() {
  const records = new Map();

  const originals = {
    findOne: User.findOne,
    findById: User.findById,
    find: User.find,
    create: User.create,
    countDocuments: User.countDocuments,
  };

  function bindDocumentPersistence(doc) {
    doc.save = async function saveInMemory() {
      await doc.validate();
      if (doc.isModified('password') && !String(doc.password).startsWith('$2')) {
        doc.password = await bcrypt.hash(doc.password, 10);
      }
      doc.updatedAt = new Date();
      records.set(doc._id.toString(), doc);
      return doc;
    };

    doc.deleteOne = async function deleteInMemory() {
      records.delete(doc._id.toString());
      return { deletedCount: 1 };
    };

    return doc;
  }

  function cloneForQuery(doc, includePassword = false) {
    if (!doc) return null;
    const obj = {
      _id: doc._id,
      name: doc.name,
      email: doc.email,
      role: doc.role,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
      ...(includePassword ? { password: doc.password } : {}),
    };
    const cloned = new User(obj);
    cloned.isNew = false;
    cloned.comparePassword = doc.comparePassword.bind(doc);
    cloned.save = async function saveUpdated() {
      doc.name = cloned.name;
      doc.email = cloned.email;
      doc.role = cloned.role;
      if (cloned.isModified('password') && cloned.password) {
        doc.password = cloned.password;
      }
      await doc.save();
      cloned.updatedAt = doc.updatedAt;
      return cloned;
    };
    cloned.deleteOne = doc.deleteOne;
    return cloned;
  }

  User.findOne = (query = {}) => {
    let includePassword = false;
    const execute = async () => {
      for (const doc of records.values()) {
        if (query.email && doc.email === query.email) {
          return cloneForQuery(doc, includePassword);
        }
      }
      return null;
    };
    return {
      select(fields) {
        if (typeof fields === 'string' && fields.includes('+password')) {
          includePassword = true;
        }
        return execute();
      },
      then(resolve, reject) {
        return execute().then(resolve, reject);
      },
    };
  };

  User.findById = (id) => {
    const doc = records.get(String(id));
    return Promise.resolve(cloneForQuery(doc, false));
  };

  User.find = (filter = {}) => {
    const execute = async () => {
      const list = Array.from(records.values())
        .filter((doc) => (!filter.role ? true : doc.role === filter.role))
        .map((doc) => cloneForQuery(doc, false));
      return list;
    };
    return {
      sort(sortSpec = {}) {
        return execute().then((list) => {
          if (sortSpec.createdAt === -1) {
            list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
          }
          return list;
        });
      },
      then(resolve, reject) {
        return execute().then(resolve, reject);
      },
    };
  };

  User.create = async (data) => {
    for (const existing of records.values()) {
      if (existing.email === String(data.email || '').trim().toLowerCase()) {
        const dupErr = new Error('Duplicate email');
        dupErr.code = 11000;
        throw dupErr;
      }
    }

    const now = new Date();
    const doc = new User({ ...data, createdAt: now, updatedAt: now });
    await doc.validate();
    doc.password = await bcrypt.hash(doc.password, 10);
    doc.isNew = false;
    bindDocumentPersistence(doc);
    records.set(doc._id.toString(), doc);
    return cloneForQuery(doc, false);
  };

  User.countDocuments = async (filter = {}) => {
    let count = 0;
    for (const doc of records.values()) {
      if (!filter.role || doc.role === filter.role) {
        count += 1;
      }
    }
    return count;
  };

  return {
    clear: () => records.clear(),
    seed: (data) => User.create(data),
    restore: () => {
      User.findOne = originals.findOne;
      User.findById = originals.findById;
      User.find = originals.find;
      User.create = originals.create;
      User.countDocuments = originals.countDocuments;
    },
  };
}

describe('Authentication & RBAC API', () => {
  let store;
  let server;
  let baseUrl;
  let originalJwtSecret;

  before(async () => {
    originalJwtSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = TEST_JWT_SECRET;
    process.env.JWT_EXPIRES_IN = '1h';

    store = createInMemoryUserStore();

    // Mount real app plus dedicated role-probe routes to test sales & user RBAC middleware directly
    const app = createApp();
    const probeApp = express();
    probeApp.use(express.json());
    probeApp.get('/api/rbac/admin-only', authenticate, authorizeRoles('admin'), (_req, res) =>
      res.status(200).json({ success: true, scope: 'admin' })
    );
    probeApp.get('/api/rbac/sales-only', authenticate, authorizeRoles('sales'), (_req, res) =>
      res.status(200).json({ success: true, scope: 'sales' })
    );
    probeApp.get('/api/rbac/user-only', authenticate, authorizeRoles('user'), (_req, res) =>
      res.status(200).json({ success: true, scope: 'user' })
    );
    probeApp.use(app);
    probeApp.use(errorHandler);

    server = http.createServer(probeApp);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  beforeEach(() => {
    store.clear();
  });

  after(async () => {
    store.restore();
    if (originalJwtSecret === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = originalJwtSecret;
    }
    await new Promise((resolve) => server.close(resolve));
  });

  async function request(path, options = {}) {
    const res = await fetch(`${baseUrl}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
    });
    const body = await res.json();
    return { status: res.status, body, rawText: JSON.stringify(body) };
  }

  test('1. Successful registration assigns role=user and never exposes password hash', async () => {
    const res = await request('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Jane Doe',
        email: 'Jane@Example.com',
        password: 'Password123',
      }),
    });

    assert.equal(res.status, 201);
    assert.equal(res.body.success, true);
    assert.ok(res.body.data.token);
    assert.equal(res.body.data.user.email, 'jane@example.com');
    assert.equal(res.body.data.user.role, 'user');
    assert.equal('password' in res.body.data.user, false);
    assert.equal(res.rawText.includes('$2'), false);
  });

  test('2. Duplicate email registration is rejected with 409', async () => {
    await store.seed({
      name: 'Existing User',
      email: 'dup@example.com',
      password: 'Password123',
      role: 'user',
    });

    const res = await request('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Duplicate Attempt',
        email: 'DUP@example.com',
        password: 'Password123',
      }),
    });

    assert.equal(res.status, 409);
    assert.equal(res.body.success, false);
  });

  test('3. Public registration cannot create admin or sales accounts', async () => {
    const adminAttempt = await request('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Wannabe Admin',
        email: 'attacker@example.com',
        password: 'Password123',
        role: 'admin',
      }),
    });

    assert.equal(adminAttempt.status, 201);
    assert.equal(adminAttempt.body.data.user.role, 'user');

    const salesAttempt = await request('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Wannabe Sales',
        email: 'salesattempt@example.com',
        password: 'Password123',
        role: 'sales',
      }),
    });

    assert.equal(salesAttempt.status, 201);
    assert.equal(salesAttempt.body.data.user.role, 'user');
  });

  test('4 & 5. Successful login returns token and safe user; incorrect password is rejected', async () => {
    await store.seed({
      name: 'Customer One',
      email: 'customer@example.com',
      password: 'CorrectPassword123',
      role: 'user',
    });

    const okLogin = await request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: 'customer@example.com',
        password: 'CorrectPassword123',
      }),
    });

    assert.equal(okLogin.status, 200);
    assert.ok(okLogin.body.data.token);
    assert.equal(okLogin.body.data.user.email, 'customer@example.com');
    assert.equal('password' in okLogin.body.data.user, false);

    const badLogin = await request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: 'customer@example.com',
        password: 'WrongPassword!',
      }),
    });

    assert.equal(badLogin.status, 401);
    assert.equal(badLogin.body.success, false);
  });

  test('6, 7 & 8. Missing, invalid, and expired tokens are rejected with 401', async () => {
    const user = await store.seed({
      name: 'Token Tester',
      email: 'token@example.com',
      password: 'Password123',
      role: 'user',
    });

    // Missing token
    const missing = await request('/api/auth/me');
    assert.equal(missing.status, 401);

    // Invalid/malformed token
    const malformed = await request('/api/auth/me', {
      headers: { Authorization: 'Bearer not.a.valid.jwt' },
    });
    assert.equal(malformed.status, 401);

    // Token signed with wrong secret
    const forged = jwt.sign({ sub: user._id.toString(), role: 'admin' }, 'wrong-secret', {
      expiresIn: '1h',
    });
    const wrongSig = await request('/api/auth/me', {
      headers: { Authorization: `Bearer ${forged}` },
    });
    assert.equal(wrongSig.status, 401);

    // Expired token
    const expired = jwt.sign({ sub: user._id.toString(), role: 'user' }, TEST_JWT_SECRET, {
      expiresIn: '-10s',
    });
    const expiredRes = await request('/api/auth/me', {
      headers: { Authorization: `Bearer ${expired}` },
    });
    assert.equal(expiredRes.status, 401);
    assert.match(expiredRes.body.message, /expired/i);
  });

  test('9, 10, 11 & 13. Role-based access control enforces admin, sales, and user boundaries without exposing password hashes', async () => {
    const admin = await store.seed({
      name: 'Admin One',
      email: 'admin@example.com',
      password: 'Password123',
      role: 'admin',
    });
    const sales = await store.seed({
      name: 'Sales One',
      email: 'sales@example.com',
      password: 'Password123',
      role: 'sales',
    });
    const customer = await store.seed({
      name: 'User One',
      email: 'user@example.com',
      password: 'Password123',
      role: 'user',
    });

    const loginAs = async (email) => {
      const res = await request('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password: 'Password123' }),
      });
      return res.body.data.token;
    };

    const adminToken = await loginAs(admin.email);
    const salesToken = await loginAs(sales.email);
    const userToken = await loginAs(customer.email);

    // Admin can access admin routes & user management
    const adminUsers = await request('/api/users', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(adminUsers.status, 200);
    assert.equal(adminUsers.body.count, 3);
    assert.equal(adminUsers.rawText.includes('password'), false);
    assert.equal(adminUsers.rawText.includes('$2'), false);

    const adminSingle = await request(`/api/users/${customer._id}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(adminSingle.status, 200);
    assert.equal('password' in adminSingle.body.data.user, false);

    const adminProbe = await request('/api/rbac/admin-only', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(adminProbe.status, 200);

    // Sales can access sales-only routes, but is blocked (403) from admin-only & user management
    const salesAllowed = await request('/api/rbac/sales-only', {
      headers: { Authorization: `Bearer ${salesToken}` },
    });
    assert.equal(salesAllowed.status, 200);

    const salesBlockedAdmin = await request('/api/users', {
      headers: { Authorization: `Bearer ${salesToken}` },
    });
    assert.equal(salesBlockedAdmin.status, 403);

    const salesBlockedRolePatch = await request(`/api/users/${customer._id}/role`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${salesToken}` },
      body: JSON.stringify({ role: 'admin' }),
    });
    assert.equal(salesBlockedRolePatch.status, 403);

    // User can access user-only & /api/auth/me, but is blocked (403) from admin and sales routes
    const userAllowed = await request('/api/rbac/user-only', {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(userAllowed.status, 200);

    const userMe = await request('/api/auth/me', {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(userMe.status, 200);
    assert.equal('password' in userMe.body.data.user, false);

    const userBlockedSales = await request('/api/rbac/sales-only', {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(userBlockedSales.status, 403);

    const userBlockedAdmin = await request('/api/users', {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(userBlockedAdmin.status, 403);
  });

  test('12 & 14. Role modification restrictions and last-admin protection', async () => {
    const admin1 = await store.seed({
      name: 'Primary Admin',
      email: 'admin1@example.com',
      password: 'Password123',
      role: 'admin',
    });
    const customer = await store.seed({
      name: 'Target User',
      email: 'target@example.com',
      password: 'Password123',
      role: 'user',
    });

    const loginToken = async (email) => {
      const res = await request('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password: 'Password123' }),
      });
      return res.body.data.token;
    };

    const admin1Token = await loginToken(admin1.email);

    // Admin cannot change their own role
    const selfRoleChange = await request(`/api/users/${admin1._id}/role`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${admin1Token}` },
      body: JSON.stringify({ role: 'user' }),
    });
    assert.equal(selfRoleChange.status, 403);

    // Last admin cannot be deleted
    const deleteLastAdmin = await request(`/api/users/${admin1._id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${admin1Token}` },
    });
    assert.equal(deleteLastAdmin.status, 400);
    assert.match(deleteLastAdmin.body.message, /last remaining admin/i);

    // Admin can promote another user to sales or admin
    const promoteToAdmin = await request(`/api/users/${customer._id}/role`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${admin1Token}` },
      body: JSON.stringify({ role: 'admin' }),
    });
    assert.equal(promoteToAdmin.status, 200);
    assert.equal(promoteToAdmin.body.data.user.role, 'admin');

    // Now admin2 exists, so admin2 can demote admin1? Let's verify 2 admins allow demoting the other,
    // and then the remaining single admin is still protected from demotion/deletion.
    const admin2Token = await loginToken(customer.email);
    const demoteAdmin1 = await request(`/api/users/${admin1._id}/role`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${admin2Token}` },
      body: JSON.stringify({ role: 'sales' }),
    });
    assert.equal(demoteAdmin1.status, 200);
    assert.equal(demoteAdmin1.body.data.user.role, 'sales');

    // Admin2 is now the sole remaining admin and still cannot delete or demote themselves
    const soleAdminSelfDelete = await request(`/api/users/${customer._id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${admin2Token}` },
    });
    assert.equal(soleAdminSelfDelete.status, 400);

    // Admin2 can delete non-admin user
    const deleteSalesUser = await request(`/api/users/${admin1._id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${admin2Token}` },
    });
    assert.equal(deleteSalesUser.status, 200);
  });
});
