import { Router } from 'express';
import {
  createSchool,
  listSchools,
  resetSchoolAdminPassword,
  updateSchool,
  updateSchoolStatus,
} from '../controllers/school.controller';
import { authorize, protect } from '../middleware/auth.middleware';
import { validateBody } from '../middleware/error.middleware';
import {
  createSchoolSchema,
  resetAdminPasswordSchema,
  updateSchoolSchema,
  updateSchoolStatusSchema,
} from '../validators/school.validators';

const router = Router();

// Platform-level routes: SUPER_ADMIN only.
router.use(protect, authorize('SUPER_ADMIN'));

router.get('/', listSchools);
router.post('/', validateBody(createSchoolSchema), createSchool);
router.patch('/:id/status', validateBody(updateSchoolStatusSchema), updateSchoolStatus);
router.patch('/:id', validateBody(updateSchoolSchema), updateSchool);
router.post(
  '/:id/admins/:userId/reset-password',
  validateBody(resetAdminPasswordSchema),
  resetSchoolAdminPassword,
);

export default router;
