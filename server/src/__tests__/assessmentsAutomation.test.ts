import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { Attendance } from '../models/Attendance';
import { LearningArea } from '../models/LearningArea';
import { Student } from '../models/Student';
import { TermReport } from '../models/TermReport';
import {
  authHeaderFor,
  clearTestDb,
  connectTestDb,
  disconnectTestDb,
  seedSchoolContext,
} from './helpers/testHarness';

const app = createApp();

describe('CBE Assessments Phase B: readiness matrix, auto-remarks, attendance summary & batch stream print', () => {
  beforeAll(async () => {
    await connectTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  it('computes stream readiness completion percentages, missing UPI count, and blocks unauthorized teachers', async () => {
    const ctx = await seedSchoolContext('rdy');

    const english = await LearningArea.create({
      schoolId: ctx.school._id,
      name: 'English',
      code: 'ENG',
      level: 'JUNIOR_SCHOOL',
      isCore: true,
      strands: [{ name: 'Reading', subStrands: ['Comprehension'] }],
    });

    // Clear UPI on otherStudent so missingUpiCount === 1.
    await Student.updateOne({ _id: ctx.otherStudent._id }, { $unset: { upi: 1 } });

    // Assess Mathematics for 1 of 2 learners (50%), English for 2 of 2 (100%).
    await request(app)
      .post('/api/v1/assessments/bulk-upsert')
      .set(authHeaderFor(ctx.admin))
      .send({
        academicYearId: String(ctx.academicYear._id),
        termName: 'Term 1',
        streamId: String(ctx.stream._id),
        learningAreaId: String(ctx.learningArea._id),
        assessmentType: 'FORMATIVE',
        strandName: 'Numbers',
        entries: [{ studentId: String(ctx.student._id), rubric: 'EE', scorePercentage: 88 }],
      });

    await request(app)
      .post('/api/v1/assessments/bulk-upsert')
      .set(authHeaderFor(ctx.admin))
      .send({
        academicYearId: String(ctx.academicYear._id),
        termName: 'Term 1',
        streamId: String(ctx.stream._id),
        learningAreaId: String(english._id),
        assessmentType: 'FORMATIVE',
        strandName: 'Reading',
        entries: [
          { studentId: String(ctx.student._id), rubric: 'ME', scorePercentage: 65 },
          { studentId: String(ctx.otherStudent._id), rubric: 'AE', scorePercentage: 42 },
        ],
      });

    // Unassigned SUBJECT_TEACHER (not classTeacher) -> 403.
    const blocked = await request(app)
      .get('/api/v1/assessments/readiness')
      .query({
        academicYearId: String(ctx.academicYear._id),
        termName: 'Term 1',
        streamId: String(ctx.stream._id),
      })
      .set(authHeaderFor(ctx.subjectTeacher));
    expect(blocked.status).toBe(403);

    // Stream's classTeacher -> 200.
    const res = await request(app)
      .get('/api/v1/assessments/readiness')
      .query({
        academicYearId: String(ctx.academicYear._id),
        termName: 'Term 1',
        streamId: String(ctx.stream._id),
      })
      .set(authHeaderFor(ctx.classTeacher));

    expect(res.status).toBe(200);
    expect(res.body.data.totalStudents).toBe(2);
    expect(res.body.data.missingUpiCount).toBe(1);

    const mathRow = res.body.data.learningAreas.find(
      (la: { code: string }) => la.code === 'MATH',
    );
    const engRow = res.body.data.learningAreas.find(
      (la: { code: string }) => la.code === 'ENG',
    );
    expect(mathRow.assessedCount).toBe(1);
    expect(mathRow.completionPercent).toBe(50);
    expect(mathRow.assignedTeacherName).toContain('SubjectTeacher');
    expect(engRow.assessedCount).toBe(2);
    expect(engRow.completionPercent).toBe(100);
  });

  it('auto-drafts only blank CBE remarks and enforces target role boundaries', async () => {
    const ctx = await seedSchoolContext('auto');

    // Pre-fill custom remark for ctx.student.
    await TermReport.create({
      schoolId: ctx.school._id,
      academicYearId: ctx.academicYear._id,
      termName: 'Term 1',
      studentId: ctx.student._id,
      gradeId: ctx.grade._id,
      streamId: ctx.stream._id,
      classTeacherRemark: 'Custom teacher comment — preserve me.',
      isPublished: false,
    });

    await request(app)
      .post('/api/v1/assessments/bulk-upsert')
      .set(authHeaderFor(ctx.admin))
      .send({
        academicYearId: String(ctx.academicYear._id),
        termName: 'Term 1',
        streamId: String(ctx.stream._id),
        learningAreaId: String(ctx.learningArea._id),
        assessmentType: 'SUMMATIVE',
        strandName: 'Numbers',
        entries: [{ studentId: String(ctx.otherStudent._id), rubric: 'EE', scorePercentage: 90 }],
      });

    // Class teacher cannot auto-draft HEAD_TEACHER remarks.
    const blockedHead = await request(app)
      .post('/api/v1/assessments/report-cards/auto-remarks')
      .set(authHeaderFor(ctx.classTeacher))
      .send({
        academicYearId: String(ctx.academicYear._id),
        termName: 'Term 1',
        streamId: String(ctx.stream._id),
        target: 'HEAD_TEACHER',
      });
    expect(blockedHead.status).toBe(403);

    // Class teacher drafts missing CLASS_TEACHER remarks.
    const drafted = await request(app)
      .post('/api/v1/assessments/report-cards/auto-remarks')
      .set(authHeaderFor(ctx.classTeacher))
      .send({
        academicYearId: String(ctx.academicYear._id),
        termName: 'Term 1',
        streamId: String(ctx.stream._id),
        target: 'CLASS_TEACHER',
      });
    expect(drafted.status).toBe(200);
    expect(drafted.body.data).toEqual({ updated: 1, skipped: 1, target: 'CLASS_TEACHER' });

    const [repA, repB] = await Promise.all([
      TermReport.findOne({ studentId: ctx.student._id, schoolId: ctx.school._id }).lean(),
      TermReport.findOne({ studentId: ctx.otherStudent._id, schoolId: ctx.school._id }).lean(),
    ]);
    expect(repA?.classTeacherRemark).toBe('Custom teacher comment — preserve me.');
    expect(repB?.classTeacherRemark).toContain(ctx.otherStudent.firstName);
    expect(repB?.classTeacherRemark).toContain('exceeds expectations');
  });

  it('includes DAILY term attendanceSummary on single report cards and returns ordered batch stream print book', async () => {
    const ctx = await seedSchoolContext('prt');

    await Attendance.create([
      {
        schoolId: ctx.school._id,
        academicYearId: ctx.academicYear._id,
        termName: 'Term 1',
        gradeId: ctx.grade._id,
        streamId: ctx.stream._id,
        studentId: ctx.student._id,
        date: '2026-01-10',
        session: 'DAILY',
        learningAreaId: null,
        status: 'PRESENT',
        markedBy: ctx.classTeacher._id,
      },
      {
        schoolId: ctx.school._id,
        academicYearId: ctx.academicYear._id,
        termName: 'Term 1',
        gradeId: ctx.grade._id,
        streamId: ctx.stream._id,
        studentId: ctx.student._id,
        date: '2026-01-11',
        session: 'DAILY',
        learningAreaId: null,
        status: 'LATE',
        markedBy: ctx.classTeacher._id,
      },
      {
        schoolId: ctx.school._id,
        academicYearId: ctx.academicYear._id,
        termName: 'Term 1',
        gradeId: ctx.grade._id,
        streamId: ctx.stream._id,
        studentId: ctx.student._id,
        date: '2026-01-12',
        session: 'DAILY',
        learningAreaId: null,
        status: 'ABSENT',
        markedBy: ctx.classTeacher._id,
      },
      // LESSON row must NOT be double-counted in DAILY attendance summary.
      {
        schoolId: ctx.school._id,
        academicYearId: ctx.academicYear._id,
        termName: 'Term 1',
        gradeId: ctx.grade._id,
        streamId: ctx.stream._id,
        studentId: ctx.student._id,
        date: '2026-01-10',
        session: 'LESSON',
        learningAreaId: ctx.learningArea._id,
        status: 'PRESENT',
        markedBy: ctx.subjectTeacher._id,
      },
    ]);

    const single = await request(app)
      .get(`/api/v1/assessments/report-card/${ctx.student._id}`)
      .query({ academicYearId: String(ctx.academicYear._id), termName: 'Term 1' })
      .set(authHeaderFor(ctx.admin));

    expect(single.status).toBe(200);
    expect(single.body.data.attendanceSummary).toEqual({
      present: 1,
      absent: 1,
      late: 1,
      excused: 0,
      totalDays: 3,
      attendanceRate: 66.7,
    });

    // Unauthorized SUBJECT_TEACHER blocked from stream batch print.
    const blocked = await request(app)
      .get('/api/v1/assessments/report-cards/stream-print')
      .query({
        academicYearId: String(ctx.academicYear._id),
        termName: 'Term 1',
        streamId: String(ctx.stream._id),
      })
      .set(authHeaderFor(ctx.subjectTeacher));
    expect(blocked.status).toBe(403);

    // Admin gets ordered batch print array with attendanceSummary attached.
    const batch = await request(app)
      .get('/api/v1/assessments/report-cards/stream-print')
      .query({
        academicYearId: String(ctx.academicYear._id),
        termName: 'Term 1',
        streamId: String(ctx.stream._id),
      })
      .set(authHeaderFor(ctx.admin));
    expect(batch.status).toBe(200);
    expect(batch.body.data.reports).toHaveLength(2);
    expect(batch.body.data.reports[0].student.admissionNumber).toBe(ctx.student.admissionNumber);
    expect(batch.body.data.reports[0].attendanceSummary.totalDays).toBe(3);
    expect(batch.body.data.reports[1].student.admissionNumber).toBe(ctx.otherStudent.admissionNumber);
  });
});
