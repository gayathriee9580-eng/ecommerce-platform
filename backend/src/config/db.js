import dns from 'node:dns';
import mongoose from 'mongoose';
import { env } from './env.js';

const READY_STATE_LABELS = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

let listenersRegistered = false;

/**
 * Redacts embedded credentials from MongoDB connection strings in error messages.
 * @param {unknown} error
 * @returns {string}
 */
export function sanitizeDatabaseError(error) {
  const rawMessage = error instanceof Error ? error.message : String(error || 'Unknown database error');
  return rawMessage.replace(/(mongodb(?:\+srv)?:\/\/)([^@\s]+)@/gi, '$1***:***@');
}

/**
 * Registers Mongoose connection lifecycle listeners once.
 */
function registerConnectionListeners() {
  if (listenersRegistered) {
    return;
  }

  mongoose.connection.on('error', (err) => {
    console.error(`[DB] Runtime error: ${sanitizeDatabaseError(err)}`);
  });

  mongoose.connection.on('disconnected', () => {
    console.warn('[DB] MongoDB disconnected.');
  });

  listenersRegistered = true;
}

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
 * Connects to MongoDB Atlas using MONGO_URI from environment configuration.
 * Retries once with public DNS servers if local SRV resolution fails.
 * Never logs connection URIs or credentials.
 * @returns {Promise<typeof mongoose | null>}
 */
export async function connectDB() {
  const mongoUri = env.mongoUri;
  if (!mongoUri) {
    console.warn('[DB] MONGO_URI is not set. Skipping MongoDB connection.');
    return null;
  }

  mongoose.set('strictQuery', true);
  registerConnectionListeners();

  const connectOptions = {
    serverSelectionTimeoutMS: 10000,
    socketTimeoutMS: 45000,
    maxPoolSize: 10,
  };

  try {
    const conn = await mongoose.connect(mongoUri, connectOptions);
    console.log(`[DB] MongoDB Atlas connected (database: ${conn.connection.name || 'default'})`);
    return conn;
  } catch (error) {
    const safeMessage = sanitizeDatabaseError(error);
    const isSrvLookupFailure =
      mongoUri.startsWith('mongodb+srv://') &&
      /querySrv|Server selection timed out/i.test(safeMessage);

    if (isSrvLookupFailure) {
      try {
        dns.setServers(['8.8.8.8', '1.1.1.1']);
        const retryConn = await mongoose.connect(mongoUri, connectOptions);
        console.log(
          `[DB] MongoDB Atlas connected (database: ${retryConn.connection.name || 'default'})`
        );
        return retryConn;
      } catch (retryError) {
        throw new Error(`MongoDB connection failed: ${sanitizeDatabaseError(retryError)}`);
      }
    }

    throw new Error(`MongoDB connection failed: ${safeMessage}`);
  }
}

/**
 * Closes the active Mongoose connection cleanly.
 * @returns {Promise<void>}
 */
export async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
