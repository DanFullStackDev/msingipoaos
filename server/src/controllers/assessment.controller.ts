import { Request, Response } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import {
  ASSESSMENT_TYPES,
  AssessmentType,
  CbeRubric,
  pointsToRubric,
  RUBRIC_LABELS,
  RUBRIC_POINTS,
  TERM_NAMES,
  TermName,
} from '../constants';
import { AcademicYear } from '../models/AcademicYear';
import { Assessment } from '../models/Assessment';
import { Grade } from '../models/Grade';
import { LearningArea } from '../models/LearningArea';
import { PortfolioItem } from '../models/PortfolioItem';
import { School } from '../models/School';
import { Stream } from '../models/Stream';
import { Student } from '../models/Student';
import { TeacherAssignment } from '../models/TeacherAssignment';
import { TermReport } from '../models/TermReport';
import { AppError, asyncHandler } from '../utils/http';
import { getTeacherAssignedStreamIds } from '../utils/teacherScope';
import { getSchoolId, toObjectId } from '../utils/tenant';
import {
  bulkUpsertAssessmentsSchema,
  createPortfolioSchema,
  publishReportsSchema,
  updateReportRemarksSchema,
} from '../validators/assessment.validators';

const round2 = (n: number) => Math.round(n * 100) / 100;

async function resolveYearAndTerm(schoolId: Types.ObjectId, yearId?: string, termName?: string) {
  const yearQuery = yearId
    ? { _id: toObjectId(yearId, 'academic year'), schoolId }
    : { schoolId, isCurrent: true };
  const year = await AcademicYear.findOne(yearQuery).select('_id name terms').lean();
  if (!year) {
    throw new AppError(
      400,
      yearId
        ? 'Academic year not found'
        : 'Activate an academic year in Academics before recording or viewing assessments',
    );
  }
  const activeTerm = year.terms.find((t) => t.isCurrent)?.name ?? 'Term 1';
  const resolvedTerm: TermName =
    termName && TERM_NAMES.includes(termName as TermName) ? (termName as TermName) : activeTerm;
  return { year: { _id: year._id, name: year.name }, termName: resolvedTerm };
}

async function getParentStudentIds(schoolId: Types.ObjectId, userId: string): Promise<Types.ObjectId[]> {
  const rows = await Student.find({
    schoolId,
    'guardians.parentUserId': toObjectId(userId, 'user'),
  })
    .select('_id')
    .lean();
  return rows.map((r) => r._id);
}

/**
 * Enforces teacher-level RBAC:
 * - SCHOOL_ADMIN / DEPUTY_HEAD: all streams and learning areas in the school.
 * - CLASS_TEACHER: streams where assigned as classTeacherId OR via TeacherAssignment.
 * - SUBJECT_TEACHER: only stream + learningArea pairs assigned in TeacherAssignment for that year.
 */
async function assertTeacherScope(
  req: Request,
  ctx: {
    schoolId: Types.ObjectId;
    academicYearId: Types.ObjectId;
    streamId: Types.ObjectId;
    learningAreaId: Types.ObjectId;
  },
) {
  const role = req.user!.role;
  if (role === 'SCHOOL_ADMIN' || role === 'DEPUTY_HEAD') return;

  const teacherId = toObjectId(req.user!.userId, 'user');

  if (role === 'CLASS_TEACHER') {
    const [isClassTeacher, isAssigned] = await Promise.all([
      Stream.exists({ _id: ctx.streamId, schoolId: ctx.schoolId, classTeacherId: teacherId }),
      TeacherAssignment.exists({
        schoolId: ctx.schoolId,
        academicYearId: ctx.academicYearId,
        streamId: ctx.streamId,
        learningAreaId: ctx.learningAreaId,
        teacherId,
      }),
    ]);
    if (isClassTeacher || isAssigned) return;
    throw new AppError(403, 'You are not assigned as the class or subject teacher for this stream');
  }

  if (role === 'SUBJECT_TEACHER') {
    const isAssigned = await TeacherAssignment.exists({
      schoolId: ctx.schoolId,
      academicYearId: ctx.academicYearId,
      streamId: ctx.streamId,
      learningAreaId: ctx.learningAreaId,
      teacherId,
    });
    if (isAssigned) return;
    throw new AppError(403, 'You are not assigned to teach this learning area in the selected stream');
  }

  throw new AppError(403, 'You do not have permission to assess this stream');
}

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return String(value);
  let str = String(value);
  // Neutralize CSV formula injection in spreadsheet apps.
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

