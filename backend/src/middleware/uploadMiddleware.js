import multer from 'multer';
import AppError from '../utils/AppError.js';

export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp']);

/**
 * Validates image binary signatures (magic bytes) to prevent spoofed MIME types.
 * @param {Buffer} buffer
 * @param {string} mimeType
 * @returns {boolean}
 */
export function hasValidImageSignature(buffer, mimeType) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
    return false;
  }

  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }

  if (mimeType === 'image/png') {
    const pngHeader = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    return pngHeader.every((byte, idx) => buffer[idx] === byte);
  }

  if (mimeType === 'image/webp') {
    const riff = buffer.subarray(0, 4).toString('ascii') === 'RIFF';
    const webp = buffer.subarray(8, 12).toString('ascii') === 'WEBP';
    return riff && webp;
  }

  return false;
}

const storage = multer.memoryStorage();

const upload = multer({
  storage,
  limits: {
    fileSize: MAX_IMAGE_SIZE_BYTES,
    files: 1,
  },
  fileFilter(_req, file, cb) {
    if (!ALLOWED_IMAGE_MIME_TYPES.includes(file.mimetype)) {
      return cb(new AppError('Only JPEG, PNG, and WebP images are allowed.', 400));
    }

    const originalName = (file.originalname || '').toLowerCase();
    const dotIndex = originalName.lastIndexOf('.');
    const ext = dotIndex >= 0 ? originalName.slice(dotIndex) : '';
    if (ext && !ALLOWED_EXTENSIONS.has(ext)) {
      return cb(new AppError('Unsupported image file extension.', 400));
    }

    return cb(null, true);
  },
});

/**
 * Parses an optional single multipart image upload ('image' field) in memory
 * and validates its binary content signature.
 */
export function uploadProductImageMiddleware(req, res, next) {
  const contentType = req.headers['content-type'] || '';
  if (!contentType.includes('multipart/form-data')) {
    return next();
  }

  const singleUpload = upload.single('image');

  return singleUpload(req, res, (err) => {
    if (err) {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return next(new AppError('Image file size must not exceed 5 MB.', 400));
        }
        return next(new AppError(`Image upload error: ${err.message}`, 400));
      }
      return next(err);
    }

    if (req.file && !hasValidImageSignature(req.file.buffer, req.file.mimetype)) {
      return next(new AppError('Invalid or corrupted image file content.', 400));
    }

    return next();
  });
}
