import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import {
  changePassword,
  changePasswordSchema,
  login,
  loginSchema,
  logout,
  me,
  refresh,
} from '../controllers/auth.controller';
import { protect } from '../middleware/auth.middleware';
import { validateBody } from '../middleware/error.middleware';

const router = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many login attempts. Please try again after 15 minutes.',
  },
});

router.post('/login', loginLimiter, validateBody(loginSchema), login);
router.post('/refresh', refresh);
router.post('/logout', logout);
router.post('/change-password', protect, validateBody(changePasswordSchema), changePassword);
router.get('/me', protect, me);

export default router;