// ------------------------------------------------------------------ Entry Grid

export const getAssessmentGrid = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);

  const yearId = typeof req.query.academicYearId === 'string' ? req.query.academicYearId : '';
  const termRaw = typeof req.query.termName === 'string' ? req.query.termName : '';
  const streamIdRaw = typeof req.query.streamId === 'string' ? req.query.streamId : '';
  const learningAreaIdRaw = typeof req.query.learningAreaId === 'string' ? req.query.learningAreaId : '';
  const typeRaw = typeof req.query.assessmentType === 'string' && req.query.assessmentType ? req.query.assessmentType : 'FORMATIVE';
  const strandName = typeof req.query.strandName === 'string' ? req.query.strandName.trim() : '';

  if (!yearId || !streamIdRaw || !learningAreaIdRaw) {
    throw new AppError(400, 'academicYearId, streamId, and learningAreaId are required');
  }
  if (!TERM_NAMES.includes(termRaw as TermName)) {
    throw new AppError(400, 'Valid termName is required');
  }
  if (!ASSESSMENT_TYPES.includes(typeRaw as AssessmentType)) {
    throw new AppError(400, 'Invalid assessmentType');
  }

  const academicYearId = toObjectId(yearId, 'academic year');
  const streamId = toObjectId(streamIdRaw, 'stream');
  const learningAreaId = toObjectId(learningAreaIdRaw, 'learning area');
  const termName = termRaw as TermName;
  const assessmentType = typeRaw as AssessmentType;

  const [year, stream, learningArea] = await Promise.all([
    AcademicYear.findOne({ _id: academicYearId, schoolId }).select('_id name').lean(),
    Stream.findOne({ _id: streamId, schoolId })
      .populate('gradeId', 'name level order')
      .lean(),
    LearningArea.findOne({ _id: learningAreaId, schoolId }).select('_id name code level strands').lean(),
  ]);

  if (!year) throw new AppError(404, 'Academic year not found');
  if (!stream) throw new AppError(404, 'Stream not found');
  if (!learningArea) throw new AppError(404, 'Learning area not found');

  const grade = stream.gradeId as unknown as { _id: Types.ObjectId; name: string; level: string; order: number };
  if (!grade || learningArea.level !== grade.level) {
    throw new AppError(400, `${learningArea.name} does not match the CBE level of ${grade?.name ?? 'this grade'}`);
  }

  await assertTeacherScope(req, { schoolId, academicYearId, streamId, learningAreaId });

  const [students, assessments] = await Promise.all([
    Student.find({ schoolId, currentStreamId: streamId, status: 'ACTIVE' })
      .select('admissionNumber upi firstName middleName lastName gender')
      .sort({ admissionNumber: 1 })
      .lean(),
    Assessment.find({
      schoolId,
      academicYearId,
      termName,
      streamId,
      learningAreaId,
      assessmentType,
      strandName,
    }).lean(),
  ]);

  const byStudent = new Map(assessments.map((a) => [String(a.studentId), a]));

  res.json({
    success: true,
    data: {
      meta: {
        academicYear: year,
        termName,
        grade: { _id: grade._id, name: grade.name, level: grade.level },
        stream: { _id: stream._id, name: stream.name },
        learningArea,
        assessmentType,
        strandName,
      },
      rows: students.map((student) => ({
        student,
        assessment: byStudent.get(String(student._id)) ?? null,
      })),
    },
  });
});

