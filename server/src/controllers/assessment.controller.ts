import { Request, Response } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import {
  ASSESSMENT_TYPES,
  AssessmentType,
  CbeRubric,
  CurriculumLevel,
  pointsToRubric,
  RUBRIC_LABELS,
  RUBRIC_POINTS,
  TERM_NAMES,
  TermName,
} from '../constants';
import { AcademicYear } from '../models/AcademicYear';
import { Assessment } from '../models/Assessment';
import { Attendance } from '../models/Attendance';
import { Grade } from '../models/Grade';
import { LearningArea } from '../models/LearningArea';
import { PortfolioItem } from '../models/PortfolioItem';
import { School } from '../models/School';
import { Stream } from '../models/Stream';
import { Student } from '../models/Student';
import { TeacherAssignment } from '../models/TeacherAssignment';
import { TermReport } from '../models/TermReport';
import { buildCsvWithBom } from '../utils/csv';
import { AppError, asyncHandler } from '../utils/http';
import { getTeacherAssignedStreamIds } from '../utils/teacherScope';
import { getSchoolId, toObjectId } from '../utils/tenant';
import {
  autoRemarksSchema,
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

const compareAdmNo = (a?: string, b?: string) =>
  (a ?? '').localeCompare(b ?? '', undefined, { numeric: true, sensitivity: 'base' });

function assertAdminDeputyOrStreamClassTeacher(
  req: Request,
  streamClassTeacherId?: Types.ObjectId | { _id?: Types.ObjectId } | null,
) {
  const role = req.user!.role;
  if (role === 'SCHOOL_ADMIN' || role === 'DEPUTY_HEAD') return;
  const ctId =
    streamClassTeacherId && typeof streamClassTeacherId === 'object' && '_id' in streamClassTeacherId
      ? streamClassTeacherId._id
      : streamClassTeacherId;
  if ((role === 'CLASS_TEACHER' || role === 'SUBJECT_TEACHER') && ctId && String(ctId) === req.user!.userId) {
    return;
  }
  throw new AppError(
    403,
    'Only a School Admin, Deputy Head, or this stream’s assigned Class Teacher can access this resource',
  );
}

function buildAttendanceSummary(counts: { PRESENT: number; ABSENT: number; LATE: number; EXCUSED: number }) {
  const present = counts.PRESENT;
  const absent = counts.ABSENT;
  const late = counts.LATE;
  const excused = counts.EXCUSED;
  const totalDays = present + absent + late + excused;
  const attendanceRate = totalDays > 0 ? Math.round(((present + late) / totalDays) * 1000) / 10 : null;
  return { present, absent, late, excused, totalDays, attendanceRate };
}

type PopulatedAssessmentRow = {
  _id: Types.ObjectId;
  gradeId: Types.ObjectId;
  streamId: Types.ObjectId;
  studentId: Types.ObjectId;
  learningAreaId: unknown;
  assessmentType: AssessmentType;
  strandName: string;
  subStrandName?: string;
  rubric: CbeRubric;
  points: number;
  scorePercentage?: number;
  teacherRemark?: string;
};

function summarizeLearnerAssessments(assessments: PopulatedAssessmentRow[]) {
  const grouped = new Map<
    string,
    {
      learningArea: { _id: Types.ObjectId; name: string; code: string; level: string; isCore: boolean };
      entries: PopulatedAssessmentRow[];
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

  const learningAreasWithRaw = [...grouped.values()]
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
    learningAreasWithRaw.length > 0
      ? learningAreasWithRaw.reduce((acc, la) => acc + la._rawAvgPoints, 0) / learningAreasWithRaw.length
      : null;
  const overallRubric = rawOverallAverage !== null ? pointsToRubric(rawOverallAverage) : null;
  const overallAveragePoints = rawOverallAverage !== null ? round2(rawOverallAverage) : null;

  const sortedByScore = [...learningAreasWithRaw].sort((a, b) => b._rawAvgPoints - a._rawAvgPoints);
  const topAreas = sortedByScore.filter((l) => l._rawAvgPoints >= 3).slice(0, 2).map((l) => l.learningArea.name);
  const growthAreas = sortedByScore
    .filter((l) => l._rawAvgPoints < 2.5)
    .slice(-2)
    .reverse()
    .map((l) => l.learningArea.name);

  const learningAreas = learningAreasWithRaw.map(({ _rawAvgPoints: _, ...rest }) => {
    void _;
    return rest;
  });

  return {
    learningAreas,
    summary: {
      assessedLearningAreas: learningAreas.length,
      overallAveragePoints,
      overallRubric,
      overallRubricLabel: overallRubric ? RUBRIC_LABELS[overallRubric] : null,
    },
    topAreas,
    growthAreas,
  };
}

function buildAutoCbeRemark({
  firstName,
  overallRubric,
  topAreas,
  growthAreas,
  target,
}: {
  firstName: string;
  overallRubric: CbeRubric | null;
  topAreas: string[];
  growthAreas: string[];
  target: 'CLASS_TEACHER' | 'HEAD_TEACHER';
}): string {
  const name = firstName.trim() || 'The learner';
  const topText = topAreas.length > 0 ? topAreas.join(' and ') : '';
  const growthText = growthAreas.length > 0 ? growthAreas.join(' and ') : '';

  if (target === 'HEAD_TEACHER') {
    if (overallRubric === 'EE') {
      return `Commendable mastery of CBE competencies this term. ${name} demonstrates initiative and depth of understanding. Keep nurturing this curiosity next term.`;
    }
    if (overallRubric === 'ME') {
      return `Well done, ${name}. You have steadily met expected CBE competencies this term. Continue practising consistently to reach exceeding expectations.`;
    }
    if (overallRubric === 'AE') {
      return `${name} is approaching expected competencies and showing encouraging effort. Focused support at school and home will unlock stronger progress next term.`;
    }
    if (overallRubric === 'BE') {
      return `Thank you for the effort shown this term, ${name}. Let us partner closely with parents and teachers on targeted foundational support next term.`;
    }
    return `Encouraging term engagement from ${name}. We look forward to continued competency growth next term.`;
  }

  // CLASS_TEACHER
  if (overallRubric === 'EE') {
    return `${name} consistently exceeds expectations${topText ? `, showing outstanding competency in ${topText}` : ''}. Encourage ${name} to mentor peers and take on enrichment tasks next term.`;
  }
  if (overallRubric === 'ME') {
    const strength = topText ? ` with notable strength in ${topText}` : '';
    const growth = growthText ? `, while giving extra practice to ${growthText}` : '';
    return `${name} reliably meets learning expectations${strength}${growth}. Consistent daily revision and active class participation will sustain this positive trajectory.`;
  }
  if (overallRubric === 'AE') {
    const focus = growthText ? ` especially in ${growthText}` : '';
    return `${name} is making steady progress toward expected competencies${focus}. Guided practice, hands-on activities, and regular homework support will build confidence.`;
  }
  if (overallRubric === 'BE') {
    const focus = growthText ? ` in ${growthText}` : ' across core learning areas';
    return `${name} needs targeted support to strengthen foundational competencies${focus}. A structured remedial plan and close home-school follow-up are recommended.`;
  }
  return `${name} participated actively this term. Continued encouragement and regular attendance will support steady competency development.`;
}

async function resolveStreamTermStudents(
  schoolId: Types.ObjectId,
  academicYearId: Types.ObjectId,
  termName: TermName,
  streamId: Types.ObjectId,
) {
  const [activeStudents, histAssessmentIds, histReportIds] = await Promise.all([
    Student.find({ schoolId, currentStreamId: streamId, status: 'ACTIVE' })
      .select('admissionNumber upi firstName middleName lastName gender photoUrl status currentGradeId currentStreamId')
      .lean(),
    Assessment.distinct('studentId', { schoolId, academicYearId, termName, streamId }),
    TermReport.distinct('studentId', { schoolId, academicYearId, termName, streamId }),
  ]);

  const activeIds = new Set(activeStudents.map((s) => String(s._id)));
  const extraIds = new Set<string>();
  for (const id of histAssessmentIds) {
    if (!activeIds.has(String(id))) extraIds.add(String(id));
  }
  for (const id of histReportIds) {
    if (!activeIds.has(String(id))) extraIds.add(String(id));
  }

  const historicalStudents =
    extraIds.size > 0
      ? await Student.find({
          schoolId,
          _id: { $in: [...extraIds].map((id) => new Types.ObjectId(id)) },
        })
          .select('admissionNumber upi firstName middleName lastName gender photoUrl status currentGradeId currentStreamId')
          .lean()
      : [];

  // Exclude active students whose historical snapshot for this exact term belongs to a different stream.
  const activeWithOtherStream =
    activeStudents.length > 0
      ? await TermReport.find({
          schoolId,
          academicYearId,
          termName,
          studentId: { $in: activeStudents.map((s) => s._id) },
          streamId: { $ne: streamId, $exists: true },
        })
          .select('studentId')
          .lean()
      : [];
  const otherStreamSet = new Set(activeWithOtherStream.map((r) => String(r.studentId)));

  return [...activeStudents.filter((s) => !otherStreamSet.has(String(s._id))), ...historicalStudents].sort(
    (a, b) => compareAdmNo(a.admissionNumber, b.admissionNumber),
  );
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
  if (strandName !== '' && !learningArea.strands.some((s) => s.name === strandName)) {
    throw new AppError(400, `Strand "${strandName}" does not exist under ${learningArea.name}`);
  }

  await assertTeacherScope(req, { schoolId, academicYearId, streamId, learningAreaId });

  const [activeStudents, assessments, termAssessmentStudentIds, termReportDocs] = await Promise.all([
    Student.find({ schoolId, currentStreamId: streamId, status: 'ACTIVE' })
      .select('admissionNumber upi firstName middleName lastName gender status')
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
    Assessment.distinct('studentId', { schoolId, academicYearId, termName, streamId }),
    TermReport.find({ schoolId, academicYearId, termName, streamId })
      .select('studentId isPublished')
      .lean(),
  ]);

  const activeIdSet = new Set(activeStudents.map((s) => String(s._id)));
  const extraIdSet = new Set<string>();
  for (const id of termAssessmentStudentIds) {
    const str = String(id);
    if (!activeIdSet.has(str)) extraIdSet.add(str);
  }
  for (const r of termReportDocs) {
    const str = String(r.studentId);
    if (!activeIdSet.has(str)) extraIdSet.add(str);
  }

  const historicalStudents =
    extraIdSet.size > 0
      ? await Student.find({
          schoolId,
          _id: { $in: [...extraIdSet].map((id) => new Types.ObjectId(id)) },
        })
          .select('admissionNumber upi firstName middleName lastName gender status')
          .lean()
      : [];

  const students = [...activeStudents, ...historicalStudents].sort((a, b) =>
    compareAdmNo(a.admissionNumber, b.admissionNumber),
  );
  const allStudentIds = students.map((s) => s._id);

  const publishedReports =
    allStudentIds.length > 0
      ? await TermReport.find({
          schoolId,
          academicYearId,
          termName,
          studentId: { $in: allStudentIds },
          isPublished: true,
        })
          .select('studentId')
          .lean()
      : [];
  const publishedSet = new Set(publishedReports.map((r) => String(r.studentId)));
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
        isPublished: publishedSet.has(String(student._id)),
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
    LearningArea.findOne({ _id: learningAreaId, schoolId }).select('_id level name strands').lean(),
  ]);
  if (!year) throw new AppError(404, 'Academic year not found');
  if (!stream) throw new AppError(404, 'Stream not found');
  if (!learningArea) throw new AppError(404, 'Learning area not found');

  const grade = stream.gradeId as unknown as { _id: Types.ObjectId; level: string; name: string };
  if (!grade || learningArea.level !== grade.level) {
    throw new AppError(400, `${learningArea.name} does not match the CBE level of ${grade?.name ?? 'this grade'}`);
  }
  if (strandName !== '' && !learningArea.strands.some((s) => s.name === strandName)) {
    throw new AppError(400, `Strand "${strandName}" does not exist under ${learningArea.name}`);
  }

  await assertTeacherScope(req, { schoolId, academicYearId, streamId, learningAreaId });

  const uniqueStudentIds = [...new Set(input.entries.map((e) => e.studentId))].map((id) =>
    toObjectId(id, 'student'),
  );
  const [currentStreamStudents, histAssessmentIds, histReportIds] = await Promise.all([
    Student.find({
      schoolId,
      currentStreamId: streamId,
      _id: { $in: uniqueStudentIds },
    })
      .select('_id')
      .lean(),
    Assessment.distinct('studentId', {
      schoolId,
      academicYearId,
      termName: input.termName,
      streamId,
      studentId: { $in: uniqueStudentIds },
    }),
    TermReport.distinct('studentId', {
      schoolId,
      academicYearId,
      termName: input.termName,
      streamId,
      studentId: { $in: uniqueStudentIds },
    }),
  ]);

  const validIdSet = new Set<string>([
    ...currentStreamStudents.map((s) => String(s._id)),
    ...histAssessmentIds.map((id) => String(id)),
    ...histReportIds.map((id) => String(id)),
  ]);

  if (uniqueStudentIds.some((id) => !validIdSet.has(String(id)))) {
    throw new AppError(400, 'One or more students do not belong to the selected stream in this school');
  }

  const hasPublished = await TermReport.exists({
    schoolId,
    academicYearId,
    termName: input.termName,
    studentId: { $in: uniqueStudentIds },
    isPublished: true,
  });
  if (hasPublished) {
    throw new AppError(
      409,
      'One or more learners already have a published report card for this term. Unpublish the stream or report card before editing assessments.',
    );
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
        .populate('gradeId', 'name level')
        .populate('streamId', 'name')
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

    const normalizedPublished = publishedReports.map((rep) => {
      const s = rep.studentId as unknown as
        | (Record<string, unknown> & { currentGradeId?: unknown; currentStreamId?: unknown })
        | null;
      if (!s) return rep;
      return {
        ...rep,
        studentId: {
          ...s,
          currentGradeId: rep.gradeId ?? s.currentGradeId,
          currentStreamId: rep.streamId ?? s.currentStreamId,
        },
      };
    });

    res.json({ success: true, data: { children, publishedReports: normalizedPublished } });
    return;
  }

  // Staff view: union active learners with historical learners who have records in this term/grade/stream.
  const yearParam = typeof req.query.academicYearId === 'string' ? req.query.academicYearId : undefined;
  const termParam = typeof req.query.termName === 'string' ? req.query.termName : undefined;
  const { year, termName } = await resolveYearAndTerm(schoolId, yearParam, termParam);

  const requestedGradeId =
    typeof req.query.gradeId === 'string' && req.query.gradeId !== ''
      ? toObjectId(req.query.gradeId, 'grade')
      : null;

  const isTeacher = req.user!.role === 'CLASS_TEACHER' || req.user!.role === 'SUBJECT_TEACHER';
  const allowedStreamIds = isTeacher
    ? await getTeacherAssignedStreamIds(schoolId, req.user!.role, req.user!.userId, year._id)
    : null;

  let streamFilter: Types.ObjectId | { $in: Types.ObjectId[] } | null = null;
  if (typeof req.query.streamId === 'string' && req.query.streamId !== '') {
    const requestedStreamId = toObjectId(req.query.streamId, 'stream');
    if (allowedStreamIds && !allowedStreamIds.some((id) => id.equals(requestedStreamId))) {
      throw new AppError(403, 'You are not assigned to view report cards for this stream');
    }
    streamFilter = requestedStreamId;
  } else if (allowedStreamIds) {
    streamFilter = { $in: allowedStreamIds };
  }

  const activeFilter: Record<string, unknown> = { schoolId, status: 'ACTIVE' };
  if (requestedGradeId) activeFilter.currentGradeId = requestedGradeId;
  if (streamFilter) activeFilter.currentStreamId = streamFilter;

  const histMatch: Record<string, unknown> = { schoolId, academicYearId: year._id, termName };
  if (requestedGradeId) histMatch.gradeId = requestedGradeId;
  if (streamFilter) histMatch.streamId = streamFilter;

  const [activeStudents, histReportIds, histAssessmentIds] = await Promise.all([
    Student.find(activeFilter)
      .select('admissionNumber upi firstName middleName lastName currentGradeId currentStreamId')
      .populate('currentGradeId', 'name level')
      .populate('currentStreamId', 'name')
      .lean(),
    TermReport.distinct('studentId', histMatch),
    Assessment.distinct('studentId', histMatch),
  ]);

  const activeIds = new Set(activeStudents.map((s) => String(s._id)));
  const extraIds = new Set<string>();
  for (const id of histReportIds) {
    if (!activeIds.has(String(id))) extraIds.add(String(id));
  }
  for (const id of histAssessmentIds) {
    if (!activeIds.has(String(id))) extraIds.add(String(id));
  }

  const extraStudents =
    extraIds.size > 0
      ? await Student.find({
          schoolId,
          _id: { $in: [...extraIds].map((id) => new Types.ObjectId(id)) },
        })
          .select('admissionNumber upi firstName middleName lastName currentGradeId currentStreamId')
          .populate('currentGradeId', 'name level')
          .populate('currentStreamId', 'name')
          .lean()
      : [];

  const candidateStudents = [...activeStudents, ...extraStudents];
  const candidateIds = candidateStudents.map((s) => s._id);

  const [reports, counts] =
    candidateIds.length > 0
      ? await Promise.all([
          TermReport.find({
            schoolId,
            academicYearId: year._id,
            termName,
            studentId: { $in: candidateIds },
          })
            .populate('gradeId', 'name level')
            .populate('streamId', 'name')
            .lean(),
          Assessment.aggregate<{
            _id: Types.ObjectId;
            areas: Types.ObjectId[];
            histGradeId: Types.ObjectId | null;
            histStreamId: Types.ObjectId | null;
          }>([
            {
              $match: {
                schoolId,
                academicYearId: year._id,
                termName,
                studentId: { $in: candidateIds },
              },
            },
            {
              $group: {
                _id: '$studentId',
                areas: { $addToSet: '$learningAreaId' },
                histGradeId: { $first: '$gradeId' },
                histStreamId: { $first: '$streamId' },
              },
            },
          ]),
        ])
      : [[], []];

  const reportMap = new Map(reports.map((r) => [String(r.studentId), r]));
  const countMap = new Map(counts.map((c) => [String(c._id), c]));

  // Look up historical grade/stream metadata for records that lack a TermReport snapshot.
  const fallbackGradeIds = new Set<string>();
  const fallbackStreamIds = new Set<string>();
  for (const c of counts) {
    const rep = reportMap.get(String(c._id));
    if (!rep?.gradeId && c.histGradeId) fallbackGradeIds.add(String(c.histGradeId));
    if (!rep?.streamId && c.histStreamId) fallbackStreamIds.add(String(c.histStreamId));
  }

  const [fallbackGrades, fallbackStreams] = await Promise.all([
    fallbackGradeIds.size > 0
      ? Grade.find({ schoolId, _id: { $in: [...fallbackGradeIds].map((id) => new Types.ObjectId(id)) } })
          .select('name level')
          .lean()
      : Promise.resolve([]),
    fallbackStreamIds.size > 0
      ? Stream.find({ schoolId, _id: { $in: [...fallbackStreamIds].map((id) => new Types.ObjectId(id)) } })
          .select('name')
          .lean()
      : Promise.resolve([]),
  ]);
  const fallbackGradeMap = new Map(fallbackGrades.map((g) => [String(g._id), g]));
  const fallbackStreamMap = new Map(fallbackStreams.map((s) => [String(s._id), s]));

  const allowedStreamIdStrSet =
    streamFilter && '_bsontype' in streamFilter
      ? new Set([String(streamFilter)])
      : streamFilter && '$in' in streamFilter
        ? new Set(streamFilter.$in.map((id) => String(id)))
        : null;

  const rows = candidateStudents
    .map((student) => {
      const sid = String(student._id);
      const rep = reportMap.get(sid) ?? null;
      const agg = countMap.get(sid);

      const resolvedGrade =
        (rep?.gradeId as unknown as { _id: Types.ObjectId; name: string; level: string } | null) ??
        (agg?.histGradeId ? fallbackGradeMap.get(String(agg.histGradeId)) ?? null : null) ??
        (student.currentGradeId as unknown as { _id: Types.ObjectId; name: string; level: string } | null);

      const resolvedStream =
        (rep?.streamId as unknown as { _id: Types.ObjectId; name: string } | null) ??
        (agg?.histStreamId ? fallbackStreamMap.get(String(agg.histStreamId)) ?? null : null) ??
        (student.currentStreamId as unknown as { _id: Types.ObjectId; name: string } | null);

      return {
        student: {
          ...student,
          currentGradeId: resolvedGrade,
          currentStreamId: resolvedStream,
        },
        termReport: rep,
        assessedLearningAreas: agg?.areas.length ?? 0,
      };
    })
    .filter(({ student }) => {
      if (requestedGradeId && String(student.currentGradeId?._id ?? '') !== String(requestedGradeId)) {
        return false;
      }
      if (allowedStreamIdStrSet && !allowedStreamIdStrSet.has(String(student.currentStreamId?._id ?? ''))) {
        return false;
      }
      return true;
    })
    .sort((a, b) => compareAdmNo(a.student.admissionNumber, b.student.admissionNumber));

  res.json({
    success: true,
    data: {
      academicYear: year,
      termName,
      rows,
    },
  });
});

