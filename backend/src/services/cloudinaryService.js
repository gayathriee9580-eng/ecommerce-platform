import { v2 as cloudinary } from 'cloudinary';
import { env } from '../config/env.js';
import AppError from '../utils/AppError.js';

const PRODUCT_IMAGE_FOLDER = 'ecommerce-platform/products';

/**
 * Reads and validates Cloudinary configuration from environment variables.
 * @returns {{ cloud_name: string, api_key: string, api_secret: string }}
 */
function getCloudinaryCredentials() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME || env.cloudinary.cloudName;
  const apiKey = process.env.CLOUDINARY_API_KEY || env.cloudinary.apiKey;
  const apiSecret = process.env.CLOUDINARY_API_SECRET || env.cloudinary.apiSecret;

  if (!cloudName || !apiKey || !apiSecret) {
    throw new AppError('Image upload service is not configured.', 500);
  }

  return {
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
  };
}

/**
 * Configures the Cloudinary SDK using environment credentials.
 * @returns {typeof cloudinary}
 */
function getConfiguredCloudinary() {
  const credentials = getCloudinaryCredentials();
  cloudinary.config({
    ...credentials,
    secure: true,
  });
  return cloudinary;
}

/**
 * Extracts the Cloudinary public_id from a stored secure_url.
 * Returns null if the URL is not a recognizable Cloudinary upload URL.
 * @param {string} imageUrl
 * @returns {string | null}
 */
export function extractCloudinaryPublicId(imageUrl) {
  if (!imageUrl || typeof imageUrl !== 'string') {
    return null;
  }

  try {
    const parsed = new URL(imageUrl);
    if (!parsed.hostname.endsWith('cloudinary.com')) {
      return null;
    }

    const uploadMarker = '/upload/';
    const markerIndex = parsed.pathname.indexOf(uploadMarker);
    if (markerIndex === -1) {
      return null;
    }

    let assetPath = parsed.pathname.slice(markerIndex + uploadMarker.length);
    assetPath = assetPath.replace(/^v\d+\//, '');
    assetPath = assetPath.replace(/\.[^/.]+$/, '');

    return assetPath ? decodeURIComponent(assetPath) : null;
  } catch {
    return null;
  }
}

/**
 * Uploads an image buffer to Cloudinary and resolves with the hosted secure_url.
 * @param {Buffer} fileBuffer
 * @param {{ folder?: string }} [options]
 * @returns {Promise<{ secureUrl: string, publicId: string }>}
 */
async function uploadProductImage(fileBuffer, options = {}) {
  if (!Buffer.isBuffer(fileBuffer) || fileBuffer.length === 0) {
    throw new AppError('Valid image file data is required.', 400);
  }

  const client = getConfiguredCloudinary();
  const folder = options.folder || PRODUCT_IMAGE_FOLDER;

  return new Promise((resolve, reject) => {
    const uploadStream = client.uploader.upload_stream(
      {
        folder,
        resource_type: 'image',
      },
      (error, result) => {
        if (error) {
          return reject(new AppError('Failed to upload product image.', 502));
        }
        if (!result?.secure_url) {
          return reject(new AppError('Image upload did not return a valid URL.', 502));
        }

        return resolve({
          secureUrl: result.secure_url,
          publicId: result.public_id || extractCloudinaryPublicId(result.secure_url) || '',
        });
      }
    );

    uploadStream.end(fileBuffer);
  });
}

/**
 * Deletes an image from Cloudinary by its stored secure_url, when applicable.
 * @param {string} imageUrl
 * @returns {Promise<{ deleted: boolean, publicId: string | null }>}
 */
async function deleteImageByUrl(imageUrl) {
  const publicId = extractCloudinaryPublicId(imageUrl);
  if (!publicId) {
    return { deleted: false, publicId: null };
  }

  const client = getConfiguredCloudinary();
  const result = await client.uploader.destroy(publicId, {
    resource_type: 'image',
    invalidate: true,
  });

  return {
    deleted: result?.result === 'ok' || result?.result === 'not found',
    publicId,
  };
}

export const cloudinaryService = {
  uploadProductImage,
  deleteImageByUrl,
};

export default cloudinaryService;