export const bulkUpsertAssessments = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const input = req.body as z.infer<typeof bulkUpsertAssessmentsSchema>;

  const academicYearId = toObjectId(input.academicYearId, 'academic year');
  const streamId = toObjectId(input.streamId, 'stream');
  const learningAreaId = toObjectId(input.learningAreaId, 'learning area');
  const assessedBy = toObjectId(req.user!.userId, 'user');
  const strandName = input.strandName ?? '';

  const [year, stream, learningArea] = await Promise.all([
    AcademicYear.findOne({ _id: academicYearId, schoolId }).select('_id').lean(),
    Stream.findOne({ _id: streamId, schoolId }).populate('gradeId', 'level name').lean(),
    LearningArea.findOne({ _id: learningAreaId, schoolId }).select('_id level name').lean(),
  ]);
  if (!year) throw new AppError(404, 'Academic year not found');
  if (!stream) throw new AppError(404, 'Stream not found');
  if (!learningArea) throw new AppError(404, 'Learning area not found');

  const grade = stream.gradeId as unknown as { _id: Types.ObjectId; level: string; name: string };
  if (!grade || learningArea.level !== grade.level) {
    throw new AppError(400, `${learningArea.name} does not match the CBE level of ${grade?.name ?? 'this grade'}`);
  }

  await assertTeacherScope(req, { schoolId, academicYearId, streamId, learningAreaId });

  const uniqueStudentIds = [...new Set(input.entries.map((e) => e.studentId))].map((id) =>
    toObjectId(id, 'student'),
  );
  const validStudents = await Student.find({
    schoolId,
    currentStreamId: streamId,
    _id: { $in: uniqueStudentIds },
  })
    .select('_id')
    .lean();

  if (validStudents.length !== uniqueStudentIds.length) {
    throw new AppError(400, 'One or more students do not belong to the selected stream in this school');
  }

  const ops = input.entries.map((entry) => {
    const studentId = toObjectId(entry.studentId, 'student');
    const setFields: Record<string, unknown> = {
      gradeId: grade._id,
      streamId,
      rubric: entry.rubric,
      points: RUBRIC_POINTS[entry.rubric],
      assessedBy,
      ...(input.subStrandName ? { subStrandName: input.subStrandName } : {}),
    };
    const unsetFields: Record<string, 1> = {};

    if (entry.scorePercentage === null) unsetFields.scorePercentage = 1;
    else if (entry.scorePercentage !== undefined) setFields.scorePercentage = entry.scorePercentage;

    if (entry.teacherRemark === null) unsetFields.teacherRemark = 1;
    else if (entry.teacherRemark !== undefined) setFields.teacherRemark = entry.teacherRemark;

    const updateDoc: Record<string, unknown> = { $set: setFields };
    if (Object.keys(unsetFields).length > 0) updateDoc.$unset = unsetFields;

    return {
      updateOne: {
        filter: {
          schoolId,
          academicYearId,
          termName: input.termName,
          studentId,
          learningAreaId,
          assessmentType: input.assessmentType,
          strandName,
        },
        update: updateDoc,
        upsert: true,
      },
    };
  });

  const result = await Assessment.bulkWrite(ops, { ordered: false });

  res.json({
    success: true,
    message: `Saved ${input.entries.length} assessment${input.entries.length === 1 ? '' : 's'}`,
    data: {
      upsertedCount: result.upsertedCount,
      modifiedCount: result.modifiedCount,
      matchedCount: result.matchedCount,
      totalSaved: input.entries.length,
    },
  });
});

// ---------------------------------------------------------------- Report Cards

export const listReportCards = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);

  // PARENT view: only linked children's published report cards.
  if (req.user!.role === 'PARENT') {
    const childIds = await getParentStudentIds(schoolId, req.user!.userId);
    if (childIds.length === 0) {
      res.json({ success: true, data: { children: [], publishedReports: [] } });
      return;
    }

    const [children, publishedReports] = await Promise.all([
      Student.find({ schoolId, _id: { $in: childIds } })
        .select('firstName middleName lastName admissionNumber upi currentGradeId currentStreamId')
        .populate('currentGradeId', 'name level')
        .populate('currentStreamId', 'name')
        .lean(),
      TermReport.find({ schoolId, studentId: { $in: childIds }, isPublished: true })
        .populate('academicYearId', 'name')
        .populate({
          path: 'studentId',
          select: 'firstName middleName lastName admissionNumber upi currentGradeId currentStreamId',
          populate: [
            { path: 'currentGradeId', select: 'name level' },
            { path: 'currentStreamId', select: 'name' },
          ],
        })
        .sort({ updatedAt: -1 })
        .lean(),
    ]);

    res.json({ success: true, data: { children, publishedReports } });
    return;
  }

  // Staff view: learners in a stream/grade merged with TermReport status & assessed subject count.
  const yearParam = typeof req.query.academicYearId === 'string' ? req.query.academicYearId : undefined;
  const termParam = typeof req.query.termName === 'string' ? req.query.termName : undefined;
  const { year, termName } = await resolveYearAndTerm(schoolId, yearParam, termParam);

  const studentFilter: Record<string, unknown> = { schoolId, status: 'ACTIVE' };
  if (typeof req.query.gradeId === 'string' && req.query.gradeId !== '') {
    studentFilter.currentGradeId = toObjectId(req.query.gradeId, 'grade');
  }
  const isTeacher = req.user!.role === 'CLASS_TEACHER' || req.user!.role === 'SUBJECT_TEACHER';
  const allowedStreamIds = isTeacher
    ? await getTeacherAssignedStreamIds(schoolId, req.user!.role, req.user!.userId, year._id)
    : null;

  if (typeof req.query.streamId === 'string' && req.query.streamId !== '') {
    const requestedStreamId = toObjectId(req.query.streamId, 'stream');
    if (allowedStreamIds && !allowedStreamIds.some((id) => id.equals(requestedStreamId))) {
      throw new AppError(403, 'You are not assigned to view report cards for this stream');
    }
    studentFilter.currentStreamId = requestedStreamId;
  } else if (allowedStreamIds) {
    studentFilter.currentStreamId = { $in: allowedStreamIds };
  }

  const students = await Student.find(studentFilter)
    .select('admissionNumber upi firstName middleName lastName currentGradeId currentStreamId')
    .populate('currentGradeId', 'name level')
    .populate('currentStreamId', 'name')
    .sort({ admissionNumber: 1 })
    .lean();

  const studentIds = students.map((s) => s._id);

  const [reports, counts] =
    studentIds.length > 0
      ? await Promise.all([
          TermReport.find({
            schoolId,
            academicYearId: year._id,
            termName,
            studentId: { $in: studentIds },
          }).lean(),
          Assessment.aggregate<{ _id: Types.ObjectId; areas: Types.ObjectId[] }>([
            {
              $match: {
                schoolId,
                academicYearId: year._id,
                termName,
                studentId: { $in: studentIds },
              },
            },
            {
              $group: {
                _id: '$studentId',
                areas: { $addToSet: '$learningAreaId' },
              },
            },
          ]),
        ])
      : [[], []];

  const reportMap = new Map(reports.map((r) => [String(r.studentId), r]));
  const areaCountMap = new Map(counts.map((c) => [String(c._id), c.areas.length]));

  res.json({
    success: true,
    data: {
      academicYear: year,
      termName,
      rows: students.map((student) => ({
        student,
        termReport: reportMap.get(String(student._id)) ?? null,
        assessedLearningAreas: areaCountMap.get(String(student._id)) ?? 0,
      })),
    },
  });
});