export const getReportCard = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const studentId = toObjectId(req.params.studentId, 'student');
  const yearParam = typeof req.query.academicYearId === 'string' ? req.query.academicYearId : undefined;
  const termParam = typeof req.query.termName === 'string' ? req.query.termName : undefined;

  const { year, termName } = await resolveYearAndTerm(schoolId, yearParam, termParam);

  const [school, student, termReport, assessments, attendanceAgg] = await Promise.all([
    School.findById(schoolId).select('name code email phone address logoUrl').lean(),
    Student.findOne({ _id: studentId, schoolId })
      .populate('currentGradeId', 'name level')
      .populate({
        path: 'currentStreamId',
        select: 'name classTeacherId',
        populate: { path: 'classTeacherId', select: 'firstName lastName' },
      })
      .lean(),
    TermReport.findOne({ schoolId, academicYearId: year._id, termName, studentId })
      .populate('gradeId', 'name level')
      .populate({
        path: 'streamId',
        select: 'name classTeacherId',
        populate: { path: 'classTeacherId', select: 'firstName lastName' },
      })
      .lean(),
    Assessment.find({
      schoolId,
      academicYearId: year._id,
      termName,
      studentId,
    })
      .populate('learningAreaId', 'name code level isCore')
      .sort({ createdAt: 1 })
      .lean(),
    Attendance.aggregate<{ _id: string; count: number }>([
      {
        $match: {
          schoolId,
          academicYearId: year._id,
          termName,
          studentId,
          session: 'DAILY',
        },
      },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
  ]);

  if (!student) throw new AppError(404, 'Student not found');

  // Resolve historical grade, stream, and class teacher snapshot for this term.
  const firstAssessment = assessments[0];
  let resolvedGrade =
    (termReport?.gradeId as unknown as { _id: Types.ObjectId; name: string; level: string } | null) ?? null;
  let resolvedStream =
    (termReport?.streamId as unknown as {
      _id: Types.ObjectId;
      name: string;
      classTeacherId?: { _id: Types.ObjectId; firstName: string; lastName: string } | null;
    } | null) ?? null;

  if (!resolvedGrade && firstAssessment?.gradeId) {
    resolvedGrade = await Grade.findOne({ _id: firstAssessment.gradeId, schoolId })
      .select('name level')
      .lean();
  }
  if (!resolvedStream && firstAssessment?.streamId) {
    resolvedStream = (await Stream.findOne({ _id: firstAssessment.streamId, schoolId })
      .select('name classTeacherId')
      .populate('classTeacherId', 'firstName lastName')
      .lean()) as unknown as typeof resolvedStream;
  }

  const finalGrade =
    resolvedGrade ?? (student.currentGradeId as unknown as { _id: Types.ObjectId; name: string; level: string } | null);
  const finalStream =
    resolvedStream ??
    (student.currentStreamId as unknown as {
      _id: Types.ObjectId;
      name: string;
      classTeacherId?: { _id: Types.ObjectId; firstName: string; lastName: string } | null;
    } | null);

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
    const inAllowedHistoricalStream = Boolean(
      finalStream?._id && allowedStreamIds.some((id) => id.equals(finalStream._id)),
    );
    const hasScopedTermAssessment =
      !inAllowedCurrentStream && !inAllowedHistoricalStream && allowedStreamIds.length > 0
        ? assessments.some((a) => allowedStreamIds.some((id) => id.equals(a.streamId)))
        : false;
    if (!inAllowedCurrentStream && !inAllowedHistoricalStream && !hasScopedTermAssessment) {
      throw new AppError(403, 'You do not have permission to view this learner’s report card');
    }
  }

  const { learningAreas, summary } = summarizeLearnerAssessments(
    assessments as unknown as PopulatedAssessmentRow[],
  );

  const attCounts = { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0 };
  for (const row of attendanceAgg) {
    if (row._id in attCounts) attCounts[row._id as keyof typeof attCounts] = row.count;
  }
  const attendanceSummary = buildAttendanceSummary(attCounts);

  const reportStudent = {
    _id: student._id,
    firstName: student.firstName,
    middleName: student.middleName,
    lastName: student.lastName,
    admissionNumber: student.admissionNumber,
    upi: student.upi,
    gender: student.gender,
    currentGradeId: finalGrade,
    currentStreamId: finalStream,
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
      learningAreas,
      summary,
      attendanceSummary,
    },
  });
});

