import { Router } from 'express';
import { getSalesOrders, getSalesStats } from '../controllers/salesController.js';
import { authenticate, authorizeRoles } from '../middleware/authMiddleware.js';

const router = Router();

router.use(authenticate, authorizeRoles('sales'));

router.get('/orders', getSalesOrders);
router.get('/stats', getSalesStats);

export default router;