export const getReportCard = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const studentId = toObjectId(req.params.studentId, 'student');
  const yearParam = typeof req.query.academicYearId === 'string' ? req.query.academicYearId : undefined;
  const termParam = typeof req.query.termName === 'string' ? req.query.termName : undefined;

  const { year, termName } = await resolveYearAndTerm(schoolId, yearParam, termParam);

  const [school, student, termReport] = await Promise.all([
    School.findById(schoolId).select('name code email phone address logoUrl').lean(),
    Student.findOne({ _id: studentId, schoolId })
      .populate('currentGradeId', 'name level')
      .populate({
        path: 'currentStreamId',
        select: 'name classTeacherId',
        populate: { path: 'classTeacherId', select: 'firstName lastName' },
      })
      .lean(),
    TermReport.findOne({ schoolId, academicYearId: year._id, termName, studentId }).lean(),
  ]);

  if (!student) throw new AppError(404, 'Student not found');

  if (req.user!.role === 'PARENT') {
    const isParent = student.guardians.some((g) => String(g.parentUserId) === req.user!.userId);
    if (!isParent) throw new AppError(403, 'You do not have permission to view this report card');
    if (!termReport?.isPublished) {
      throw new AppError(403, 'This report card has not been published yet');
    }
  } else if (req.user!.role === 'CLASS_TEACHER' || req.user!.role === 'SUBJECT_TEACHER') {
    const allowedStreamIds = await getTeacherAssignedStreamIds(
      schoolId,
      req.user!.role,
      req.user!.userId,
      year._id,
    );
    const currentStreamObj = student.currentStreamId as unknown as { _id?: Types.ObjectId } | null;
    const inAllowedCurrentStream = Boolean(
      currentStreamObj?._id && allowedStreamIds.some((id) => id.equals(currentStreamObj._id!)),
    );
    const hasScopedTermAssessment =
      !inAllowedCurrentStream && allowedStreamIds.length > 0
        ? Boolean(
            await Assessment.exists({
              schoolId,
              academicYearId: year._id,
              termName,
              studentId,
              streamId: { $in: allowedStreamIds },
            }),
          )
        : false;
    if (!inAllowedCurrentStream && !hasScopedTermAssessment) {
      throw new AppError(403, 'You do not have permission to view this learner’s report card');
    }
  }

  const assessments = await Assessment.find({
    schoolId,
    academicYearId: year._id,
    termName,
    studentId,
  })
    .populate('learningAreaId', 'name code level isCore')
    .sort({ createdAt: 1 })
    .lean();

  const grouped = new Map<
    string,
    {
      learningArea: { _id: Types.ObjectId; name: string; code: string; level: string; isCore: boolean };
      entries: typeof assessments;
    }
  >();

  for (const a of assessments) {
    const la = a.learningAreaId as unknown as {
      _id: Types.ObjectId;
      name: string;
      code: string;
      level: string;
      isCore: boolean;
    };
    if (!la) continue;
    const key = String(la._id);
    const bucket = grouped.get(key) ?? { learningArea: la, entries: [] };
    bucket.entries.push(a);
    grouped.set(key, bucket);
  }

  const learningAreas = [...grouped.values()]
    .map(({ learningArea, entries }) => {
      const rawAvgPoints = entries.reduce((acc, e) => acc + e.points, 0) / entries.length;
      const overallRubric: CbeRubric = pointsToRubric(rawAvgPoints);
      const avgPoints = round2(rawAvgPoints);
      const scoredEntries = entries.filter((e) => typeof e.scorePercentage === 'number');
      const avgScore =
        scoredEntries.length > 0
          ? round2(scoredEntries.reduce((acc, e) => acc + (e.scorePercentage ?? 0), 0) / scoredEntries.length)
          : null;
      const remarks = entries
        .map((e) => e.teacherRemark?.trim())
        .filter((r): r is string => Boolean(r));

      return {
        learningArea,
        _rawAvgPoints: rawAvgPoints,
        averagePoints: avgPoints,
        overallRubric,
        overallRubricLabel: RUBRIC_LABELS[overallRubric],
        averageScorePercentage: avgScore,
        teacherRemarks: [...new Set(remarks)].join(' · '),
        entries: entries.map((e) => ({
          _id: e._id,
          assessmentType: e.assessmentType,
          strandName: e.strandName,
          subStrandName: e.subStrandName,
          rubric: e.rubric,
          rubricLabel: RUBRIC_LABELS[e.rubric],
          points: e.points,
          scorePercentage: e.scorePercentage ?? null,
          teacherRemark: e.teacherRemark ?? '',
        })),
      };
    })
    .sort((a, b) => a.learningArea.name.localeCompare(b.learningArea.name));

  const rawOverallAverage =
    learningAreas.length > 0
      ? learningAreas.reduce((acc, la) => acc + la._rawAvgPoints, 0) / learningAreas.length
      : null;
  const overallRubric = rawOverallAverage !== null ? pointsToRubric(rawOverallAverage) : null;
  const overallAveragePoints = rawOverallAverage !== null ? round2(rawOverallAverage) : null;
  const learningAreasPublic = learningAreas.map(({ _rawAvgPoints: _, ...rest }) => {
    void _;
    return rest;
  });

  const reportStudent = {
    _id: student._id,
    firstName: student.firstName,
    middleName: student.middleName,
    lastName: student.lastName,
    admissionNumber: student.admissionNumber,
    upi: student.upi,
    gender: student.gender,
    currentGradeId: student.currentGradeId,
    currentStreamId: student.currentStreamId,
    photoUrl: student.photoUrl,
  };

  res.json({
    success: true,
    data: {
      school,
      academicYear: year,
      termName,
      student: reportStudent,
      termReport: termReport ?? null,
      learningAreas: learningAreasPublic,
      summary: {
        assessedLearningAreas: learningAreas.length,
        overallAveragePoints,
        overallRubric,
        overallRubricLabel: overallRubric ? RUBRIC_LABELS[overallRubric] : null,
      },
    },
  });
});

