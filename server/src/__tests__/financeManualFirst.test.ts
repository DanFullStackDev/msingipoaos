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
});
