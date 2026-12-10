import { createApp } from './app.js';
import { connectDB, disconnectDB, sanitizeDatabaseError } from './config/db.js';
import { env } from './config/env.js';

/**
 * Bootstraps the database connection and starts the HTTP server.
 */
async function startServer() {
  try {
    await connectDB();
  } catch (error) {
    console.error(`[DB] ${sanitizeDatabaseError(error)}`);
  }

  const app = createApp();

  const server = app.listen(env.port, () => {
    console.log(`[Server] Running in ${env.nodeEnv} mode on port ${env.port}`);
  });

  const shutdown = async () => {
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startServer();
