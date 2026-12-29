import { Router } from 'express';
import { FINANCE_ACCESS_ROLES, FINANCE_ADMIN_ROLES } from '../constants';
import {
  createExtraFee,
  createFeeStructure,
  deleteFeeStructure,
  generateInvoices,
  getFinanceSettings,
  initializePaystackPayment,
  listFeeStructures,
  listInvoices,
  listPayments,
  recordManualPayment,
  updateFeeStructure,
  updateFinanceSettings,
  verifyPaystackPayment,
  voidInvoice,
} from '../controllers/finance.controller';
import { authorize, protect, requireTenant } from '../middleware/auth.middleware';
import { validateBody } from '../middleware/error.middleware';
import {
  createExtraFeeSchema,
  createFeeStructureSchema,
  generateInvoicesSchema,
  manualPaymentSchema,
  paystackInitSchema,
  updateFeeStructureSchema,
  updateFinanceSettingsSchema,
} from '../validators/finance.validators';

const router = Router();

// Webhook is mounted BEFORE express.json() in app.ts so raw body signature verification works.
router.use(protect, requireTenant);

const admin = authorize(...FINANCE_ADMIN_ROLES);
const access = authorize(...FINANCE_ACCESS_ROLES);

// Finance settings (accounts, confirmation contact, onlinePaymentsEnabled)
router.get('/settings', access, getFinanceSettings);
router.put('/settings', admin, validateBody(updateFinanceSettingsSchema), updateFinanceSettings);

// Fee structures (SCHOOL_ADMIN, BURSAR)
router.get('/fee-structures', admin, listFeeStructures);
router.post('/fee-structures', admin, validateBody(createFeeStructureSchema), createFeeStructure);
router.patch('/fee-structures/:id', admin, validateBody(updateFeeStructureSchema), updateFeeStructure);
router.delete('/fee-structures/:id', admin, deleteFeeStructure);

// Invoices & extra/ad-hoc fees
router.post('/invoices/generate', admin, validateBody(generateInvoicesSchema), generateInvoices);
router.post('/extra-fees', admin, validateBody(createExtraFeeSchema), createExtraFee);
router.get('/invoices', access, listInvoices);
router.patch('/invoices/:id/void', admin, voidInvoice);

// Payments & Paystack
router.post('/payments/manual', admin, validateBody(manualPaymentSchema), recordManualPayment);
router.post('/payments/paystack/initialize', access, validateBody(paystackInitSchema), initializePaystackPayment);
router.get('/paystack/verify/:reference', access, verifyPaystackPayment);
router.get('/payments', access, listPayments);

export default router;
