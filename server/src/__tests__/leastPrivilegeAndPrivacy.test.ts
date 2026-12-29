import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { Invoice } from '../models/Invoice';
import { TermReport } from '../models/TermReport';
import {
  authHeaderFor,
  clearTestDb,
  connectTestDb,
  disconnectTestDb,
  seedSchoolContext,
} from './helpers/testHarness';

const app = createApp();

describe('Parent & staff least-privilege and privacy', () => {
  beforeAll(async () => {
    await connectTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  it('isolates PARENT to linked non-VOID invoices and published report cards only', async () => {
    const ctx = await seedSchoolContext('priv');
    const parentHeaders = authHeaderFor(ctx.parent);

    // Linked child active invoice (Term 1)
    const activeInv = await Invoice.create({
      schoolId: ctx.school._id,
      invoiceNumber: 'INV-2026-T1-0001',
      studentId: ctx.student._id,
      academicYearId: ctx.academicYear._id,
      termName: 'Term 1',
      items: [{ name: 'Tuition', amount: 12000 }],
      totalAmount: 12000,
      amountPaid: 0,
      balance: 12000,
      status: 'UNPAID',
    });

    // Linked child VOID invoice (Term 2) — must be hidden from PARENT
    await Invoice.create({
      schoolId: ctx.school._id,
      invoiceNumber: 'INV-2026-T2-0001',
      studentId: ctx.student._id,
      academicYearId: ctx.academicYear._id,
      termName: 'Term 2',
      items: [{ name: 'Tuition', amount: 12000 }],
      totalAmount: 12000,
      amountPaid: 0,
      balance: 0,
      status: 'VOID',
    });

    // Unlinked child invoice — must be hidden from PARENT
    await Invoice.create({
      schoolId: ctx.school._id,
      invoiceNumber: 'INV-2026-T1-0002',
      studentId: ctx.otherStudent._id,
      academicYearId: ctx.academicYear._id,
      termName: 'Term 1',
      items: [{ name: 'Tuition', amount: 12000 }],
      totalAmount: 12000,
      amountPaid: 0,
      balance: 12000,
      status: 'UNPAID',
    });

    const invRes = await request(app).get('/api/v1/finance/invoices').set(parentHeaders);
    expect(invRes.status).toBe(200);
    expect(invRes.body.data.invoices).toHaveLength(1);
    expect(invRes.body.data.invoices[0]._id).toBe(String(activeInv._id));

    const voidQueryRes = await request(app)
      .get('/api/v1/finance/invoices')
      .set(parentHeaders)
      .query({ status: 'VOID' });
    expect(voidQueryRes.status).toBe(200);
    expect(voidQueryRes.body.data.invoices).toHaveLength(0);

    // Unpublished report card for linked child -> 403
    await TermReport.create({
      schoolId: ctx.school._id,
      academicYearId: ctx.academicYear._id,
      termName: 'Term 1',
      studentId: ctx.student._id,
      isPublished: false,
    });

    const draftRes = await request(app)
      .get(`/api/v1/assessments/report-card/${ctx.student._id}`)
      .set(parentHeaders)
      .query({ academicYearId: String(ctx.academicYear._id), termName: 'Term 1' });
    expect(draftRes.status).toBe(403);

    // Publish report card -> 200 and sensitive student fields stripped
    await TermReport.updateOne(
      { schoolId: ctx.school._id, studentId: ctx.student._id, termName: 'Term 1' },
      { $set: { isPublished: true } },
    );

    const pubRes = await request(app)
      .get(`/api/v1/assessments/report-card/${ctx.student._id}`)
      .set(parentHeaders)
      .query({ academicYearId: String(ctx.academicYear._id), termName: 'Term 1' });
    expect(pubRes.status).toBe(200);
    expect(pubRes.body.data.student.medicalNotes).toBeUndefined();
    expect(pubRes.body.data.student.birthCertificateNumber).toBeUndefined();
    expect(pubRes.body.data.student.guardians).toBeUndefined();

    // Published report card for unlinked child -> 403
    await TermReport.create({
      schoolId: ctx.school._id,
      academicYearId: ctx.academicYear._id,
      termName: 'Term 1',
      studentId: ctx.otherStudent._id,
      isPublished: true,
    });

    const unlinkedRes = await request(app)
      .get(`/api/v1/assessments/report-card/${ctx.otherStudent._id}`)
      .set(parentHeaders)
      .query({ academicYearId: String(ctx.academicYear._id), termName: 'Term 1' });
    expect(unlinkedRes.status).toBe(403);
  });

  it('blocks DEPUTY_HEAD from managing BURSAR/DEPUTY_HEAD and hides sensitive student PII from BURSAR', async () => {
    const ctx = await seedSchoolContext('role');
    const deputyHeaders = authHeaderFor(ctx.deputy);
    const bursarHeaders = authHeaderFor(ctx.bursar);

    // DEPUTY_HEAD may create CLASS_TEACHER
    const okTeacher = await request(app)
      .post('/api/v1/staff')
      .set(deputyHeaders)
      .send({
        firstName: 'Grace',
        lastName: 'Njeri',
        email: 'grace.njeri@role.ac.ke',
        phone: '0712345678',
        role: 'CLASS_TEACHER',
        password: 'TempPassword!1',
      });
    expect(okTeacher.status).toBe(201);

    // DEPUTY_HEAD cannot create BURSAR
    const blockedCreateBursar = await request(app)
      .post('/api/v1/staff')
      .set(deputyHeaders)
      .send({
        firstName: 'Peter',
        lastName: 'Kamau',
        email: 'peter.kamau@role.ac.ke',
        role: 'BURSAR',
        password: 'TempPassword!1',
      });
    expect(blockedCreateBursar.status).toBe(403);

    // DEPUTY_HEAD cannot modify existing BURSAR
    const blockedEditBursar = await request(app)
      .patch(`/api/v1/staff/${ctx.bursar._id}`)
      .set(deputyHeaders)
      .send({ isActive: false });
    expect(blockedEditBursar.status).toBe(403);

    // BURSAR student read strips medicalNotes, birthCertificateNumber, and guardians
    const studentRes = await request(app)
      .get(`/api/v1/students/${ctx.student._id}`)
      .set(bursarHeaders);
    expect(studentRes.status).toBe(200);
    expect(studentRes.body.data.student.piiRestricted).toBe(true);
    expect(studentRes.body.data.student.medicalNotes).toBeUndefined();
    expect(studentRes.body.data.student.birthCertificateNumber).toBeUndefined();
    expect(studentRes.body.data.student.guardians).toEqual([]);
    expect(studentRes.body.data.siblings).toEqual([]);
  });
});
