import { Router } from 'express';
import {
  createProduct,
  deleteProduct,
  getProductById,
  getProducts,
  updateProduct,
} from '../controllers/productController.js';
import { authenticate, authorizeRoles } from '../middleware/authMiddleware.js';
import { uploadProductImageMiddleware } from '../middleware/uploadMiddleware.js';

const router = Router();

router.get('/', getProducts);
router.get('/:id', getProductById);

router.post(
  '/',
  authenticate,
  authorizeRoles('admin', 'sales'),
  uploadProductImageMiddleware,
  createProduct
);

router.patch(
  '/:id',
  authenticate,
  authorizeRoles('admin', 'sales'),
  uploadProductImageMiddleware,
  updateProduct
);

router.delete('/:id', authenticate, authorizeRoles('admin', 'sales'), deleteProduct);

export default router;
