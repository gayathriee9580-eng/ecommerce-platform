import { Router } from 'express';
import {
  getAdminOrders,
  getAdminStats,
  updateAdminOrderStatus,
} from '../controllers/adminController.js';
import { authenticate, authorizeRoles } from '../middleware/authMiddleware.js';

const router = Router();

router.use(authenticate, authorizeRoles('admin'));

router.get('/orders', getAdminOrders);
router.patch('/orders/:id/status', updateAdminOrderStatus);
router.get('/stats', getAdminStats);

export default router;