export const updateReportRemarks = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const studentId = toObjectId(req.params.studentId, 'student');
  const input = req.body as z.infer<typeof updateReportRemarksSchema>;
  const academicYearId = toObjectId(input.academicYearId, 'academic year');

  const [student, year, existingReport, firstAssessment] = await Promise.all([
    Student.findOne({ _id: studentId, schoolId }).select('_id currentGradeId currentStreamId').lean(),
    AcademicYear.exists({ _id: academicYearId, schoolId }),
    TermReport.findOne({ schoolId, academicYearId, termName: input.termName, studentId }).lean(),
    Assessment.findOne({ schoolId, academicYearId, termName: input.termName, studentId })
      .select('gradeId streamId')
      .lean(),
  ]);
  if (!student) throw new AppError(404, 'Student not found');
  if (!year) throw new AppError(404, 'Academic year not found');

  const effectiveGradeId = existingReport?.gradeId ?? firstAssessment?.gradeId ?? student.currentGradeId;
  const effectiveStreamId = existingReport?.streamId ?? firstAssessment?.streamId ?? student.currentStreamId;

  if (req.user!.role === 'CLASS_TEACHER' || req.user!.role === 'SUBJECT_TEACHER') {
    const isClassTeacher = await Stream.exists({
      _id: effectiveStreamId,
      schoolId,
      classTeacherId: toObjectId(req.user!.userId, 'user'),
    });
    if (!isClassTeacher) {
      throw new AppError(403, 'Only the assigned class teacher can edit remarks for this learner');
    }
    if (input.headTeacherRemark !== undefined || input.isPublished !== undefined || input.nextTermOpensOn !== undefined) {
      throw new AppError(403, 'Only the School Admin or Deputy Head can set head teacher remarks, opening date, or publish status');
    }
    if (existingReport?.isPublished) {
      throw new AppError(
        409,
        'This report card is already published. Ask an administrator to unpublish it before editing remarks.',
      );
    }
  }

  const setFields: Record<string, unknown> = {
    gradeId: effectiveGradeId,
    streamId: effectiveStreamId,
  };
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
    Stream.findOne({ _id: streamId, schoolId }).select('_id name gradeId').lean(),
  ]);
  if (!year) throw new AppError(404, 'Academic year not found');
  if (!stream) throw new AppError(404, 'Stream not found');

  const [activeStudents, histAssessmentIds, histReportIds] = await Promise.all([
    Student.find({ schoolId, currentStreamId: streamId, status: 'ACTIVE' }).select('_id').lean(),
    Assessment.distinct('studentId', { schoolId, academicYearId, termName: input.termName, streamId }),
    TermReport.distinct('studentId', { schoolId, academicYearId, termName: input.termName, streamId }),
  ]);

  const studentIdSet = new Set<string>([
    ...activeStudents.map((s) => String(s._id)),
    ...histAssessmentIds.map((id) => String(id)),
    ...histReportIds.map((id) => String(id)),
  ]);
  const allStudentIds = [...studentIdSet].map((id) => new Types.ObjectId(id));

  if (allStudentIds.length === 0) {
    res.json({
      success: true,
      message: 'No active or assessed learners in this stream',
      data: { count: 0, isPublished: input.isPublished },
    });
    return;
  }

  await TermReport.bulkWrite(
    allStudentIds.map((sid) => ({
      updateOne: {
        filter: { schoolId, academicYearId, termName: input.termName, studentId: sid },
        update: {
          $set: {
            isPublished: input.isPublished,
            gradeId: stream.gradeId,
            streamId: stream._id,
          },
          $setOnInsert: { schoolId, academicYearId, termName: input.termName, studentId: sid },
        },
        upsert: true,
      },
    })),
    { ordered: false },
  );

  res.json({
    success: true,
    message: `${allStudentIds.length} report card${allStudentIds.length === 1 ? '' : 's'} ${input.isPublished ? 'published' : 'moved back to draft'}`,
    data: { count: allStudentIds.length, isPublished: input.isPublished },
  });
});