export const updateReportRemarks = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const studentId = toObjectId(req.params.studentId, 'student');
  const input = req.body as z.infer<typeof updateReportRemarksSchema>;
  const academicYearId = toObjectId(input.academicYearId, 'academic year');

  const [student, year] = await Promise.all([
    Student.findOne({ _id: studentId, schoolId }).select('_id currentStreamId').lean(),
    AcademicYear.exists({ _id: academicYearId, schoolId }),
  ]);
  if (!student) throw new AppError(404, 'Student not found');
  if (!year) throw new AppError(404, 'Academic year not found');

  if (req.user!.role === 'CLASS_TEACHER' || req.user!.role === 'SUBJECT_TEACHER') {
    const isClassTeacher = await Stream.exists({
      _id: student.currentStreamId,
      schoolId,
      classTeacherId: toObjectId(req.user!.userId, 'user'),
    });
    if (!isClassTeacher) {
      throw new AppError(403, 'Only the assigned class teacher can edit remarks for this learner');
    }
    if (input.headTeacherRemark !== undefined || input.isPublished !== undefined || input.nextTermOpensOn !== undefined) {
      throw new AppError(403, 'Only the School Admin or Deputy Head can set head teacher remarks, opening date, or publish status');
    }
  }

  const setFields: Record<string, unknown> = {};
  const unsetFields: Record<string, 1> = {};

  if (input.classTeacherRemark === null) unsetFields.classTeacherRemark = 1;
  else if (input.classTeacherRemark !== undefined) setFields.classTeacherRemark = input.classTeacherRemark;

  if (input.headTeacherRemark === null) unsetFields.headTeacherRemark = 1;
  else if (input.headTeacherRemark !== undefined) setFields.headTeacherRemark = input.headTeacherRemark;

  if (input.nextTermOpensOn === null) unsetFields.nextTermOpensOn = 1;
  else if (input.nextTermOpensOn !== undefined) setFields.nextTermOpensOn = input.nextTermOpensOn;

  if (input.isPublished !== undefined) setFields.isPublished = input.isPublished;

  const updateDoc: Record<string, unknown> = {
    $setOnInsert: { schoolId, academicYearId, termName: input.termName, studentId },
  };
  if (Object.keys(setFields).length > 0) updateDoc.$set = setFields;
  if (Object.keys(unsetFields).length > 0) updateDoc.$unset = unsetFields;

  const termReport = await TermReport.findOneAndUpdate(
    { schoolId, academicYearId, termName: input.termName, studentId },
    updateDoc,
    { upsert: true, returnDocument: 'after' },
  ).lean();

  res.json({ success: true, message: 'Report card remarks saved', data: { termReport } });
});

