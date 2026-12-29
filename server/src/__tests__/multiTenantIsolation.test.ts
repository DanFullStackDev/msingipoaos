import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { Invoice } from '../models/Invoice';
import {
  authHeaderFor,
  clearTestDb,
  connectTestDb,
  disconnectTestDb,
  seedSchoolContext,
} from './helpers/testHarness';

const app = createApp();

describe('Multi-tenant isolation', () => {
  beforeAll(async () => {
    await connectTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  it('prevents School A roles from reading or mutating School B resources', async () => {
    const schoolA = await seedSchoolContext('alpha');
    const schoolB = await seedSchoolContext('beta');

    const invoiceB = await Invoice.create({
      schoolId: schoolB.school._id,
      invoiceNumber: 'INV-2026-T1-0001',
      studentId: schoolB.student._id,
      academicYearId: schoolB.academicYear._id,
      termName: 'Term 1',
      items: [{ name: 'Tuition', amount: 15000 }],
      totalAmount: 15000,
      amountPaid: 0,
      balance: 15000,
      status: 'UNPAID',
    });

    const adminAHeaders = authHeaderFor(schoolA.admin);
    const bursarAHeaders = authHeaderFor(schoolA.bursar);
    const teacherAHeaders = authHeaderFor(schoolA.classTeacher);

    // Students
    const getStudentRes = await request(app)
      .get(`/api/v1/students/${schoolB.student._id}`)
      .set(adminAHeaders);
    expect(getStudentRes.status).toBe(404);

    const patchStudentRes = await request(app)
      .patch(`/api/v1/students/${schoolB.student._id}`)
      .set(adminAHeaders)
      .send({ firstName: 'Hijacked' });
    expect(patchStudentRes.status).toBe(404);

    // Streams
    const patchStreamRes = await request(app)
      .patch(`/api/v1/academics/streams/${schoolB.stream._id}`)
      .set(adminAHeaders)
      .send({ name: 'Hijacked' });
    expect(patchStreamRes.status).toBe(404);

    const deleteStreamRes = await request(app)
      .delete(`/api/v1/academics/streams/${schoolB.stream._id}`)
      .set(adminAHeaders);
    expect(deleteStreamRes.status).toBe(404);

    // Finance invoices & manual payments
    const payRes = await request(app)
      .post('/api/v1/finance/payments/manual')
      .set(bursarAHeaders)
      .send({
        invoiceId: String(invoiceB._id),
        amount: 1000,
        method: 'CASH',
        reference: 'CROSS-TENANT-REF-1',
      });
    expect(payRes.status).toBe(404);

    const voidRes = await request(app)
      .patch(`/api/v1/finance/invoices/${invoiceB._id}/void`)
      .set(bursarAHeaders);
    expect(voidRes.status).toBe(404);

    // Assessments grid & bulk-upsert
    const gridRes = await request(app)
      .get('/api/v1/assessments/grid')
      .set(teacherAHeaders)
      .query({
        academicYearId: String(schoolB.academicYear._id),
        termName: 'Term 1',
        streamId: String(schoolB.stream._id),
        learningAreaId: String(schoolB.learningArea._id),
        assessmentType: 'FORMATIVE',
      });
    expect(gridRes.status).toBe(404);

    const upsertRes = await request(app)
      .post('/api/v1/assessments/bulk-upsert')
      .set(teacherAHeaders)
      .send({
        academicYearId: String(schoolB.academicYear._id),
        termName: 'Term 1',
        streamId: String(schoolB.stream._id),
        learningAreaId: String(schoolB.learningArea._id),
        assessmentType: 'FORMATIVE',
        entries: [{ studentId: String(schoolB.student._id), rubric: 'EE' }],
      });
    expect(upsertRes.status).toBe(404);
  });
});
