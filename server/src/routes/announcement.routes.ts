import { Router } from 'express';
import { ACADEMIC_WRITE_ROLES, SCHOOL_ALL_ROLES } from '../constants';
import {
  createAnnouncement,
  deleteAnnouncement,
  listAnnouncements,
} from '../controllers/announcement.controller';
import { authorize, protect, requireTenant } from '../middleware/auth.middleware';
import { validateBody } from '../middleware/error.middleware';
import { createAnnouncementSchema } from '../validators/announcement.validators';

const router = Router();

router.use(protect, requireTenant);

router.get('/', authorize(...SCHOOL_ALL_ROLES), listAnnouncements);
router.post('/', authorize(...ACADEMIC_WRITE_ROLES), validateBody(createAnnouncementSchema), createAnnouncement);
router.delete('/:id', authorize(...ACADEMIC_WRITE_ROLES), deleteAnnouncement);

export default router;