export const publishStreamReports = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const input = req.body as z.infer<typeof publishReportsSchema>;
  const academicYearId = toObjectId(input.academicYearId, 'academic year');
  const streamId = toObjectId(input.streamId, 'stream');

  const [year, stream] = await Promise.all([
    AcademicYear.exists({ _id: academicYearId, schoolId }),
    Stream.findOne({ _id: streamId, schoolId }).select('_id name').lean(),
  ]);
  if (!year) throw new AppError(404, 'Academic year not found');
  if (!stream) throw new AppError(404, 'Stream not found');

  const students = await Student.find({ schoolId, currentStreamId: streamId, status: 'ACTIVE' })
    .select('_id')
    .lean();

  if (students.length === 0) {
    res.json({
      success: true,
      message: 'No active learners in this stream',
      data: { count: 0, isPublished: input.isPublished },
    });
    return;
  }

  await TermReport.bulkWrite(
    students.map((s) => ({
      updateOne: {
        filter: { schoolId, academicYearId, termName: input.termName, studentId: s._id },
        update: {
          $set: { isPublished: input.isPublished },
          $setOnInsert: { schoolId, academicYearId, termName: input.termName, studentId: s._id },
        },
        upsert: true,
      },
    })),
    { ordered: false },
  );

  res.json({
    success: true,
    message: `${students.length} report card${students.length === 1 ? '' : 's'} ${input.isPublished ? 'published' : 'moved back to draft'}`,
    data: { count: students.length, isPublished: input.isPublished },
  });
});

// ------------------------------------------------------------ KNEC CBA CSV

