import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { Assessment } from '../models/Assessment';
import { Attendance } from '../models/Attendance';
import {
  authHeaderFor,
  clearTestDb,
  connectTestDb,
  disconnectTestDb,
  eatTodayIso,
  seedSchoolContext,
} from './helpers/testHarness';

const app = createApp();

describe('Bulk upsert deduplication', () => {
  beforeAll(async () => {
    await connectTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  it('deduplicates duplicate studentId entries in assessments/bulk-upsert without E11000', async () => {
    const ctx = await seedSchoolContext('bulk');

    const res = await request(app)
      .post('/api/v1/assessments/bulk-upsert')
      .set(authHeaderFor(ctx.classTeacher))
      .send({
        academicYearId: String(ctx.academicYear._id),
        termName: 'Term 1',
        streamId: String(ctx.stream._id),
        learningAreaId: String(ctx.learningArea._id),
        assessmentType: 'FORMATIVE',
        strandName: 'Numbers',
        entries: [
          { studentId: String(ctx.student._id), rubric: 'AE', scorePercentage: 55, teacherRemark: 'First' },
          { studentId: String(ctx.student._id), rubric: 'EE', scorePercentage: 92, teacherRemark: 'Final' },
        ],
      });

    expect(res.status).toBe(200);
    expect(res.body.data.totalSaved).toBe(1);

    const saved = await Assessment.find({
      schoolId: ctx.school._id,
      studentId: ctx.student._id,
    }).lean();
    expect(saved).toHaveLength(1);
    expect(saved[0].rubric).toBe('EE');
    expect(saved[0].points).toBe(4);
    expect(saved[0].scorePercentage).toBe(92);
    expect(saved[0].teacherRemark).toBe('Final');
  });

  it('deduplicates duplicate studentId records in attendance/bulk-upsert without E11000', async () => {
    const ctx = await seedSchoolContext('att');
    const today = eatTodayIso();

    const res = await request(app)
      .post('/api/v1/attendance/bulk-upsert')
      .set(authHeaderFor(ctx.classTeacher))
      .send({
        streamId: String(ctx.stream._id),
        date: today,
        session: 'DAILY',
        records: [
          { studentId: String(ctx.student._id), status: 'ABSENT', remark: 'Initial typo' },
          { studentId: String(ctx.student._id), status: 'PRESENT', remark: 'Arrived on time' },
        ],
      });

    expect(res.status).toBe(200);
    expect(res.body.data.totalSaved).toBe(1);

    const saved = await Attendance.find({
      schoolId: ctx.school._id,
      studentId: ctx.student._id,
      date: today,
      session: 'DAILY',
    }).lean();
    expect(saved).toHaveLength(1);
    expect(saved[0].status).toBe('PRESENT');
    expect(saved[0].remark).toBe('Arrived on time');
    expect(String(saved[0].academicYearId)).toBe(String(ctx.academicYear._id));
    expect(saved[0].termName).toBe('Term 1');
  });
});
