import { Router } from 'express';
import { ACADEMIC_WRITE_ROLES, STAFF_ROLES } from '../constants';
import { seedCbe } from '../controllers/academics.controller';
import {
  activateYear,
  createYear,
  deleteYear,
  getCurrent,
  getYear,
  listYears,
  rolloverYear,
  updateYear,
} from '../controllers/academicYear.controller';
import {
  bulkCreateStreams,
  createGrade,
  createStream,
  deleteGrade,
  deleteStream,
  getGrade,
  listGrades,
  listStreams,
  listTeachers,
  updateStream,
} from '../controllers/grade.controller';
import {
  addStrand,
  createLearningArea,
  deleteLearningArea,
  deleteStrand,
  getLearningArea,
  listLearningAreas,
  seedLearningAreaStrands,
  updateLearningArea,
  updateStrand,
} from '../controllers/learningArea.controller';
import { authorize, protect, requireTenant } from '../middleware/auth.middleware';
import { validateBody } from '../middleware/error.middleware';
import {
  activateYearSchema,
  bulkCreateStreamsSchema,
  createGradeSchema,
  createLearningAreaSchema,
  createStreamSchema,
  createYearSchema,
  rolloverYearSchema,
  seedCbeSchema,
  strandSchema,
  updateLearningAreaSchema,
  updateStreamSchema,
  updateYearSchema,
} from '../validators/academics.validators';

const router = Router();

// Every route: valid JWT + an active school. schoolId comes from the token (see utils/tenant.ts).
router.use(protect, requireTenant);

const read = authorize(...STAFF_ROLES);
const write = authorize(...ACADEMIC_WRITE_ROLES);
const adminOnly = authorize('SCHOOL_ADMIN');

// ---- One-click CBE setup (SCHOOL_ADMIN only)
router.post('/seed-cbe', adminOnly, validateBody(seedCbeSchema), seedCbe);

// ---- Academic years & terms (static /rollover before /:id)
router.get('/current', read, getCurrent);
router.get('/years', read, listYears);
router.post('/years/rollover', adminOnly, validateBody(rolloverYearSchema), rolloverYear);
router.get('/years/:id', read, getYear);
router.post('/years', write, validateBody(createYearSchema), createYear);
router.patch('/years/:id', write, validateBody(updateYearSchema), updateYear);
router.delete('/years/:id', adminOnly, deleteYear);
router.post('/years/:id/activate', write, validateBody(activateYearSchema), activateYear);

// ---- Grades
router.get('/grades', read, listGrades);
router.get('/grades/:id', read, getGrade);
router.post('/grades', write, validateBody(createGradeSchema), createGrade);
router.delete('/grades/:id', adminOnly, deleteGrade);

// ---- Streams (static /bulk before /:id)
router.get('/teachers', write, listTeachers);
router.get('/streams', read, listStreams);
router.post('/streams/bulk', write, validateBody(bulkCreateStreamsSchema), bulkCreateStreams);
router.post('/streams', write, validateBody(createStreamSchema), createStream);
router.patch('/streams/:id', write, validateBody(updateStreamSchema), updateStream);
router.delete('/streams/:id', adminOnly, deleteStream);

// ---- Learning areas, strands & sub-strands
router.get('/learning-areas', read, listLearningAreas);
router.get('/learning-areas/:id', read, getLearningArea);
router.post('/learning-areas', write, validateBody(createLearningAreaSchema), createLearningArea);
router.patch('/learning-areas/:id', write, validateBody(updateLearningAreaSchema), updateLearningArea);
router.delete('/learning-areas/:id', adminOnly, deleteLearningArea);
router.post('/learning-areas/:id/seed-strands', write, seedLearningAreaStrands);
router.post('/learning-areas/:id/strands', write, validateBody(strandSchema), addStrand);
router.patch('/learning-areas/:id/strands/:strandId', write, validateBody(strandSchema), updateStrand);
router.delete('/learning-areas/:id/strands/:strandId', write, deleteStrand);

export default router;
