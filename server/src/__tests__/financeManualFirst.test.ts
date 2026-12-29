import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { Invoice } from '../models/Invoice';
import { Payment } from '../models/Payment';
import {
  authHeaderFor,
  clearTestDb,
  connectTestDb,
  disconnectTestDb,
  seedSchoolContext,
} from './helpers/testHarness';

const app = createApp();

describe('Manual-first Finance: settings, extra fees, cheque payments & Paystack gate', () => {
  beforeAll(async () => {
    await connectTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  it('returns safe default settings, enforces RBAC & tenant isolation, and normalizes Kenyan phones', async () => {
    const schoolA = await seedSchoolContext('mfA');
    const schoolB = await seedSchoolContext('mfB');

    // Unconfigured school returns manual-first defaults.
    const defaultRes = await request(app)
      .get('/api/v1/finance/settings')
      .set(authHeaderFor(schoolA.parent));

    expect(defaultRes.status).toBe(200);
    expect(defaultRes.body.data.settings.onlinePaymentsEnabled).toBe(false);
    expect(defaultRes.body.data.settings.paymentAccounts).toEqual([]);
    expect(defaultRes.body.data.settings.confirmationContact.officeName).toBe('Accounts / Bursar Office');

    // PARENT and CLASS_TEACHER cannot modify finance settings.
    const payload = {
      onlinePaymentsEnabled: false,
      paymentAccounts: [
        {
          type: 'MPESA_PAYBILL',
          label: 'Tuition Paybill',
          bankOrProvider: 'Safaricom M-Pesa',
          accountNumber: '247247',
          accountName: 'MFA Academy',
          referenceFormat: "Use learner's admission number",
          isActive: true,
        },
        {
          type: 'BANK',
          label: 'Old Dormant Bank',
          bankOrProvider: 'KCB Bank',
          accountNumber: '1100998877',
          branch: 'Westlands',
          isActive: false,
        },
      ],
      confirmationContact: {
        officeName: 'Bursar Desk',
        phone: '0712 345 678',
        whatsapp: '0110 987 654',
        email: 'bursar@mfa.ac.ke',
        officeHours: 'Mon-Fri 8:00 AM - 4:30 PM',
        instructions: 'Send M-Pesa SMS to our WhatsApp line.',
      },
    };

    const parentWrite = await request(app)
      .put('/api/v1/finance/settings')
      .set(authHeaderFor(schoolA.parent))
      .send(payload);
    expect(parentWrite.status).toBe(403);

    const teacherWrite = await request(app)
      .put('/api/v1/finance/settings')
      .set(authHeaderFor(schoolA.classTeacher))
      .send(payload);
    expect(teacherWrite.status).toBe(403);

    // BURSAR saves settings -> phones normalized to +254...
    const bursarWrite = await request(app)
      .put('/api/v1/finance/settings')
      .set(authHeaderFor(schoolA.bursar))
      .send(payload);

    expect(bursarWrite.status).toBe(200);
    const saved = bursarWrite.body.data.settings;
    expect(saved.paymentAccounts).toHaveLength(2);
    expect(saved.confirmationContact.phone).toBe('+254712345678');
    expect(saved.confirmationContact.whatsapp).toBe('+254110987654');

    // PARENT sees only active payment accounts.
    const parentRead = await request(app)
      .get('/api/v1/finance/settings')
      .set(authHeaderFor(schoolA.parent));
    expect(parentRead.status).toBe(200);
    expect(parentRead.body.data.settings.paymentAccounts).toHaveLength(1);
    expect(parentRead.body.data.settings.paymentAccounts[0].accountNumber).toBe('247247');

    // Tenant isolation: School B parent sees defaults, never School A accounts.
    const schoolBRead = await request(app)
      .get('/api/v1/finance/settings')
      .set(authHeaderFor(schoolB.parent));
    expect(schoolBRead.status).toBe(200);
    expect(schoolBRead.body.data.settings.paymentAccounts).toEqual([]);
  });

  it('creates extra fees alongside an existing term fee without colliding and settles via backdated cheque', async () => {
    const ctx = await seedSchoolContext('efA');

    // Create a TERM_FEE invoice first for student in Term 1.
    const termInvoice = await Invoice.create({
      schoolId: ctx.school._id,
      invoiceNumber: 'INV-2026-T1-0001',
      studentId: ctx.student._id,
      academicYearId: ctx.academicYear._id,
      termName: 'Term 1',
      category: 'TERM_FEE',
      isOptional: false,
      items: [{ name: 'Tuition', amount: 15_000 }],
      totalAmount: 15_000,
      amountPaid: 0,
      balance: 15_000,
      status: 'UNPAID',
    });

    // Introduce first extra fee targeting stream (hits both student and otherStudent).
    const tripRes = await request(app)
      .post('/api/v1/finance/extra-fees')
      .set(authHeaderFor(ctx.bursar))
      .send({
        title: 'Term 1 Science Trip',
        description: 'Visit to Nairobi National Museum',
        amount: 2500,
        isOptional: true,
        academicYearId: String(ctx.academicYear._id),
        termName: 'Term 1',
        targetType: 'STREAM',
        targetStreamIds: [String(ctx.stream._id)],
      });

    expect(tripRes.status).toBe(201);
    expect(tripRes.body.data.created).toBe(2);
    expect(tripRes.body.data.totalExpected).toBe(5000);

    // Introduce a second extra fee targeting just ctx.student — unlimited EXTRA_FEE allowed.
    const uniformRes = await request(app)
      .post('/api/v1/finance/extra-fees')
      .set(authHeaderFor(ctx.admin))
      .send({
        title: 'School Sweater',
        amount: 1200,
        isOptional: false,
        termName: 'Term 1',
        targetType: 'STUDENTS',
        targetStudentIds: [String(ctx.student._id)],
      });

    expect(uniformRes.status).toBe(201);
    expect(uniformRes.body.data.created).toBe(1);

    // Filter invoices by category.
    const extraList = await request(app)
      .get('/api/v1/finance/invoices')
      .query({ category: 'EXTRA_FEE', studentId: String(ctx.student._id) })
      .set(authHeaderFor(ctx.bursar));

    expect(extraList.status).toBe(200);
    expect(extraList.body.data.invoices).toHaveLength(2);

    const termList = await request(app)
      .get('/api/v1/finance/invoices')
      .query({ category: 'TERM_FEE', studentId: String(ctx.student._id) })
      .set(authHeaderFor(ctx.bursar));

    expect(termList.status).toBe(200);
    expect(termList.body.data.invoices).toHaveLength(1);
    expect(termList.body.data.invoices[0]._id).toBe(String(termInvoice._id));

    // Record a CHEQUE payment with a backdated paidAt against the Science Trip invoice.
    const tripInvoice = extraList.body.data.invoices.find(
      (i: { title?: string }) => i.title === 'Term 1 Science Trip',
    );
    const backdatedIso = '2026-02-10T12:00:00+03:00';
    const payRes = await request(app)
      .post('/api/v1/finance/payments/manual')
      .set(authHeaderFor(ctx.bursar))
      .send({
        invoiceId: tripInvoice._id,
        amount: 2500,
        method: 'CHEQUE',
        reference: 'CHQ-884422',
        paidAt: backdatedIso,
        notes: 'Bank cleared cheque',
      });

    expect(payRes.status).toBe(201);
    expect(payRes.body.data.payment.method).toBe('CHEQUE');
    expect(payRes.body.data.invoice.status).toBe('PAID');
    expect(payRes.body.data.invoice.balance).toBe(0);

    const storedPayment = await Payment.findById(payRes.body.data.payment._id).lean();
    expect(storedPayment?.paidAt?.toISOString().slice(0, 10)).toBe('2026-02-10');
  });

  it('blocks Paystack checkout initialization when onlinePaymentsEnabled is false', async () => {
    const ctx = await seedSchoolContext('pgA');

    const invoice = await Invoice.create({
      schoolId: ctx.school._id,
      invoiceNumber: 'INV-2026-T1-0099',
      studentId: ctx.student._id,
      academicYearId: ctx.academicYear._id,
      termName: 'Term 1',
      category: 'TERM_FEE',
      items: [{ name: 'Tuition', amount: 10_000 }],
      totalAmount: 10_000,
      amountPaid: 0,
      balance: 10_000,
      status: 'UNPAID',
    });

    const initRes = await request(app)
      .post('/api/v1/finance/payments/paystack/initialize')
      .set(authHeaderFor(ctx.parent))
      .send({ invoiceId: String(invoice._id), amount: 5000 });

    expect(initRes.status).toBe(403);
    expect(initRes.body.message).toMatch(/disabled/i);
  });

  it('reverses a mistaken manual payment, restores invoice balance, and allows reusing the reference', async () => {
    const ctx = await seedSchoolContext('revA');

    const [invA, invB] = await Invoice.create([
      {
        schoolId: ctx.school._id,
        invoiceNumber: 'INV-2026-T1-0101',
        studentId: ctx.student._id,
        academicYearId: ctx.academicYear._id,
        termName: 'Term 1',
        category: 'TERM_FEE',
        items: [{ name: 'Tuition', amount: 10_000 }],
        totalAmount: 10_000,
        amountPaid: 0,
        balance: 10_000,
        status: 'UNPAID',
      },
      {
        schoolId: ctx.school._id,
        invoiceNumber: 'INV-2026-T1-0102',
        studentId: ctx.otherStudent._id,
        academicYearId: ctx.academicYear._id,
        termName: 'Term 1',
        category: 'TERM_FEE',
        items: [{ name: 'Tuition', amount: 10_000 }],
        totalAmount: 10_000,
        amountPaid: 0,
        balance: 10_000,
        status: 'UNPAID',
      },
    ]);

    // Record payment against wrong sibling (invA) with lowercase reference -> normalized to uppercase.
    const payRes = await request(app)
      .post('/api/v1/finance/payments/manual')
      .set(authHeaderFor(ctx.bursar))
      .send({
        invoiceId: String(invA._id),
        amount: 6000,
        method: 'MPESA_MANUAL',
        reference: 'uaj99k12mn',
      });
    expect(payRes.status).toBe(201);
    expect(payRes.body.data.payment.reference).toBe('UAJ99K12MN');
    expect(payRes.body.data.invoice.balance).toBe(4000);
    expect(payRes.body.data.invoice.status).toBe('PARTIAL');

    // Case-insensitive duplicate rejected while active.
    const dupRes = await request(app)
      .post('/api/v1/finance/payments/manual')
      .set(authHeaderFor(ctx.bursar))
      .send({
        invoiceId: String(invB._id),
        amount: 6000,
        method: 'MPESA_MANUAL',
        reference: 'Uaj99K12Mn',
      });
    expect(dupRes.status).toBe(409);

    // Search ledger by learner admission number finds the payment.
    const searchRes = await request(app)
      .get('/api/v1/finance/payments')
      .query({ search: ctx.student.admissionNumber })
      .set(authHeaderFor(ctx.bursar));
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data.payments).toHaveLength(1);

    // Reverse mistaken payment.
    const revRes = await request(app)
      .post(`/api/v1/finance/payments/${payRes.body.data.payment._id}/reverse`)
      .set(authHeaderFor(ctx.bursar))
      .send({ reason: 'Recorded under wrong sibling' });
    expect(revRes.status).toBe(200);
    expect(revRes.body.data.payment.status).toBe('REVERSED');
    expect(revRes.body.data.payment.reversalReason).toBe('Recorded under wrong sibling');
    expect(revRes.body.data.invoice.amountPaid).toBe(0);
    expect(revRes.body.data.invoice.balance).toBe(10_000);
    expect(revRes.body.data.invoice.status).toBe('UNPAID');

    // Re-record the exact same M-Pesa reference on the right sibling (invB) -> succeeds.
    const reRecord = await request(app)
      .post('/api/v1/finance/payments/manual')
      .set(authHeaderFor(ctx.bursar))
      .send({
        invoiceId: String(invB._id),
        amount: 6000,
        method: 'MPESA_MANUAL',
        reference: 'UAJ99K12MN',
      });
    expect(reRecord.status).toBe(201);
    expect(reRecord.body.data.invoice.balance).toBe(4000);
  });

  it('resolves NEEDS_REVIEW payments, separates mandatory vs optional KPIs, and guards extra-fee duplicates', async () => {
    const ctx = await seedSchoolContext('kpiA');

    const termInv = await Invoice.create({
      schoolId: ctx.school._id,
      invoiceNumber: 'INV-2026-T1-0201',
      studentId: ctx.student._id,
      academicYearId: ctx.academicYear._id,
      termName: 'Term 1',
      category: 'TERM_FEE',
      isOptional: false,
      items: [{ name: 'Tuition', amount: 10_000 }],
      totalAmount: 10_000,
      amountPaid: 0,
      balance: 10_000,
      status: 'UNPAID',
    });

    // Seed a NEEDS_REVIEW payment and resolve it.
    const flagged = await Payment.create({
      schoolId: ctx.school._id,
      receiptNumber: 'RCP-2026-0099',
      invoiceId: termInv._id,
      studentId: ctx.student._id,
      amount: 10_500,
      method: 'PAYSTACK',
      reference: 'MPOS-REV-TEST-01',
      status: 'NEEDS_REVIEW',
      reviewReason: 'Overpayment of KES 500',
      excessAmount: 500,
    });

    const resolveRes = await request(app)
      .patch(`/api/v1/finance/payments/${flagged._id}/resolve`)
      .set(authHeaderFor(ctx.bursar))
      .send({ resolutionNote: 'Refunded KES 500 excess via M-Pesa' });
    expect(resolveRes.status).toBe(200);
    expect(resolveRes.body.data.payment.status).toBe('SUCCESS');
    expect(resolveRes.body.data.payment.resolutionNote).toBe('Refunded KES 500 excess via M-Pesa');

    // Create optional Extra Fee twice -> second call skips already-billed learners.
    const extraPayload = {
      title: 'Optional Museum Trip',
      amount: 4000,
      isOptional: true,
      termName: 'Term 1',
      targetType: 'STREAM',
      targetStreamIds: [String(ctx.stream._id)],
    };

    const firstExtra = await request(app)
      .post('/api/v1/finance/extra-fees')
      .set(authHeaderFor(ctx.bursar))
      .send(extraPayload);
    expect(firstExtra.status).toBe(201);
    expect(firstExtra.body.data.created).toBe(2);
    expect(firstExtra.body.data.skipped).toBe(0);

    const dupExtra = await request(app)
      .post('/api/v1/finance/extra-fees')
      .set(authHeaderFor(ctx.bursar))
      .send(extraPayload);
    expect(dupExtra.status).toBe(200);
    expect(dupExtra.body.data.created).toBe(0);
    expect(dupExtra.body.data.skipped).toBe(2);

    const allowDupExtra = await request(app)
      .post('/api/v1/finance/extra-fees')
      .set(authHeaderFor(ctx.bursar))
      .send({ ...extraPayload, targetType: 'STUDENTS', targetStudentIds: [String(ctx.student._id)], allowDuplicate: true });
    expect(allowDupExtra.status).toBe(201);
    expect(allowDupExtra.body.data.created).toBe(1);

    // Mandatory vs optional KPI separation in listInvoices and dashboard overview.
    const invRes = await request(app)
      .get('/api/v1/finance/invoices')
      .set(authHeaderFor(ctx.bursar));
    expect(invRes.status).toBe(200);
    expect(invRes.body.data.summary.totalBalance).toBe(10_000);
    expect(invRes.body.data.summary.optionalBalance).toBe(12_000);

    const dashRes = await request(app)
      .get('/api/v1/dashboard/overview')
      .set(authHeaderFor(ctx.bursar));
    expect(dashRes.status).toBe(200);
    expect(dashRes.body.data.finance.totalBalance).toBe(10_000);
    expect(dashRes.body.data.finance.optionalBalance).toBe(12_000);

    // Future paidAt rejected.
    const futureRes = await request(app)
      .post('/api/v1/finance/payments/manual')
      .set(authHeaderFor(ctx.bursar))
      .send({
        invoiceId: String(termInv._id),
        amount: 1000,
        method: 'CASH',
        reference: 'CASH-FUTURE-01',
        paidAt: '2099-01-01T12:00:00+03:00',
      });
    expect(futureRes.status).toBe(400);

    // BURSAR cannot toggle onlinePaymentsEnabled, SCHOOL_ADMIN can.
    const bursarToggle = await request(app)
      .put('/api/v1/finance/settings')
      .set(authHeaderFor(ctx.bursar))
      .send({
        onlinePaymentsEnabled: true,
        paymentAccounts: [],
        confirmationContact: { officeName: 'Bursar' },
      });
    expect(bursarToggle.status).toBe(403);

    const adminToggle = await request(app)
      .put('/api/v1/finance/settings')
      .set(authHeaderFor(ctx.admin))
      .send({
        onlinePaymentsEnabled: true,
        paymentAccounts: [],
        confirmationContact: { officeName: 'Bursar' },
      });
    expect(adminToggle.status).toBe(200);
    expect(adminToggle.body.data.settings.onlinePaymentsEnabled).toBe(true);
  });
});