export const exportKnecCsv = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const yearIdRaw = typeof req.query.academicYearId === 'string' ? req.query.academicYearId : '';
  const termRaw = typeof req.query.termName === 'string' ? req.query.termName : '';
  const gradeIdRaw = typeof req.query.gradeId === 'string' ? req.query.gradeId : '';
  const streamIdRaw = typeof req.query.streamId === 'string' ? req.query.streamId : '';

  if (!yearIdRaw || !gradeIdRaw) {
    throw new AppError(400, 'academicYearId and gradeId are required');
  }
  if (!TERM_NAMES.includes(termRaw as TermName)) {
    throw new AppError(400, 'Valid termName is required');
  }

  const academicYearId = toObjectId(yearIdRaw, 'academic year');
  const gradeId = toObjectId(gradeIdRaw, 'grade');
  const streamId = streamIdRaw ? toObjectId(streamIdRaw, 'stream') : undefined;

  const [year, grade] = await Promise.all([
    AcademicYear.findOne({ _id: academicYearId, schoolId }).select('name').lean(),
    Grade.findOne({ _id: gradeId, schoolId }).select('name').lean(),
  ]);
  if (!year) throw new AppError(404, 'Academic year not found');
  if (!grade) throw new AppError(404, 'Grade not found');

  const isTeacher = req.user!.role === 'CLASS_TEACHER' || req.user!.role === 'SUBJECT_TEACHER';
  const allowedStreamIds = isTeacher
    ? await getTeacherAssignedStreamIds(schoolId, req.user!.role, req.user!.userId, academicYearId)
    : null;

  let streamName = 'ALL';
  if (streamId) {
    const stream = await Stream.findOne({ _id: streamId, schoolId, gradeId }).select('name').lean();
    if (!stream) throw new AppError(404, 'Stream not found in this grade');
    if (allowedStreamIds && !allowedStreamIds.some((id) => id.equals(streamId))) {
      throw new AppError(403, 'You are not assigned to export assessments for this stream');
    }
    streamName = stream.name;
  }

  const assessments = await Assessment.find({
    schoolId,
    academicYearId,
    termName: termRaw as TermName,
    gradeId,
    ...(streamId ? { streamId } : allowedStreamIds ? { streamId: { $in: allowedStreamIds } } : {}),
  })
    .populate('studentId', 'upi admissionNumber firstName middleName lastName')
    .populate('gradeId', 'name')
    .populate('streamId', 'name')
    .populate('learningAreaId', 'name code')
    .sort({ learningAreaId: 1, assessmentType: 1, strandName: 1 })
    .lean();

  const header = [
    'UPI',
    'Admission Number',
    'Learner Name',
    'Grade',
    'Stream',
    'Learning Area',
    'Assessment Type',
    'Strand',
    'Rubric (EE/ME/AE/BE)',
    'Points (1-4)',
    'Score (%)',
  ].join(',');

  const lines = assessments.map((a) => {
    const s = a.studentId as unknown as {
      upi?: string;
      admissionNumber: string;
      firstName: string;
      middleName?: string;
      lastName: string;
    } | null;
    const g = a.gradeId as unknown as { name: string } | null;
    const st = a.streamId as unknown as { name: string } | null;
    const la = a.learningAreaId as unknown as { name: string; code: string } | null;
    const learnerName = s ? [s.firstName, s.middleName, s.lastName].filter(Boolean).join(' ') : '';

    return [
      csvCell(s?.upi ?? ''),
      csvCell(s?.admissionNumber ?? ''),
      csvCell(learnerName),
      csvCell(g?.name ?? ''),
      csvCell(st?.name ?? ''),
      csvCell(la?.name ?? ''),
      csvCell(a.assessmentType),
      csvCell(a.strandName || 'General'),
      csvCell(a.rubric),
      csvCell(a.points),
      csvCell(a.scorePercentage ?? ''),
    ].join(',');
  });

  const safeFile = `KNEC-CBA-${year.name}-${termRaw}-${grade.name}-${streamName}`
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/_+/g, '_');

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${safeFile}.csv"`);
  res.send(`\uFEFF${[header, ...lines].join('\r\n')}`);
});

// ------------------------------------------------------------------ Portfolios

const populatePortfolio = (q: ReturnType<typeof PortfolioItem.findOne>) =>
  q
    .populate({
      path: 'studentId',
      select: 'firstName middleName lastName admissionNumber currentGradeId currentStreamId',
      populate: [
        { path: 'currentGradeId', select: 'name' },
        { path: 'currentStreamId', select: 'name' },
      ],
    })
    .populate('learningAreaId', 'name code level')
    .populate('academicYearId', 'name')
    .populate('uploadedBy', 'firstName lastName role');

