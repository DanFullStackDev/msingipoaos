import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { Grade } from '../models/Grade';
import { LearningArea } from '../models/LearningArea';
import { Stream } from '../models/Stream';
import { Student } from '../models/Student';
import { User } from '../models/User';
import {
  authHeaderFor,
  clearTestDb,
  connectTestDb,
  disconnectTestDb,
  seedSchoolContext,
} from './helpers/testHarness';

const app = createApp();

describe('CBE Assessments Phase A: publish locks, historical snapshots, KNEC scope & validation', () => {
  beforeAll(async () => {
    await connectTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  it('locks bulk assessment writes and teacher remarks once report cards are published', async () => {
    const ctx = await seedSchoolContext('pubL');

    // Initial draft save works.
    const saveDraft = await request(app)
      .post('/api/v1/assessments/bulk-upsert')
      .set(authHeaderFor(ctx.classTeacher))
      .send({
        academicYearId: String(ctx.academicYear._id),
        termName: 'Term 1',
        streamId: String(ctx.stream._id),
        learningAreaId: String(ctx.learningArea._id),
        assessmentType: 'FORMATIVE',
        strandName: 'Numbers',
        entries: [{ studentId: String(ctx.student._id), rubric: 'ME', scorePercentage: 70 }],
      });
    expect(saveDraft.status).toBe(200);

    // Draft remark save by class teacher works.
    const remarkDraft = await request(app)
      .put(`/api/v1/assessments/report-card/${ctx.student._id}/remarks`)
      .set(authHeaderFor(ctx.classTeacher))
      .send({
        academicYearId: String(ctx.academicYear._id),
        termName: 'Term 1',
        classTeacherRemark: 'Consistent progress.',
      });
    expect(remarkDraft.status).toBe(200);

    // Publish stream reports.
    const pub = await request(app)
      .post('/api/v1/assessments/report-cards/publish')
      .set(authHeaderFor(ctx.admin))
      .send({
        academicYearId: String(ctx.academicYear._id),
        termName: 'Term 1',
        streamId: String(ctx.stream._id),
        isPublished: true,
      });
    expect(pub.status).toBe(200);

    // Grid reports isPublished: true per row.
    const gridRes = await request(app)
      .get('/api/v1/assessments/grid')
      .query({
        academicYearId: String(ctx.academicYear._id),
        termName: 'Term 1',
        streamId: String(ctx.stream._id),
        learningAreaId: String(ctx.learningArea._id),
        assessmentType: 'FORMATIVE',
        strandName: 'Numbers',
      })
      .set(authHeaderFor(ctx.classTeacher));
    expect(gridRes.status).toBe(200);
    const row = gridRes.body.data.rows.find(
      (r: { student: { _id: string } }) => r.student._id === String(ctx.student._id),
    );
    expect(row.isPublished).toBe(true);

    // Editing assessments while published -> 409.
    const blockedUpsert = await request(app)
      .post('/api/v1/assessments/bulk-upsert')
      .set(authHeaderFor(ctx.admin))
      .send({
        academicYearId: String(ctx.academicYear._id),
        termName: 'Term 1',
        streamId: String(ctx.stream._id),
        learningAreaId: String(ctx.learningArea._id),
        assessmentType: 'FORMATIVE',
        strandName: 'Numbers',
        entries: [{ studentId: String(ctx.student._id), rubric: 'EE', scorePercentage: 90 }],
      });
    expect(blockedUpsert.status).toBe(409);

    // Teacher editing remarks while published -> 409.
    const blockedRemark = await request(app)
      .put(`/api/v1/assessments/report-card/${ctx.student._id}/remarks`)
      .set(authHeaderFor(ctx.classTeacher))
      .send({
        academicYearId: String(ctx.academicYear._id),
        termName: 'Term 1',
        classTeacherRemark: 'Silently altered.',
      });
    expect(blockedRemark.status).toBe(409);

    // Unpublish -> editing works again.
    const unpub = await request(app)
      .post('/api/v1/assessments/report-cards/publish')
      .set(authHeaderFor(ctx.admin))
      .send({
        academicYearId: String(ctx.academicYear._id),
        termName: 'Term 1',
        streamId: String(ctx.stream._id),
        isPublished: false,
      });
    expect(unpub.status).toBe(200);

    const retryUpsert = await request(app)
      .post('/api/v1/assessments/bulk-upsert')
      .set(authHeaderFor(ctx.classTeacher))
      .send({
        academicYearId: String(ctx.academicYear._id),
        termName: 'Term 1',
        streamId: String(ctx.stream._id),
        learningAreaId: String(ctx.learningArea._id),
        assessmentType: 'FORMATIVE',
        strandName: 'Numbers',
        entries: [{ studentId: String(ctx.student._id), rubric: 'EE', scorePercentage: 88 }],
      });
    expect(retryUpsert.status).toBe(200);
  });

  it('preserves historical grade, stream, and class teacher after promotion and graduation', async () => {
    const ctx = await seedSchoolContext('hist');

    // Save Term 1 assessment for both students while in Grade 7 North.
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
        entries: [
          { studentId: String(ctx.student._id), rubric: 'EE', scorePercentage: 86 },
          { studentId: String(ctx.otherStudent._id), rubric: 'ME', scorePercentage: 68 },
        ],
      });

    await request(app)
      .post('/api/v1/assessments/report-cards/publish')
      .set(authHeaderFor(ctx.admin))
      .send({
        academicYearId: String(ctx.academicYear._id),
        termName: 'Term 1',
        streamId: String(ctx.stream._id),
        isPublished: true,
      });

    // Create Grade 8 East with a different class teacher and promote/graduate students.
    const g8 = await Grade.create({
      schoolId: ctx.school._id,
      name: 'Grade 8',
      order: 10,
      level: 'JUNIOR_SCHOOL',
    });
    const newTeacher = await User.create({
      schoolId: ctx.school._id,
      firstName: 'New',
      lastName: 'Tutor',
      email: 'newtutor@hist.ac.ke',
      passwordHash: ctx.admin.passwordHash,
      role: 'CLASS_TEACHER',
      isActive: true,
    });
    const g8Stream = await Stream.create({
      schoolId: ctx.school._id,
      gradeId: g8._id,
      name: 'East',
      classTeacherId: newTeacher._id,
      capacity: 40,
    });

    await Student.updateOne(
      { _id: ctx.student._id },
      { $set: { currentGradeId: g8._id, currentStreamId: g8Stream._id } },
    );
    await Student.updateOne({ _id: ctx.otherStudent._id }, { $set: { status: 'GRADUATED' } });

    // Archived Term 1 report card STILL shows Grade 7 North and original class teacher.
    const rcRes = await request(app)
      .get(`/api/v1/assessments/report-card/${ctx.student._id}`)
      .query({ academicYearId: String(ctx.academicYear._id), termName: 'Term 1' })
      .set(authHeaderFor(ctx.parent));
    expect(rcRes.status).toBe(200);
    expect(rcRes.body.data.student.currentGradeId.name).toBe('Grade 7');
    expect(rcRes.body.data.student.currentStreamId.name).toBe('North');
    expect(rcRes.body.data.student.currentStreamId.classTeacherId._id).toBe(String(ctx.classTeacher._id));

    // Historical Grade 7 North grid and report-cards list STILL include promoted & graduated learners.
    const gridRes = await request(app)
      .get('/api/v1/assessments/grid')
      .query({
        academicYearId: String(ctx.academicYear._id),
        termName: 'Term 1',
        streamId: String(ctx.stream._id),
        learningAreaId: String(ctx.learningArea._id),
        assessmentType: 'SUMMATIVE',
        strandName: 'Numbers',
      })
      .set(authHeaderFor(ctx.admin));
    expect(gridRes.status).toBe(200);
    expect(gridRes.body.data.rows).toHaveLength(2);

    const listRes = await request(app)
      .get('/api/v1/assessments/report-cards')
      .query({
        academicYearId: String(ctx.academicYear._id),
        termName: 'Term 1',
        gradeId: String(ctx.grade._id),
        streamId: String(ctx.stream._id),
      })
      .set(authHeaderFor(ctx.admin));
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.rows).toHaveLength(2);
  });

  it('scopes SUBJECT_TEACHER KNEC CSV export to assigned learning areas only', async () => {
    const ctx = await seedSchoolContext('knec');
    const english = await LearningArea.create({
      schoolId: ctx.school._id,
      name: 'English',
      code: 'ENG',
      level: 'JUNIOR_SCHOOL',
      isCore: true,
      strands: [{ name: 'Reading', subStrands: ['Comprehension'] }],
    });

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
        entries: [{ studentId: String(ctx.student._id), rubric: 'EE', scorePercentage: 92 }],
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
        entries: [{ studentId: String(ctx.student._id), rubric: 'AE', scorePercentage: 45 }],
      });

    // SUBJECT_TEACHER (assigned to Mathematics only) sees Mathematics and NOT English.
    const stCsv = await request(app)
      .get('/api/v1/assessments/export/knec')
      .query({
        academicYearId: String(ctx.academicYear._id),
        termName: 'Term 1',
        gradeId: String(ctx.grade._id),
        streamId: String(ctx.stream._id),
      })
      .set(authHeaderFor(ctx.subjectTeacher));
    expect(stCsv.status).toBe(200);
    expect(stCsv.text.startsWith('\uFEFF')).toBe(true);
    expect(stCsv.text).toContain('Mathematics');
    expect(stCsv.text).not.toContain('English');

    // ADMIN and stream CLASS_TEACHER see both learning areas, sorted alphabetically (English before Mathematics).
    const adminCsv = await request(app)
      .get('/api/v1/assessments/export/knec')
      .query({
        academicYearId: String(ctx.academicYear._id),
        termName: 'Term 1',
        gradeId: String(ctx.grade._id),
        streamId: String(ctx.stream._id),
      })
      .set(authHeaderFor(ctx.admin));
    expect(adminCsv.status).toBe(200);
    expect(adminCsv.text.indexOf('English')).toBeGreaterThan(-1);
    expect(adminCsv.text.indexOf('Mathematics')).toBeGreaterThan(-1);
    expect(adminCsv.text.indexOf('English')).toBeLessThan(adminCsv.text.indexOf('Mathematics'));

    const ctCsv = await request(app)
      .get('/api/v1/assessments/export/knec')
      .query({
        academicYearId: String(ctx.academicYear._id),
        termName: 'Term 1',
        gradeId: String(ctx.grade._id),
        streamId: String(ctx.stream._id),
      })
      .set(authHeaderFor(ctx.classTeacher));
    expect(ctCsv.status).toBe(200);
    expect(ctCsv.text).toContain('English');
    expect(ctCsv.text).toContain('Mathematics');
  });

  it('rejects invalid strandName on assessments & portfolios and paginates GET /portfolios', async () => {
    const ctx = await seedSchoolContext('val');

    const badAssessment = await request(app)
      .post('/api/v1/assessments/bulk-upsert')
      .set(authHeaderFor(ctx.admin))
      .send({
        academicYearId: String(ctx.academicYear._id),
        termName: 'Term 1',
        streamId: String(ctx.stream._id),
        learningAreaId: String(ctx.learningArea._id),
        assessmentType: 'FORMATIVE',
        strandName: 'Fake Nonexistent Strand',
        entries: [{ studentId: String(ctx.student._id), rubric: 'ME' }],
      });
    expect(badAssessment.status).toBe(400);

    const badPortfolio = await request(app)
      .post('/api/v1/assessments/portfolios')
      .set(authHeaderFor(ctx.admin))
      .send({
        studentId: String(ctx.student._id),
        academicYearId: String(ctx.academicYear._id),
        termName: 'Term 1',
        learningAreaId: String(ctx.learningArea._id),
        strandName: 'Fake Strand',
        title: 'Invalid Strand Item',
      });
    expect(badPortfolio.status).toBe(400);

    // Seed 3 valid portfolio items and verify pagination.
    for (let i = 1; i <= 3; i++) {
      const ok = await request(app)
        .post('/api/v1/assessments/portfolios')
        .set(authHeaderFor(ctx.admin))
        .send({
          studentId: String(ctx.student._id),
          academicYearId: String(ctx.academicYear._id),
          termName: 'Term 1',
          learningAreaId: String(ctx.learningArea._id),
          strandName: 'Numbers',
          title: `Model Project ${i}`,
          evidenceUrl: `https://example.com/project-${i}.jpg`,
        });
      expect(ok.status).toBe(201);
    }

    const page1 = await request(app)
      .get('/api/v1/assessments/portfolios')
      .query({ page: 1, limit: 2 })
      .set(authHeaderFor(ctx.admin));
    expect(page1.status).toBe(200);
    expect(page1.body.data.items).toHaveLength(2);
    expect(page1.body.data.pagination).toEqual({
      page: 1,
      limit: 2,
      total: 3,
      totalPages: 2,
    });
  });
});
