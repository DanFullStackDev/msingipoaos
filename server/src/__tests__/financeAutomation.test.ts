import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { FeeStructure } from '../models/FeeStructure';
import { FinanceSettings } from '../models/FinanceSettings';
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

describe('Finance Phase B: statements, clone, CSV exports, mid-term single invoicing & parent portal', () => {
  beforeAll(async () => {
    await connectTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  it('computes chronological all-term running balances on learner statement and enforces PARENT isolation', async () => {
    const ctx = await seedSchoolContext('stA');

    const t1 = await Invoice.create({
      schoolId: ctx.school._id,
      invoiceNumber: 'INV-2026-T1-0001',
      studentId: ctx.student._id,
      academicYearId: ctx.academicYear._id,
      termName: 'Term 1',
      category: 'TERM_FEE',
      isOptional: false,
      items: [{ name: 'Tuition', amount: 15_000 }],
      totalAmount: 15_000,
      amountPaid: 10_000,
      balance: 5_000,
      status: 'PARTIAL',
      createdAt: new Date('2026-01-05T08:00:00Z'),
    });

    await Payment.create({
      schoolId: ctx.school._id,
      receiptNumber: 'RCP-2026-0001',
      invoiceId: t1._id,
      studentId: ctx.student._id,
      amount: 10_000,
      method: 'MPESA_MANUAL',
      reference: 'UA11BB22CC',
      status: 'SUCCESS',
      paidAt: new Date('2026-01-12T10:00:00Z'),
    });

    await Invoice.create({
      schoolId: ctx.school._id,
      invoiceNumber: 'INV-2026-T2-0001',
      studentId: ctx.student._id,
      academicYearId: ctx.academicYear._id,
      termName: 'Term 2',
      category: 'TERM_FEE',
      isOptional: false,
      items: [{ name: 'Tuition', amount: 15_000 }],
      totalAmount: 15_000,
      amountPaid: 0,
      balance: 15_000,
      status: 'UNPAID',
      createdAt: new Date('2026-05-02T08:00:00Z'),
    });

    await Invoice.create({
      schoolId: ctx.school._id,
      invoiceNumber: 'EXT-2026-T2-0001',
      studentId: ctx.student._id,
      academicYearId: ctx.academicYear._id,
      termName: 'Term 2',
      category: 'EXTRA_FEE',
      title: 'Optional Trip',
      isOptional: true,
      items: [{ name: 'Optional Trip', amount: 3_000 }],
      totalAmount: 3_000,
      amountPaid: 0,
      balance: 3_000,
      status: 'UNPAID',
      createdAt: new Date('2026-05-10T08:00:00Z'),
    });

    // Bursar reads statement.
    const res = await request(app)
      .get(`/api/v1/finance/statement/${ctx.student._id}`)
      .set(authHeaderFor(ctx.bursar));

    expect(res.status).toBe(200);
    const { entries, summary } = res.body.data;
    expect(entries).toHaveLength(4);
    expect(entries[0].runningBalance).toBe(15_000);
    expect(entries[1].runningBalance).toBe(5_000);
    expect(entries[2].runningBalance).toBe(20_000);
    expect(entries[3].runningBalance).toBe(23_000);
    expect(summary).toEqual({
      totalBilled: 30_000,
      totalPaid: 10_000,
      netBalance: 20_000,
      optionalBilled: 3_000,
      optionalPaid: 0,
      optionalBalance: 3_000,
    });

    // Parent reads own child's statement -> 200; other child -> 403.
    const ownParent = await request(app)
      .get(`/api/v1/finance/statement/${ctx.student._id}`)
      .set(authHeaderFor(ctx.parent));
    expect(ownParent.status).toBe(200);

    const otherChild = await request(app)
      .get(`/api/v1/finance/statement/${ctx.otherStudent._id}`)
      .set(authHeaderFor(ctx.parent));
    expect(otherChild.status).toBe(403);
  });

  it('idempotently clones fee structures between terms', async () => {
    const ctx = await seedSchoolContext('clA');

    await FeeStructure.create([
      {
        schoolId: ctx.school._id,
        academicYearId: ctx.academicYear._id,
        termName: 'Term 1',
        level: 'JUNIOR_SCHOOL',
        boardingStatus: 'DAY',
        items: [{ name: 'Tuition', amount: 18_000, isOptional: false }],
        totalMandatoryAmount: 18_000,
      },
      {
        schoolId: ctx.school._id,
        academicYearId: ctx.academicYear._id,
        termName: 'Term 1',
        level: 'JUNIOR_SCHOOL',
        boardingStatus: 'BOARDING',
        items: [{ name: 'Tuition & Boarding', amount: 30_000, isOptional: false }],
        totalMandatoryAmount: 30_000,
      },
    ]);

    const first = await request(app)
      .post('/api/v1/finance/fee-structures/clone')
      .set(authHeaderFor(ctx.bursar))
      .send({
        sourceAcademicYearId: String(ctx.academicYear._id),
        sourceTermName: 'Term 1',
        targetAcademicYearId: String(ctx.academicYear._id),
        targetTermName: 'Term 2',
      });
    expect(first.status).toBe(201);
    expect(first.body.data).toEqual({ created: 2, skipped: 0 });

    const second = await request(app)
      .post('/api/v1/finance/fee-structures/clone')
      .set(authHeaderFor(ctx.bursar))
      .send({
        sourceAcademicYearId: String(ctx.academicYear._id),
        sourceTermName: 'Term 1',
        targetAcademicYearId: String(ctx.academicYear._id),
        targetTermName: 'Term 2',
      });
    expect(second.status).toBe(200);
    expect(second.body.data).toEqual({ created: 0, skipped: 2 });
  });

  it('exports UTF-8 BOM CSVs for payments and mandatory arrears and blocks PARENT', async () => {
    const ctx = await seedSchoolContext('csvA');

    const inv = await Invoice.create({
      schoolId: ctx.school._id,
      invoiceNumber: 'INV-2026-T1-0050',
      studentId: ctx.student._id,
      academicYearId: ctx.academicYear._id,
      termName: 'Term 1',
      category: 'TERM_FEE',
      isOptional: false,
      items: [{ name: 'Tuition', amount: 12_000 }],
      totalAmount: 12_000,
      amountPaid: 4_000,
      balance: 8_000,
      status: 'PARTIAL',
    });

    await Invoice.create({
      schoolId: ctx.school._id,
      invoiceNumber: 'EXT-2026-T1-0051',
      studentId: ctx.student._id,
      academicYearId: ctx.academicYear._id,
      termName: 'Term 1',
      category: 'EXTRA_FEE',
      title: 'Optional Club',
      isOptional: true,
      items: [{ name: 'Optional Club', amount: 2_000 }],
      totalAmount: 2_000,
      amountPaid: 0,
      balance: 2_000,
      status: 'UNPAID',
    });

    await Payment.create({
      schoolId: ctx.school._id,
      receiptNumber: 'RCP-2026-0050',
      invoiceId: inv._id,
      studentId: ctx.student._id,
      amount: 4_000,
      method: 'MPESA_MANUAL',
      reference: 'UA55CC66DD',
      status: 'SUCCESS',
      paidAt: new Date('2026-01-20T09:00:00Z'),
      recordedBy: ctx.bursar._id,
    });

    // PARENT blocked on both CSV exports.
    expect(
      (await request(app).get('/api/v1/finance/export/payments').set(authHeaderFor(ctx.parent))).status,
    ).toBe(403);
    expect(
      (await request(app).get('/api/v1/finance/export/arrears').set(authHeaderFor(ctx.parent))).status,
    ).toBe(403);

    // Payments CSV
    const payCsv = await request(app)
      .get('/api/v1/finance/export/payments')
      .set(authHeaderFor(ctx.bursar));
    expect(payCsv.status).toBe(200);
    expect(payCsv.headers['content-disposition']).toMatch(/Payments-Ledger-/);
    expect(payCsv.text.startsWith('\uFEFF')).toBe(true);
    expect(payCsv.text).toContain(
      'Receipt No,Paid Date,Admission No,Learner,Grade,Invoice No,Fee Type,Method,Reference,Amount (KES),Status,Recorded By',
    );
    expect(payCsv.text).toContain('UA55CC66DD');

    // Arrears CSV (defaults to mandatory only -> 8000, not 10000)
    const arrCsv = await request(app)
      .get('/api/v1/finance/export/arrears')
      .set(authHeaderFor(ctx.bursar));
    expect(arrCsv.status).toBe(200);
    expect(arrCsv.headers['content-disposition']).toMatch(/Fee-Arrears-/);
    expect(arrCsv.text.startsWith('\uFEFF')).toBe(true);
    expect(arrCsv.text).toContain(
      'Admission No,Learner,Grade,Stream,Guardian Name,Guardian Phone,Total Billed,Total Paid,Balance Due',
    );
    expect(arrCsv.text).toContain('12000,4000,8000');
  });

  it('supports single-student mid-term invoicing, primaryGuardian on staff listInvoices, and dedicated parent-portal', async () => {
    const ctx = await seedSchoolContext('mtA');

    await FeeStructure.create({
      schoolId: ctx.school._id,
      academicYearId: ctx.academicYear._id,
      termName: 'Term 1',
      level: 'JUNIOR_SCHOOL',
      boardingStatus: 'DAY',
      items: [{ name: 'Tuition', amount: 14_000, isOptional: false }],
      totalMandatoryAmount: 14_000,
    });

    await FinanceSettings.create({
      schoolId: ctx.school._id,
      onlinePaymentsEnabled: false,
      paymentAccounts: [
        {
          type: 'MPESA_PAYBILL',
          label: 'Main Paybill',
          bankOrProvider: 'Safaricom M-Pesa',
          accountNumber: '247247',
          isActive: true,
        },
        {
          type: 'BANK',
          label: 'Inactive Bank',
          bankOrProvider: 'KCB',
          accountNumber: '111222333',
          isActive: false,
        },
      ],
    });

    // Generate invoice for ONLY ctx.student (mid-term admission).
    const genRes = await request(app)
      .post('/api/v1/finance/invoices/generate')
      .set(authHeaderFor(ctx.bursar))
      .send({
        academicYearId: String(ctx.academicYear._id),
        termName: 'Term 1',
        studentId: String(ctx.student._id),
      });
    expect(genRes.status).toBe(201);
    expect(genRes.body.data.created).toBe(1);

    // Staff listInvoices includes primaryGuardian phone.
    const staffList = await request(app)
      .get('/api/v1/finance/invoices')
      .set(authHeaderFor(ctx.bursar));
    expect(staffList.status).toBe(200);
    expect(staffList.body.data.invoices).toHaveLength(1);
    expect(staffList.body.data.invoices[0].studentId.primaryGuardian.phone).toBe('+254712000001');

    // Dedicated parent portal returns linked child, invoice, and active-only accounts.
    const portal = await request(app)
      .get('/api/v1/finance/parent-portal')
      .set(authHeaderFor(ctx.parent));
    expect(portal.status).toBe(200);
    expect(portal.body.data.children).toHaveLength(1);
    expect(portal.body.data.invoices).toHaveLength(1);
    expect(portal.body.data.settings.paymentAccounts).toHaveLength(1);
    expect(portal.body.data.settings.paymentAccounts[0].accountNumber).toBe('247247');

    // Staff cannot access /parent-portal.
    const staffPortal = await request(app)
      .get('/api/v1/finance/parent-portal')
      .set(authHeaderFor(ctx.bursar));
    expect(staffPortal.status).toBe(403);
  });
});