// ------------------------------------------- Stream Readiness, Auto-Remarks & Batch Print

export const getStreamReadiness = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const yearIdRaw = typeof req.query.academicYearId === 'string' ? req.query.academicYearId : '';
  const termRaw = typeof req.query.termName === 'string' ? req.query.termName : '';
  const streamIdRaw = typeof req.query.streamId === 'string' ? req.query.streamId : '';

  if (!yearIdRaw || !streamIdRaw) {
    throw new AppError(400, 'academicYearId and streamId are required');
  }
  if (!TERM_NAMES.includes(termRaw as TermName)) {
    throw new AppError(400, 'Valid termName is required');
  }

  const academicYearId = toObjectId(yearIdRaw, 'academic year');
  const streamId = toObjectId(streamIdRaw, 'stream');
  const termName = termRaw as TermName;

  const [year, stream] = await Promise.all([
    AcademicYear.findOne({ _id: academicYearId, schoolId }).select('_id name').lean(),
    Stream.findOne({ _id: streamId, schoolId })
      .populate('gradeId', 'name level')
      .populate('classTeacherId', 'firstName lastName')
      .lean(),
  ]);
  if (!year) throw new AppError(404, 'Academic year not found');
  if (!stream) throw new AppError(404, 'Stream not found');

  const classTeacherObj = stream.classTeacherId as unknown as {
    _id?: Types.ObjectId;
    firstName?: string;
    lastName?: string;
  } | null;
  assertAdminDeputyOrStreamClassTeacher(req, classTeacherObj?._id ?? null);

  const grade = stream.gradeId as unknown as { _id: Types.ObjectId; name: string; level: CurriculumLevel };
  const students = await resolveStreamTermStudents(schoolId, academicYearId, termName, stream._id);
  const studentIds = students.map((s) => s._id);
  const totalStudents = students.length;
  const missingUpiCount = students.filter((s) => !s.upi || !s.upi.trim()).length;

  const [learningAreas, assignments, reports, assessedAgg] = await Promise.all([
    LearningArea.find({ schoolId, level: grade.level })
      .select('name code isCore')
      .sort({ isCore: -1, name: 1 })
      .lean(),
    TeacherAssignment.find({ schoolId, academicYearId, streamId })
      .populate('teacherId', 'firstName lastName')
      .lean(),
    studentIds.length > 0
      ? TermReport.find({ schoolId, academicYearId, termName, studentId: { $in: studentIds } })
          .select('studentId classTeacherRemark headTeacherRemark isPublished')
          .lean()
      : Promise.resolve([]),
    studentIds.length > 0
      ? Assessment.aggregate<{ _id: Types.ObjectId; students: Types.ObjectId[] }>([
          { $match: { schoolId, academicYearId, termName, studentId: { $in: studentIds } } },
          { $group: { _id: '$learningAreaId', students: { $addToSet: '$studentId' } } },
        ])
      : Promise.resolve([]),
  ]);

  const teacherByLa = new Map<string, string>();
  for (const a of assignments) {
    const t = a.teacherId as unknown as { firstName?: string; lastName?: string } | null;
    if (t?.firstName) {
      teacherByLa.set(String(a.learningAreaId), `${t.firstName} ${t.lastName ?? ''}`.trim());
    }
  }
  const classTeacherName = classTeacherObj?.firstName
    ? `${classTeacherObj.firstName} ${classTeacherObj.lastName ?? ''}`.trim()
    : undefined;

  const assessedCountByLa = new Map(assessedAgg.map((row) => [String(row._id), row.students.length]));
  const classRemarksCount = reports.filter((r) => Boolean(r.classTeacherRemark?.trim())).length;
  const headRemarksCount = reports.filter((r) => Boolean(r.headTeacherRemark?.trim())).length;
  const publishedCount = reports.filter((r) => Boolean(r.isPublished)).length;

  res.json({
    success: true,
    data: {
      academicYear: year,
      termName,
      grade: { _id: grade._id, name: grade.name, level: grade.level },
      stream: { _id: stream._id, name: stream.name },
      totalStudents,
      missingUpiCount,
      classRemarksCount,
      headRemarksCount,
      publishedCount,
      learningAreas: learningAreas.map((la) => {
        const assessedCount = assessedCountByLa.get(String(la._id)) ?? 0;
        const completionPercent = totalStudents > 0 ? Math.min(100, Math.round((assessedCount / totalStudents) * 100)) : 0;
        const assignedTeacherName =
          teacherByLa.get(String(la._id)) ?? (grade.level !== 'JUNIOR_SCHOOL' ? classTeacherName : undefined);
        return {
          learningAreaId: la._id,
          name: la.name,
          code: la.code,
          isCore: Boolean(la.isCore),
          ...(assignedTeacherName ? { assignedTeacherName } : {}),
          assessedCount,
          completionPercent,
        };
      }),
    },
  });
});

