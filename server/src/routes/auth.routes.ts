import { Router } from 'express';
import { login, loginSchema, me } from '../controllers/auth.controller';
import { protect } from '../middleware/auth.middleware';
import { validateBody } from '../middleware/error.middleware';

const router = Router();

router.post('/login', validateBody(loginSchema), login);
router.get('/me', protect, me);

export default router;
