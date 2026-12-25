import { Router } from 'express';
import { createSchool, createSchoolSchema, listSchools } from '../controllers/school.controller';
import { authorize, protect } from '../middleware/auth.middleware';
import { validateBody } from '../middleware/error.middleware';

const router = Router();

// Platform-level routes: SUPER_ADMIN only.
router.use(protect, authorize('SUPER_ADMIN'));

router.get('/', listSchools);
router.post('/', validateBody(createSchoolSchema), createSchool);

export default router;