export const autoDraftStreamRemarks = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const input = req.body as z.infer<typeof autoRemarksSchema>;
  const academicYearId = toObjectId(input.academicYearId, 'academic year');
  const streamId = toObjectId(input.streamId, 'stream');

  const [year, stream] = await Promise.all([
    AcademicYear.exists({ _id: academicYearId, schoolId }),
    Stream.findOne({ _id: streamId, schoolId }).select('_id name gradeId classTeacherId').lean(),
  ]);
  if (!year) throw new AppError(404, 'Academic year not found');
  if (!stream) throw new AppError(404, 'Stream not found');

  assertAdminDeputyOrStreamClassTeacher(req, stream.classTeacherId ?? null);

  const isTeacher = req.user!.role === 'CLASS_TEACHER' || req.user!.role === 'SUBJECT_TEACHER';
  if (isTeacher && input.target !== 'CLASS_TEACHER') {
    throw new AppError(403, 'Class teachers can only auto-draft Class Teacher remarks');
  }

  const students = await resolveStreamTermStudents(schoolId, academicYearId, input.termName, stream._id);
  if (students.length === 0) {
    res.json({
      success: true,
      message: 'No learners found in this stream for the selected term',
      data: { updated: 0, skipped: 0, target: input.target },
    });
    return;
  }

  const studentIds = students.map((s) => s._id);
  const [reports, assessments] = await Promise.all([
    TermReport.find({ schoolId, academicYearId, termName: input.termName, studentId: { $in: studentIds } }).lean(),
    Assessment.find({ schoolId, academicYearId, termName: input.termName, studentId: { $in: studentIds } })
      .populate('learningAreaId', 'name code level isCore')
      .lean(),
  ]);

  const reportByStudent = new Map(reports.map((r) => [String(r.studentId), r]));
  const assessmentsByStudent = new Map<string, PopulatedAssessmentRow[]>();
  for (const a of assessments) {
    const key = String(a.studentId);
    const list = assessmentsByStudent.get(key) ?? [];
    list.push(a as unknown as PopulatedAssessmentRow);
    assessmentsByStudent.set(key, list);
  }

  const targetField = input.target === 'CLASS_TEACHER' ? 'classTeacherRemark' : 'headTeacherRemark';
  let skipped = 0;
  const ops: Parameters<typeof TermReport.bulkWrite>[0] = [];

  for (const student of students) {
    const sid = String(student._id);
    const existing = reportByStudent.get(sid);
    const currentRemark = existing?.[targetField]?.trim();
    if (currentRemark || (isTeacher && existing?.isPublished)) {
      skipped++;
      continue;
    }

    const { summary, topAreas, growthAreas } = summarizeLearnerAssessments(
      assessmentsByStudent.get(sid) ?? [],
    );
    const remark = buildAutoCbeRemark({
      firstName: student.firstName,
      overallRubric: summary.overallRubric,
      topAreas,
      growthAreas,
      target: input.target,
    });

    ops.push({
      updateOne: {
        filter: { schoolId, academicYearId, termName: input.termName, studentId: student._id },
        update: {
          $set: {
            [targetField]: remark,
            gradeId: existing?.gradeId ?? stream.gradeId,
            streamId: existing?.streamId ?? stream._id,
          },
          $setOnInsert: {
            schoolId,
            academicYearId,
            termName: input.termName,
            studentId: student._id,
          },
        },
        upsert: true,
      },
    });
  }

  if (ops.length > 0) {
    await TermReport.bulkWrite(ops, { ordered: false });
  }

  res.json({
    success: true,
    message: `Drafted ${ops.length} ${input.target === 'CLASS_TEACHER' ? 'class teacher' : 'head teacher'} remark${ops.length === 1 ? '' : 's'}${skipped ? ` (${skipped} skipped)` : ''}`,
    data: { updated: ops.length, skipped, target: input.target },
  });
});

