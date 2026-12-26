import { Router } from 'express';
import { ACADEMIC_WRITE_ROLES, STAFF_ROLES } from '../constants';
import {
  admitStudent,
  getStudent,
  listParents,
  listStudents,
  promoteStudents,
  updateStudent,
} from '../controllers/student.controller';
import { authorize, protect, requireTenant } from '../middleware/auth.middleware';
import { validateBody } from '../middleware/error.middleware';
import {
  admitStudentSchema,
  promoteStudentsSchema,
  updateStudentSchema,
} from '../validators/student.validators';

const router = Router();

// Strict multi-tenancy: every route requires a verified JWT with an active school.
router.use(protect, requireTenant);

const read = authorize(...STAFF_ROLES);
const write = authorize(...ACADEMIC_WRITE_ROLES);

// Order matters: /parents and /promote must be registered before /:id.
router.get('/parents', write, listParents);
router.post('/promote', authorize('SCHOOL_ADMIN'), validateBody(promoteStudentsSchema), promoteStudents);

router.get('/', read, listStudents);
router.post('/', write, validateBody(admitStudentSchema), admitStudent);
router.get('/:id', read, getStudent);
router.patch('/:id', write, validateBody(updateStudentSchema), updateStudent);

export default router;