export const listPortfolios = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const filter: Record<string, unknown> = { schoolId };

  if (req.user!.role === 'PARENT') {
    const childIds = await getParentStudentIds(schoolId, req.user!.userId);
    if (childIds.length === 0) {
      res.json({ success: true, data: { items: [] } });
      return;
    }
    if (typeof req.query.studentId === 'string' && req.query.studentId !== '') {
      const requested = toObjectId(req.query.studentId, 'student');
      const allowed = childIds.filter((id) => id.equals(requested));
      if (allowed.length === 0) {
        res.json({ success: true, data: { items: [] } });
        return;
      }
      filter.studentId = { $in: allowed };
    } else {
      filter.studentId = { $in: childIds };
    }
  } else if (req.user!.role === 'CLASS_TEACHER' || req.user!.role === 'SUBJECT_TEACHER') {
    const yearId =
      typeof req.query.academicYearId === 'string' && req.query.academicYearId !== ''
        ? toObjectId(req.query.academicYearId, 'academic year')
        : undefined;
    const allowedStreamIds = await getTeacherAssignedStreamIds(
      schoolId,
      req.user!.role,
      req.user!.userId,
      yearId,
    );
    const allowedStudents =
      allowedStreamIds.length > 0
        ? await Student.find({ schoolId, currentStreamId: { $in: allowedStreamIds } })
            .select('_id')
            .lean()
        : [];
    const allowedStudentIds = allowedStudents.map((s) => s._id);

    if (typeof req.query.studentId === 'string' && req.query.studentId !== '') {
      const requested = toObjectId(req.query.studentId, 'student');
      if (!allowedStudentIds.some((id) => id.equals(requested))) {
        throw new AppError(403, 'You can only view portfolios for learners in your assigned streams');
      }
      filter.studentId = requested;
    } else {
      if (allowedStudentIds.length === 0) {
        res.json({ success: true, data: { items: [] } });
        return;
      }
      filter.studentId = { $in: allowedStudentIds };
    }
  } else if (typeof req.query.studentId === 'string' && req.query.studentId !== '') {
    filter.studentId = toObjectId(req.query.studentId, 'student');
  }

  if (typeof req.query.learningAreaId === 'string' && req.query.learningAreaId !== '') {
    filter.learningAreaId = toObjectId(req.query.learningAreaId, 'learning area');
  }
  if (typeof req.query.academicYearId === 'string' && req.query.academicYearId !== '') {
    filter.academicYearId = toObjectId(req.query.academicYearId, 'academic year');
  }
  if (typeof req.query.termName === 'string' && req.query.termName !== '') {
    if (!TERM_NAMES.includes(req.query.termName as TermName)) throw new AppError(400, 'Invalid term');
    filter.termName = req.query.termName;
  }

  const items = await PortfolioItem.find(filter)
    .populate({
      path: 'studentId',
      select: 'firstName middleName lastName admissionNumber currentGradeId currentStreamId',
      populate: [
        { path: 'currentGradeId', select: 'name' },
        { path: 'currentStreamId', select: 'name' },
      ],
    })
    .populate('learningAreaId', 'name code level')
    .populate('academicYearId', 'name')
    .populate('uploadedBy', 'firstName lastName role')
    .sort({ createdAt: -1 })
    .lean();

  res.json({ success: true, data: { items } });
});

export const createPortfolio = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const input = req.body as z.infer<typeof createPortfolioSchema>;
  const studentId = toObjectId(input.studentId, 'student');
  const learningAreaId = toObjectId(input.learningAreaId, 'learning area');

  const { year } = await resolveYearAndTerm(schoolId, input.academicYearId, input.termName);

  const [student, learningArea] = await Promise.all([
    Student.findOne({ _id: studentId, schoolId }).select('_id currentStreamId currentGradeId').lean(),
    LearningArea.findOne({ _id: learningAreaId, schoolId }).select('_id level').lean(),
  ]);
  if (!student) throw new AppError(404, 'Student not found');
  if (!learningArea) throw new AppError(404, 'Learning area not found');

  await assertTeacherScope(req, {
    schoolId,
    academicYearId: year._id,
    streamId: student.currentStreamId,
    learningAreaId,
  });

  const created = await PortfolioItem.create({
    schoolId,
    studentId,
    academicYearId: year._id,
    termName: input.termName,
    learningAreaId,
    ...(input.strandName ? { strandName: input.strandName } : {}),
    title: input.title,
    ...(input.description ? { description: input.description } : {}),
    ...(input.evidenceUrl ? { evidenceUrl: input.evidenceUrl } : {}),
    ...(input.rubric ? { rubric: input.rubric } : {}),
    uploadedBy: toObjectId(req.user!.userId, 'user'),
  });

  const item = await populatePortfolio(PortfolioItem.findOne({ _id: created._id, schoolId })).lean();
  res.status(201).json({ success: true, message: 'Portfolio item added', data: { item } });
});

export const deletePortfolio = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const doc = await PortfolioItem.findOne({ _id: toObjectId(req.params.id), schoolId });
  if (!doc) throw new AppError(404, 'Portfolio item not found');

  const canDelete =
    req.user!.role === 'SCHOOL_ADMIN' ||
    req.user!.role === 'DEPUTY_HEAD' ||
    String(doc.uploadedBy) === req.user!.userId;
  if (!canDelete) {
    throw new AppError(403, 'You can only delete portfolio items you uploaded');
  }

  await doc.deleteOne();
  res.json({ success: true, message: 'Portfolio item deleted' });
});
