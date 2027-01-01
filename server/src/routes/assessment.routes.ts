import { Router } from 'express';
import {
  ACADEMIC_WRITE_ROLES,
  ASSESSMENT_ACCESS_ROLES,
  ASSESSMENT_STAFF_ROLES,
  REPORT_REMARK_ROLES,
} from '../constants';
import {
  autoDraftStreamRemarks,
  bulkUpsertAssessments,
  createPortfolio,
  deletePortfolio,
  exportKnecCsv,
  getAssessmentGrid,
  getReportCard,
  getStreamReadiness,
  getStreamReportCardsPrint,
  listPortfolios,
  listReportCards,
  publishStreamReports,
  updateReportRemarks,
} from '../controllers/assessment.controller';
import { authorize, protect, requireTenant } from '../middleware/auth.middleware';
import { validateBody } from '../middleware/error.middleware';
import {
  autoRemarksSchema,
  bulkUpsertAssessmentsSchema,
  createPortfolioSchema,
  publishReportsSchema,
  updateReportRemarksSchema,
} from '../validators/assessment.validators';

const router = Router();

router.use(protect, requireTenant);

const staff = authorize(...ASSESSMENT_STAFF_ROLES);
const access = authorize(...ASSESSMENT_ACCESS_ROLES);
const remarkWriters = authorize(...REPORT_REMARK_ROLES);
const publishers = authorize(...ACADEMIC_WRITE_ROLES);

// Rubric entry grid & bulk save
router.get('/grid', staff, getAssessmentGrid);
router.post('/bulk-upsert', staff, validateBody(bulkUpsertAssessmentsSchema), bulkUpsertAssessments);

// Report cards, readiness, auto-remarks & publishing (static routes before :studentId)
router.get('/readiness', remarkWriters, getStreamReadiness);
router.get('/report-cards', access, listReportCards);
router.post('/report-cards/publish', publishers, validateBody(publishReportsSchema), publishStreamReports);
router.post('/report-cards/auto-remarks', remarkWriters, validateBody(autoRemarksSchema), autoDraftStreamRemarks);
router.get('/report-cards/stream-print', remarkWriters, getStreamReportCardsPrint);
router.get('/report-card/:studentId', access, getReportCard);
router.put('/report-card/:studentId/remarks', remarkWriters, validateBody(updateReportRemarksSchema), updateReportRemarks);

// KNEC CBA CSV export
router.get('/export/knec', staff, exportKnecCsv);

// Digital learner portfolios
router.get('/portfolios', access, listPortfolios);
router.post('/portfolios', staff, validateBody(createPortfolioSchema), createPortfolio);
router.delete('/portfolios/:id', staff, deletePortfolio);

export default router;
