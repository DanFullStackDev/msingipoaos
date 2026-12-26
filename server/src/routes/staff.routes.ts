import { Router } from 'express';
import { ACADEMIC_WRITE_ROLES, STAFF_ROLES } from '../constants';
import {
  createAssignment,
  createStaff,
  deleteAssignment,
  listAssignments,
  listStaff,
  updateStaff,
} from '../controllers/staff.controller';
import { authorize, protect, requireTenant } from '../middleware/auth.middleware';
import { validateBody } from '../middleware/error.middleware';
import {
  createAssignmentSchema,
  createStaffSchema,
  updateStaffSchema,
} from '../validators/staff.validators';

const router = Router();

// Strict multi-tenancy: every route requires a verified JWT with an active school.
router.use(protect, requireTenant);

const read = authorize(...STAFF_ROLES);
const write = authorize(...ACADEMIC_WRITE_ROLES);

// Order matters: /assignments must be registered before /:id.
router.get('/assignments', read, listAssignments);
router.post('/assignments', write, validateBody(createAssignmentSchema), createAssignment);
router.delete('/assignments/:id', write, deleteAssignment);

router.get('/', read, listStaff);
router.post('/', write, validateBody(createStaffSchema), createStaff);
router.patch('/:id', write, validateBody(updateStaffSchema), updateStaff);

export default router;
