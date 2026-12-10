import mongoose from 'mongoose';
import { env } from './env.js';

const READY_STATE_LABELS = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

/**
 * Returns the current MongoDB connection state reported by Mongoose.
 * @returns {{ status: string, host: string | null, name: string | null }}
 */
export function getDatabaseStatus() {
  if (!env.mongoUri) {
    return {
      status: 'not_configured',
      host: null,
      name: null,
    };
  }

  const stateCode = mongoose.connection.readyState;
  return {
    status: READY_STATE_LABELS[stateCode] || 'unknown',
    host: mongoose.connection.host || null,
    name: mongoose.connection.name || null,
  };
}

/**
 * Connects to MongoDB using MONGO_URI when configured.
 * Logs a clear warning if MONGO_URI is absent or throws on connection failure.
 * @returns {Promise<typeof mongoose | null>}
 */
export async function connectDB() {
  if (!env.mongoUri) {
    console.warn('[DB] MONGO_URI is not set. Skipping MongoDB connection.');
    return null;
  }

  const conn = await mongoose.connect(env.mongoUri);
  console.log(`[DB] MongoDB connected: ${conn.connection.host}`);
  return conn;
}
