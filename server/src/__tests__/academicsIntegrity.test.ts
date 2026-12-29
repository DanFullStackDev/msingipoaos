import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { Assessment } from '../models/Assessment';
import { LearningArea } from '../models/LearningArea';
import { PortfolioItem } from '../models/PortfolioItem';
import { Stream } from '../models/Stream';
import {
  authHeaderFor,
  clearTestDb,
  connectTestDb,
  disconnectTestDb,
  eatTodayIso,
  seedSchoolContext,
} from './helpers/testHarness';

const app = createApp();

describe('Academic & CBE Setup — Phase A integrity & H1 rules', () => {
  beforeAll(async () => {
    await connectTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  it('blocks destructive deletes with 409 when dependent records exist and enforces SCHOOL_ADMIN-only deletes', async () => {
    const ctx = await seedSchoolContext('acad');
    const adminHeaders = authHeaderFor(ctx.admin);
    const deputyHeaders = authHeaderFor(ctx.deputy);

    const strandId = String(ctx.learningArea.strands[0]._id);

    // Seed dependent assessment & portfolio item
    await Assessment.create({
      schoolId: ctx.school._id,
      academicYearId: ctx.academicYear._id,
      termName: 'Term 1',
      gradeId: ctx.grade._id,
      streamId: ctx.stream._id,
      studentId: ctx.student._id,
      learningAreaId: ctx.learningArea._id,
      assessmentType: 'FORMATIVE',
      strandName: 'Numbers',
      rubric: 'ME',
      points: 3,
      assessedBy: ctx.classTeacher._id,
    });

    await PortfolioItem.create({
      schoolId: ctx.school._id,
      studentId: ctx.student._id,
      academicYearId: ctx.academicYear._id,
      termName: 'Term 1',
      learningAreaId: ctx.learningArea._id,
      strandName: 'Numbers',
      title: 'Fraction Chart',
      uploadedBy: ctx.classTeacher._id,
    });

    // DEPUTY_HEAD blocked on destructive deletes (403)
    const deputyDelStream = await request(app)
      .delete(`/api/v1/academics/streams/${ctx.stream._id}`)
      .set(deputyHeaders);
    expect(deputyDelStream.status).toBe(403);

    const deputyDelLa = await request(app)
      .delete(`/api/v1/academics/learning-areas/${ctx.learningArea._id}`)
      .set(deputyHeaders);
    expect(deputyDelLa.status).toBe(403);

    // SCHOOL_ADMIN blocked by referential integrity (409)
    const delStream = await request(app)
      .delete(`/api/v1/academics/streams/${ctx.stream._id}`)
      .set(adminHeaders);
    expect(delStream.status).toBe(409);
    expect(delStream.body.message).toMatch(/student/i);

    const delLa = await request(app)
      .delete(`/api/v1/academics/learning-areas/${ctx.learningArea._id}`)
      .set(adminHeaders);
    expect(delLa.status).toBe(409);
    expect(delLa.body.message).toMatch(/assessment/i);

    const delGrade = await request(app)
      .delete(`/api/v1/academics/grades/${ctx.grade._id}`)
      .set(adminHeaders);
    expect(delGrade.status).toBe(409);
    expect(delGrade.body.message).toMatch(/stream/i);

    const delStrand = await request(app)
      .delete(`/api/v1/academics/learning-areas/${ctx.learningArea._id}/strands/${strandId}`)
      .set(adminHeaders);
    expect(delStrand.status).toBe(409);
    expect(delStrand.body.message).toMatch(/assessment/i);
  });

  it('enforces stream capacity floor and cascades strand renames to assessments and portfolios', async () => {
    const ctx = await seedSchoolContext('cap');
    const adminHeaders = authHeaderFor(ctx.admin);

    // Seed has 2 active students in ctx.stream
    const lowerCapRes = await request(app)
      .patch(`/api/v1/academics/streams/${ctx.stream._id}`)
      .set(adminHeaders)
      .send({ capacity: 1 });
    expect(lowerCapRes.status).toBe(409);
    expect(lowerCapRes.body.message).toMatch(/2 active learners/i);

    const listRes = await request(app)
      .get('/api/v1/academics/streams')
      .set(adminHeaders)
      .query({ gradeId: '' });
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.streams[0].activeStudentCount).toBe(2);

    // Strand rename cascade
    const strandId = String(ctx.learningArea.strands[0]._id);
    await Assessment.create({
      schoolId: ctx.school._id,
      academicYearId: ctx.academicYear._id,
      termName: 'Term 1',
      gradeId: ctx.grade._id,
      streamId: ctx.stream._id,
      studentId: ctx.student._id,
      learningAreaId: ctx.learningArea._id,
      assessmentType: 'FORMATIVE',
      strandName: 'Numbers',
      rubric: 'EE',
      points: 4,
      assessedBy: ctx.classTeacher._id,
    });
    await PortfolioItem.create({
      schoolId: ctx.school._id,
      studentId: ctx.student._id,
      academicYearId: ctx.academicYear._id,
      termName: 'Term 1',
      learningAreaId: ctx.learningArea._id,
      strandName: 'Numbers',
      title: 'Place Value Model',
      uploadedBy: ctx.classTeacher._id,
    });

    const renameRes = await request(app)
      .patch(`/api/v1/academics/learning-areas/${ctx.learningArea._id}/strands/${strandId}`)
      .set(adminHeaders)
      .send({ name: 'Number Concepts', subStrands: ['Whole Numbers', 'Place Value'] });
    expect(renameRes.status).toBe(200);

    const updatedAssessment = await Assessment.findOne({ schoolId: ctx.school._id }).lean();
    const updatedPortfolio = await PortfolioItem.findOne({ schoolId: ctx.school._id }).lean();
    expect(updatedAssessment?.strandName).toBe('Number Concepts');
    expect(updatedPortfolio?.strandName).toBe('Number Concepts');
  });

  it('rejects cross-year overlapping term dates and blocks archiving the active academic year', async () => {
    const ctx = await seedSchoolContext('yr');
    const adminHeaders = authHeaderFor(ctx.admin);

    // Block archiving active year
    const archiveRes = await request(app)
      .patch(`/api/v1/academics/years/${ctx.academicYear._id}`)
      .set(adminHeaders)
      .send({ status: 'ARCHIVED' });
    expect(archiveRes.status).toBe(409);
    expect(archiveRes.body.message).toMatch(/Activate another academic year/i);

    // Reject overlapping active year using same Term 1 window
    const t1 = ctx.academicYear.terms[0];
    const startIso = new Date(t1.startDate).toISOString().slice(0, 10);
    const t1EndIso = new Date(new Date(t1.startDate).getTime() + 10 * 86_400_000).toISOString().slice(0, 10);
    const t2StartIso = new Date(new Date(t1.startDate).getTime() + 12 * 86_400_000).toISOString().slice(0, 10);
    const t2EndIso = new Date(new Date(t1.startDate).getTime() + 20 * 86_400_000).toISOString().slice(0, 10);
    const t3StartIso = new Date(new Date(t1.startDate).getTime() + 22 * 86_400_000).toISOString().slice(0, 10);
    const t3EndIso = new Date(new Date(t1.startDate).getTime() + 30 * 86_400_000).toISOString().slice(0, 10);

    const overlapRes = await request(app)
      .post('/api/v1/academics/years')
      .set(adminHeaders)
      .send({
        name: '2026-DUP',
        terms: [
          { name: 'Term 1', startDate: startIso, endDate: t1EndIso },
          { name: 'Term 2', startDate: t2StartIso, endDate: t2EndIso },
          { name: 'Term 3', startDate: t3StartIso, endDate: t3EndIso },
        ],
      });
    expect(overlapRes.status).toBe(409);
    expect(overlapRes.body.message).toMatch(/overlap/i);
  });

  it('authorizes a SUBJECT_TEACHER assigned as classTeacherId for DAILY roll call and classTeacherRemark, but restricts unassigned subjects', async () => {
    const ctx = await seedSchoolContext('h1');
    const subjectHeaders = authHeaderFor(ctx.subjectTeacher);

    // Create an unassigned learning area in Junior School
    const unassignedLa = await LearningArea.create({
      schoolId: ctx.school._id,
      name: 'Integrated Science',
      code: 'INT-SCI',
      level: 'JUNIOR_SCHOOL',
      isCore: true,
      strands: [],
    });

    // Assign SUBJECT_TEACHER as class tutor on ctx.stream
    await Stream.updateOne(
      { _id: ctx.stream._id, schoolId: ctx.school._id },
      { $set: { classTeacherId: ctx.subjectTeacher._id } },
    );

    const today = eatTodayIso();

    // DAILY roll call allowed for class tutor SUBJECT_TEACHER
    const dailyRes = await request(app)
      .post('/api/v1/attendance/bulk-upsert')
      .set(subjectHeaders)
      .send({
        streamId: String(ctx.stream._id),
        date: today,
        session: 'DAILY',
        records: [{ studentId: String(ctx.student._id), status: 'PRESENT' }],
      });
    expect(dailyRes.status).toBe(200);

    // classTeacherRemark allowed for class tutor SUBJECT_TEACHER
    const remarkRes = await request(app)
      .put(`/api/v1/assessments/report-card/${ctx.student._id}/remarks`)
      .set(subjectHeaders)
      .send({
        academicYearId: String(ctx.academicYear._id),
        termName: 'Term 1',
        classTeacherRemark: 'Consistently engaged in class.',
      });
    expect(remarkRes.status).toBe(200);

    // headTeacherRemark still forbidden (403)
    const headRemarkRes = await request(app)
      .put(`/api/v1/assessments/report-card/${ctx.student._id}/remarks`)
      .set(subjectHeaders)
      .send({
        academicYearId: String(ctx.academicYear._id),
        termName: 'Term 1',
        headTeacherRemark: 'Unauthorized edit',
      });
    expect(headRemarkRes.status).toBe(403);

    // Unassigned learning area LESSON attendance still forbidden (403)
    const unassignedLessonRes = await request(app)
      .post('/api/v1/attendance/bulk-upsert')
      .set(subjectHeaders)
      .send({
        streamId: String(ctx.stream._id),
        date: today,
        session: 'LESSON',
        learningAreaId: String(unassignedLa._id),
        records: [{ studentId: String(ctx.student._id), status: 'PRESENT' }],
      });
    expect(unassignedLessonRes.status).toBe(403);

    // Unassigned learning area assessment grid still forbidden (403)
    const unassignedGridRes = await request(app)
      .get('/api/v1/assessments/grid')
      .set(subjectHeaders)
      .query({
        academicYearId: String(ctx.academicYear._id),
        termName: 'Term 1',
        streamId: String(ctx.stream._id),
        learningAreaId: String(unassignedLa._id),
        assessmentType: 'FORMATIVE',
      });
    expect(unassignedGridRes.status).toBe(403);
  });
});
