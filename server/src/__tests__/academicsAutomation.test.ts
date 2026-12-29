import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { AcademicYear } from '../models/AcademicYear';
import { Grade } from '../models/Grade';
import { LearningArea } from '../models/LearningArea';
import { Stream } from '../models/Stream';
import { TeacherAssignment } from '../models/TeacherAssignment';
import { User } from '../models/User';
import {
  authHeaderFor,
  clearTestDb,
  connectTestDb,
  disconnectTestDb,
  seedSchoolContext,
} from './helpers/testHarness';

const app = createApp();

describe('Academic & CBE Setup — Phase B automation', () => {
  beforeAll(async () => {
    await connectTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  it('bulk-creates streams idempotently without overwriting existing streams', async () => {
    const ctx = await seedSchoolContext('blk');
    const adminHeaders = authHeaderFor(ctx.admin);

    const grade8 = await Grade.create({
      schoolId: ctx.school._id,
      name: 'Grade 8',
      order: 10,
      level: 'JUNIOR_SCHOOL',
    });

    // ctx.grade already has "North" assigned to ctx.classTeacher
    const first = await request(app)
      .post('/api/v1/academics/streams/bulk')
      .set(adminHeaders)
      .send({
        gradeIds: [String(ctx.grade._id), String(grade8._id)],
        streamNames: ['North', 'South'],
        capacity: 42,
      });
    expect(first.status).toBe(201);
    expect(first.body.data).toEqual({ created: 3, skipped: 1 });

    // Existing stream's classTeacherId is preserved untouched
    const existingNorth = await Stream.findById(ctx.stream._id).lean();
    expect(String(existingNorth?.classTeacherId)).toBe(String(ctx.classTeacher._id));
    expect(existingNorth?.capacity).toBe(40);

    // Re-running is fully idempotent
    const second = await request(app)
      .post('/api/v1/academics/streams/bulk')
      .set(adminHeaders)
      .send({
        gradeIds: [String(ctx.grade._id), String(grade8._id)],
        streamNames: ['north', 'SOUTH'],
        capacity: 45,
      });
    expect(second.status).toBe(200);
    expect(second.body.data).toEqual({ created: 0, skipped: 4 });
  });

  it('seeds KICD starter strands via seed-cbe and restores missing strands non-destructively', async () => {
    const ctx = await seedSchoolContext('kicd');
    const adminHeaders = authHeaderFor(ctx.admin);

    // Seed with starter strands enabled
    const seedRes = await request(app)
      .post('/api/v1/academics/seed-cbe')
      .set(adminHeaders)
      .send({ includeStarterStrands: true });
    expect([200, 201]).toContain(seedRes.status);
    expect(seedRes.body.data.strandsAdded).toBeGreaterThan(0);

    const jsMath = await LearningArea.findOne({
      schoolId: ctx.school._id,
      level: 'JUNIOR_SCHOOL',
      code: 'MATH',
    });
    expect(jsMath).not.toBeNull();
    expect(jsMath!.strands.length).toBeGreaterThanOrEqual(4);

    // Add a custom strand and remove one starter strand ("Algebra")
    const algebraIdx = jsMath!.strands.findIndex((s) => s.name === 'Algebra');
    expect(algebraIdx).toBeGreaterThanOrEqual(0);
    jsMath!.strands.splice(algebraIdx, 1);
    jsMath!.strands.push({ name: 'Custom School Robotics Strand', subStrands: ['Sensors'] });
    await jsMath!.save();

    // Non-destructive per-subject seed-strands restores Algebra and preserves custom strand
    const restoreRes = await request(app)
      .post(`/api/v1/academics/learning-areas/${jsMath!._id}/seed-strands`)
      .set(adminHeaders);
    expect(restoreRes.status).toBe(200);
    expect(restoreRes.body.data.added).toBe(1);

    const names = restoreRes.body.data.learningArea.strands.map((s: { name: string }) => s.name);
    expect(names).toContain('Algebra');
    expect(names).toContain('Custom School Robotics Strand');

    // Lightweight ?includeStrands=false omits strands array
    const lightRes = await request(app)
      .get('/api/v1/academics/learning-areas')
      .set(adminHeaders)
      .query({ includeStrands: 'false' });
    expect(lightRes.status).toBe(200);
    expect(lightRes.body.data.learningAreas[0].strands).toBeUndefined();
  });

  it('detects suggestedTerm in GET /academics/current when today (EAT) falls in a different term', async () => {
    const ctx = await seedSchoolContext('term');
    const adminHeaders = authHeaderFor(ctx.admin);

    // In seedSchoolContext, today (EAT) falls inside Term 1. Set Term 2 as current instead.
    await AcademicYear.updateOne(
      { _id: ctx.academicYear._id, schoolId: ctx.school._id },
      {
        $set: {
          'terms.0.isCurrent': false,
          'terms.1.isCurrent': true,
          'terms.2.isCurrent': false,
        },
      },
    );

    const res = await request(app).get('/api/v1/academics/current').set(adminHeaders);
    expect(res.status).toBe(200);
    expect(res.body.data.term.name).toBe('Term 2');
    expect(res.body.data.suggestedTerm).not.toBeNull();
    expect(res.body.data.suggestedTerm.name).toBe('Term 1');
  });

  it('rolls over to a new academic year and clones only active teacher assignments', async () => {
    const ctx = await seedSchoolContext('roll');
    const adminHeaders = authHeaderFor(ctx.admin);

    // Add a second learning area assigned to a deactivated teacher
    const sci = await LearningArea.create({
      schoolId: ctx.school._id,
      name: 'Integrated Science',
      code: 'INT-SCI',
      level: 'JUNIOR_SCHOOL',
      isCore: true,
      strands: [],
    });

    const inactiveTeacher = await User.create({
      schoolId: ctx.school._id,
      firstName: 'Retired',
      lastName: 'Teacher',
      email: 'retired@roll.ac.ke',
      passwordHash: 'hashed-not-used',
      role: 'SUBJECT_TEACHER',
      isActive: false,
      tokenVersion: 0,
      mustChangePassword: false,
    });

    await TeacherAssignment.create({
      schoolId: ctx.school._id,
      academicYearId: ctx.academicYear._id,
      teacherId: inactiveTeacher._id,
      gradeId: ctx.grade._id,
      streamId: ctx.stream._id,
      learningAreaId: sci._id,
    });

    // Rollover 2026 -> 2027 with non-overlapping future dates
    const rollRes = await request(app)
      .post('/api/v1/academics/years/rollover')
      .set(adminHeaders)
      .send({
        sourceYearId: String(ctx.academicYear._id),
        newYearName: '2027',
        terms: [
          { name: 'Term 1', startDate: '2028-01-10', endDate: '2028-04-05' },
          { name: 'Term 2', startDate: '2028-05-01', endDate: '2028-08-05' },
          { name: 'Term 3', startDate: '2028-09-01', endDate: '2028-11-10' },
        ],
        setAsActive: true,
        cloneTeacherAssignments: true,
      });

    expect(rollRes.status).toBe(201);
    expect(rollRes.body.data.year.isCurrent).toBe(true);
    expect(rollRes.body.data.clonedAssignmentsCount).toBe(1);

    const prevYear = await AcademicYear.findById(ctx.academicYear._id).lean();
    expect(prevYear?.isCurrent).toBe(false);

    const cloned = await TeacherAssignment.find({
      schoolId: ctx.school._id,
      academicYearId: rollRes.body.data.year._id,
    }).lean();
    expect(cloned).toHaveLength(1);
    expect(String(cloned[0].teacherId)).toBe(String(ctx.subjectTeacher._id));
  });
});
