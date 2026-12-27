import { Router } from 'express';
import { getDashboardOverview } from '../controllers/dashboard.controller';
import { protect } from '../middleware/auth.middleware';

const router = Router();

// Note: requireTenant is NOT attached globally here so SUPER_ADMIN can fetch platform overview.
router.get('/overview', protect, getDashboardOverview);

export default router;
