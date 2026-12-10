import { createApp } from './app.js';
import { connectDB } from './config/db.js';
import { env } from './config/env.js';

/**
 * Bootstraps the database connection and starts the HTTP server.
 */
async function startServer() {
  try {
    await connectDB();
  } catch (error) {
    console.error(`[DB] Connection error: ${error.message}`);
  }

  const app = createApp();

  app.listen(env.port, () => {
    console.log(`[Server] Running in ${env.nodeEnv} mode on port ${env.port}`);
  });
}

startServer();
