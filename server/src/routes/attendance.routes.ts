import { Router } from 'express';
import { ATTENDANCE_ACCESS_ROLES, ATTENDANCE_STAFF_ROLES } from '../constants';
import {
  bulkUpsertAttendance,
  getAttendanceSheet,
  getAttendanceSummary,
} from '../controllers/attendance.controller';
import { authorize, protect, requireTenant } from '../middleware/auth.middleware';
import { validateBody } from '../middleware/error.middleware';
import { bulkUpsertAttendanceSchema } from '../validators/attendance.validators';

const router = Router();

router.use(protect, requireTenant);

router.get('/sheet', authorize(...ATTENDANCE_STAFF_ROLES), getAttendanceSheet);
router.post(
  '/bulk-upsert',
  authorize(...ATTENDANCE_STAFF_ROLES),
  validateBody(bulkUpsertAttendanceSchema),
  bulkUpsertAttendance,
);
router.get('/summary', authorize(...ATTENDANCE_ACCESS_ROLES), getAttendanceSummary);

export default router;