export const getStreamReportCardsPrint = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const yearIdRaw = typeof req.query.academicYearId === 'string' ? req.query.academicYearId : '';
  const termRaw = typeof req.query.termName === 'string' ? req.query.termName : '';
  const streamIdRaw = typeof req.query.streamId === 'string' ? req.query.streamId : '';

  if (!yearIdRaw || !streamIdRaw) {
    throw new AppError(400, 'academicYearId and streamId are required');
  }
  if (!TERM_NAMES.includes(termRaw as TermName)) {
    throw new AppError(400, 'Valid termName is required');
  }

  const academicYearId = toObjectId(yearIdRaw, 'academic year');
  const streamId = toObjectId(streamIdRaw, 'stream');
  const termName = termRaw as TermName;

  const [school, year, stream] = await Promise.all([
    School.findById(schoolId).select('name code email phone address logoUrl').lean(),
    AcademicYear.findOne({ _id: academicYearId, schoolId }).select('_id name').lean(),
    Stream.findOne({ _id: streamId, schoolId })
      .populate('gradeId', 'name level')
      .populate('classTeacherId', 'firstName lastName')
      .lean(),
  ]);
  if (!year) throw new AppError(404, 'Academic year not found');
  if (!stream) throw new AppError(404, 'Stream not found');

  const classTeacherObj = stream.classTeacherId as unknown as {
    _id: Types.ObjectId;
    firstName: string;
    lastName: string;
  } | null;
  assertAdminDeputyOrStreamClassTeacher(req, classTeacherObj?._id ?? null);

  const gradeObj = stream.gradeId as unknown as { _id: Types.ObjectId; name: string; level: string };
  const students = await resolveStreamTermStudents(schoolId, academicYearId, termName, stream._id);
  const studentIds = students.map((s) => s._id);

  if (studentIds.length === 0) {
    res.json({
      success: true,
      data: {
        school,
        academicYear: year,
        termName,
        grade: gradeObj,
        stream: { _id: stream._id, name: stream.name },
        reports: [],
      },
    });
    return;
  }

  const [termReports, allAssessments, attendanceAgg] = await Promise.all([
    TermReport.find({ schoolId, academicYearId, termName, studentId: { $in: studentIds } })
      .populate('gradeId', 'name level')
      .populate({
        path: 'streamId',
        select: 'name classTeacherId',
        populate: { path: 'classTeacherId', select: 'firstName lastName' },
      })
      .lean(),
    Assessment.find({ schoolId, academicYearId, termName, studentId: { $in: studentIds } })
      .populate('learningAreaId', 'name code level isCore')
      .sort({ createdAt: 1 })
      .lean(),
    Attendance.aggregate<{ _id: { studentId: Types.ObjectId; status: string }; count: number }>([
      {
        $match: {
          schoolId,
          academicYearId,
          termName,
          session: 'DAILY',
          studentId: { $in: studentIds },
        },
      },
      { $group: { _id: { studentId: '$studentId', status: '$status' }, count: { $sum: 1 } } },
    ]),
  ]);

  const reportByStudent = new Map(termReports.map((r) => [String(r.studentId), r]));
  const assessmentsByStudent = new Map<string, PopulatedAssessmentRow[]>();
  for (const a of allAssessments) {
    const key = String(a.studentId);
    const list = assessmentsByStudent.get(key) ?? [];
    list.push(a as unknown as PopulatedAssessmentRow);
    assessmentsByStudent.set(key, list);
  }
  const attByStudent = new Map<string, { PRESENT: number; ABSENT: number; LATE: number; EXCUSED: number }>();
  for (const row of attendanceAgg) {
    const key = String(row._id.studentId);
    const bucket = attByStudent.get(key) ?? { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0 };
    if (row._id.status in bucket) {
      bucket[row._id.status as keyof typeof bucket] = row.count;
    }
    attByStudent.set(key, bucket);
  }

  const defaultStreamSnap = {
    _id: stream._id,
    name: stream.name,
    classTeacherId: classTeacherObj,
  };

  const reports = students.map((student) => {
    const sid = String(student._id);
    const termReport = reportByStudent.get(sid) ?? null;
    const { learningAreas, summary } = summarizeLearnerAssessments(assessmentsByStudent.get(sid) ?? []);
    const attendanceSummary = buildAttendanceSummary(
      attByStudent.get(sid) ?? { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0 },
    );

    return {
      school,
      academicYear: year,
      termName,
      student: {
        _id: student._id,
        firstName: student.firstName,
        middleName: student.middleName,
        lastName: student.lastName,
        admissionNumber: student.admissionNumber,
        upi: student.upi,
        gender: student.gender,
        photoUrl: student.photoUrl,
        currentGradeId: termReport?.gradeId ?? gradeObj,
        currentStreamId: termReport?.streamId ?? defaultStreamSnap,
      },
      termReport,
      learningAreas,
      summary,
      attendanceSummary,
    };
  });

  res.json({
    success: true,
    data: {
      school,
      academicYear: year,
      termName,
      grade: gradeObj,
      stream: { _id: stream._id, name: stream.name },
      reports,
    },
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

  const role = req.user!.role;
  const teacherId = toObjectId(req.user!.userId, 'user');

  let streamName = 'ALL';
  if (streamId) {
    const stream = await Stream.findOne({ _id: streamId, schoolId, gradeId }).select('name').lean();
    if (!stream) throw new AppError(404, 'Stream not found in this grade');
    streamName = stream.name;
  }

  const assessmentFilter: Record<string, unknown> = {
    schoolId,
    academicYearId,
    termName: termRaw as TermName,
    gradeId,
  };

  if (role === 'SCHOOL_ADMIN' || role === 'DEPUTY_HEAD') {
    if (streamId) assessmentFilter.streamId = streamId;
  } else if (role === 'CLASS_TEACHER') {
    const isFullStreamClassTeacher =
      streamId &&
      Boolean(await Stream.exists({ _id: streamId, schoolId, gradeId, classTeacherId: teacherId }));
    if (isFullStreamClassTeacher) {
      assessmentFilter.streamId = streamId;
    } else {
      const [classStreams, assignments] = await Promise.all([
        Stream.find({
          schoolId,
          gradeId,
          classTeacherId: teacherId,
          ...(streamId ? { _id: streamId } : {}),
        })
          .select('_id')
          .lean(),
        TeacherAssignment.find({
          schoolId,
          academicYearId,
          gradeId,
          teacherId,
          ...(streamId ? { streamId } : {}),
        })
          .select('streamId learningAreaId')
          .lean(),
      ]);
      const orClauses: Record<string, unknown>[] = [];
      if (classStreams.length > 0) {
        orClauses.push({ streamId: { $in: classStreams.map((s) => s._id) } });
      }
      for (const a of assignments) {
        orClauses.push({ streamId: a.streamId, learningAreaId: a.learningAreaId });
      }
      if (orClauses.length === 0) {
        throw new AppError(403, 'You are not assigned to export assessments for this grade or stream');
      }
      assessmentFilter.$or = orClauses;
    }
  } else if (role === 'SUBJECT_TEACHER') {
    const assignments = await TeacherAssignment.find({
      schoolId,
      academicYearId,
      gradeId,
      teacherId,
      ...(streamId ? { streamId } : {}),
    })
      .select('streamId learningAreaId')
      .lean();
    if (assignments.length === 0) {
      throw new AppError(403, 'You are not assigned to export assessments for this grade or stream');
    }
    assessmentFilter.$or = assignments.map((a) => ({
      streamId: a.streamId,
      learningAreaId: a.learningAreaId,
    }));
  } else {
    throw new AppError(403, 'You do not have permission to export KNEC assessments');
  }

  const assessments = await Assessment.find(assessmentFilter)
    .populate('studentId', 'upi admissionNumber firstName middleName lastName')
    .populate('gradeId', 'name')
    .populate('streamId', 'name')
    .populate('learningAreaId', 'name code')
    .lean();

  const sortedAssessments = [...assessments].sort((a, b) => {
    const sA = a.studentId as unknown as { admissionNumber?: string } | null;
    const sB = b.studentId as unknown as { admissionNumber?: string } | null;
    const admDiff = compareAdmNo(sA?.admissionNumber, sB?.admissionNumber);
    if (admDiff !== 0) return admDiff;
    const laA = a.learningAreaId as unknown as { name?: string } | null;
    const laB = b.learningAreaId as unknown as { name?: string } | null;
    const laDiff = (laA?.name ?? '').localeCompare(laB?.name ?? '');
    if (laDiff !== 0) return laDiff;
    const typeDiff = a.assessmentType.localeCompare(b.assessmentType);
    if (typeDiff !== 0) return typeDiff;
    return (a.strandName ?? '').localeCompare(b.strandName ?? '');
  });

  const headers = [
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
  ];

  const rows = sortedAssessments.map((a) => {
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
      s?.upi ?? '',
      s?.admissionNumber ?? '',
      learnerName,
      g?.name ?? '',
      st?.name ?? '',
      la?.name ?? '',
      a.assessmentType,
      a.strandName || 'General',
      a.rubric,
      a.points,
      a.scorePercentage ?? '',
    ];
  });

  const safeFile = `KNEC-CBA-${year.name}-${termRaw}-${grade.name}-${streamName}`
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/_+/g, '_');

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${safeFile}.csv"`);
  res.send(buildCsvWithBom(headers, rows));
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
  const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit ?? '24'), 10) || 24));
  const skip = (page - 1) * limit;
  const emptyPagination = { page, limit, total: 0, totalPages: 1 };
  const filter: Record<string, unknown> = { schoolId };

  if (req.user!.role === 'PARENT') {
    const childIds = await getParentStudentIds(schoolId, req.user!.userId);
    if (childIds.length === 0) {
      res.json({ success: true, data: { items: [], pagination: emptyPagination } });
      return;
    }
    if (typeof req.query.studentId === 'string' && req.query.studentId !== '') {
      const requested = toObjectId(req.query.studentId, 'student');
      const allowed = childIds.filter((id) => id.equals(requested));
      if (allowed.length === 0) {
        res.json({ success: true, data: { items: [], pagination: emptyPagination } });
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
        res.json({ success: true, data: { items: [], pagination: emptyPagination } });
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

  const [items, total] = await Promise.all([
    PortfolioItem.find(filter)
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
      .skip(skip)
      .limit(limit)
      .lean(),
    PortfolioItem.countDocuments(filter),
  ]);

  res.json({
    success: true,
    data: {
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    },
  });
});

export const createPortfolio = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const input = req.body as z.infer<typeof createPortfolioSchema>;
  const studentId = toObjectId(input.studentId, 'student');
  const learningAreaId = toObjectId(input.learningAreaId, 'learning area');

  const { year } = await resolveYearAndTerm(schoolId, input.academicYearId, input.termName);

  const [student, learningArea] = await Promise.all([
    Student.findOne({ _id: studentId, schoolId }).select('_id currentStreamId currentGradeId').lean(),
    LearningArea.findOne({ _id: learningAreaId, schoolId }).select('_id level name strands').lean(),
  ]);
  if (!student) throw new AppError(404, 'Student not found');
  if (!learningArea) throw new AppError(404, 'Learning area not found');
  if (input.strandName && !learningArea.strands.some((s) => s.name === input.strandName)) {
    throw new AppError(400, `Strand "${input.strandName}" does not exist under ${learningArea.name}`);
  }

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
