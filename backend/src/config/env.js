import dotenv from 'dotenv';

if (process.env.NODE_ENV !== 'test') {
  dotenv.config();
}

/**
 * Centralized environment configuration backed by live process.env lookups
 * so runtime overrides and test deletions are always reflected accurately.
 */
export const env = {
  get port() {
    return Number(process.env.PORT) || 5000;
  },
  get nodeEnv() {
    return process.env.NODE_ENV || 'development';
  },
  get mongoUri() {
    return process.env.MONGO_URI || '';
  },
  get clientUrl() {
    return process.env.CLIENT_URL || 'http://localhost:5173';
  },
  get jwtSecret() {
    return process.env.JWT_SECRET || '';
  },
  get jwtExpiresIn() {
    return process.env.JWT_EXPIRES_IN || '7d';
  },
  cloudinary: {
    get cloudName() {
      return process.env.CLOUDINARY_CLOUD_NAME || '';
    },
    get apiKey() {
      return process.env.CLOUDINARY_API_KEY || '';
    },
    get apiSecret() {
      return process.env.CLOUDINARY_API_SECRET || '';
    },
  },
  razorpay: {
    get keyId() {
      return process.env.RAZORPAY_KEY_ID || '';
    },
    get keySecret() {
      return process.env.RAZORPAY_KEY_SECRET || '';
    },
  },
};
