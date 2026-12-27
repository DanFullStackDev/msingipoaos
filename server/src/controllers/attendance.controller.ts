import { Request, Response } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import {
  ATTENDANCE_SESSIONS,
  AttendanceSession,
  TERM_NAMES,
  TermName,
} from '../constants';
import { AcademicYear } from '../models/AcademicYear';
import { Attendance } from '../models/Attendance';
import { LearningArea } from '../models/LearningArea';
import { Stream } from '../models/Stream';
import { Student } from '../models/Student';
import { TeacherAssignment } from '../models/TeacherAssignment';
import { AppError, asyncHandler } from '../utils/http';
import { getSchoolId, toObjectId } from '../utils/tenant';
import {
  bulkUpsertAttendanceSchema,
  DATE_REGEX,
} from '../validators/attendance.validators';

/** Kenya Standard Time (UTC+3) calendar date as YYYY-MM-DD. */
export function todayIsoEAT(): string {
  return new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);
}

function daysAgoIsoEAT(days: number): string {
  return new Date(Date.now() + 3 * 3_600_000 - days * 86_400_000).toISOString().slice(0, 10);
}

async function resolveActiveYearAndTerm(
  schoolId: Types.ObjectId,
  yearId?: string,
  termOverride?: string,
) {
  const query = yearId
    ? { _id: toObjectId(yearId, 'academic year'), schoolId }
    : { schoolId, isCurrent: true };
  const year = await AcademicYear.findOne(query).select('_id name terms').lean();
  if (!year) {
    throw new AppError(
      400,
      yearId
        ? 'Academic year not found'
        : 'Activate an academic year in Academics before recording attendance',
    );
  }
  const activeTerm = year.terms.find((t) => t.isCurrent)?.name ?? 'Term 1';
  const termName: TermName =
    termOverride && TERM_NAMES.includes(termOverride as TermName)
      ? (termOverride as TermName)
      : activeTerm;
  return { year: { _id: year._id, name: year.name }, termName };
}

async function assertAttendanceScope(
  req: Request,
  ctx: {
    schoolId: Types.ObjectId;
    academicYearId: Types.ObjectId;
    streamId: Types.ObjectId;
    session: AttendanceSession;
    learningAreaId: Types.ObjectId | null;
  },
) {
  const role = req.user!.role;
  if (role === 'SCHOOL_ADMIN' || role === 'DEPUTY_HEAD') return;

  const teacherId = toObjectId(req.user!.userId, 'user');

  const assignmentFilter: Record<string, unknown> = {
    schoolId: ctx.schoolId,
    academicYearId: ctx.academicYearId,
    streamId: ctx.streamId,
    teacherId,
  };
  if (ctx.session === 'LESSON' && ctx.learningAreaId) {
    assignmentFilter.learningAreaId = ctx.learningAreaId;
  }

  if (role === 'CLASS_TEACHER') {
    const [isClassTeacher, isAssigned] = await Promise.all([
      Stream.exists({ _id: ctx.streamId, schoolId: ctx.schoolId, classTeacherId: teacherId }),
      TeacherAssignment.exists(assignmentFilter),
    ]);
    if (isClassTeacher || isAssigned) return;
    throw new AppError(403, 'You are not assigned to mark attendance for this stream');
  }

  if (role === 'SUBJECT_TEACHER') {
    const isAssigned = await TeacherAssignment.exists(assignmentFilter);
    if (isAssigned) return;
    throw new AppError(
      403,
      ctx.session === 'LESSON'
        ? 'You are not assigned to teach this learning area in the selected stream'
        : 'You are not assigned to this stream',
    );
  }

  throw new AppError(403, 'You do not have permission to mark attendance');
}

export const getAttendanceSheet = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const streamIdRaw = typeof req.query.streamId === 'string' ? req.query.streamId : '';
  const dateRaw = typeof req.query.date === 'string' && req.query.date ? req.query.date : todayIsoEAT();
  const sessionRaw = typeof req.query.session === 'string' && req.query.session ? req.query.session : 'DAILY';
  const laRaw = typeof req.query.learningAreaId === 'string' ? req.query.learningAreaId : '';

  if (!streamIdRaw) throw new AppError(400, 'streamId is required');
  if (!DATE_REGEX.test(dateRaw)) throw new AppError(400, 'date must be YYYY-MM-DD');
  if (!ATTENDANCE_SESSIONS.includes(sessionRaw as AttendanceSession)) {
    throw new AppError(400, 'session must be DAILY or LESSON');
  }

  const session = sessionRaw as AttendanceSession;
  if (session === 'LESSON' && !laRaw) {
    throw new AppError(400, 'learningAreaId is required for LESSON attendance');
  }

  const streamId = toObjectId(streamIdRaw, 'stream');
  const learningAreaId = session === 'LESSON' ? toObjectId(laRaw, 'learning area') : null;

  const [{ year, termName }, stream, learningArea] = await Promise.all([
    resolveActiveYearAndTerm(schoolId),
    Stream.findOne({ _id: streamId, schoolId }).populate('gradeId', 'name level order').lean(),
    learningAreaId
      ? LearningArea.findOne({ _id: learningAreaId, schoolId }).select('_id name code level').lean()
      : Promise.resolve(null),
  ]);

  if (!stream) throw new AppError(404, 'Stream not found');
  const grade = stream.gradeId as unknown as { _id: Types.ObjectId; name: string; level: string };
  if (session === 'LESSON') {
    if (!learningArea) throw new AppError(404, 'Learning area not found');
    if (learningArea.level !== grade.level) {
      throw new AppError(400, `${learningArea.name} does not match the CBE level of ${grade.name}`);
    }
  }

  await assertAttendanceScope(req, {
    schoolId,
    academicYearId: year._id,
    streamId,
    session,
    learningAreaId,
  });

  const [students, existing] = await Promise.all([
    Student.find({ schoolId, currentStreamId: streamId, status: 'ACTIVE' })
      .select('admissionNumber upi firstName middleName lastName gender')
      .sort({ admissionNumber: 1 })
      .lean(),
    Attendance.find({
      schoolId,
      streamId,
      date: dateRaw,
      session,
      learningAreaId,
    }).lean(),
  ]);

  const byStudent = new Map(existing.map((a) => [String(a.studentId), a]));

  res.json({
    success: true,
    data: {
      meta: {
        academicYear: year,
        termName,
        grade: { _id: grade._id, name: grade.name, level: grade.level },
        stream: { _id: stream._id, name: stream.name },
        date: dateRaw,
        session,
        learningArea,
      },
      rows: students.map((student) => ({
        student,
        attendance: byStudent.get(String(student._id)) ?? null,
      })),
    },
  });
});

export const bulkUpsertAttendance = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const input = req.body as z.infer<typeof bulkUpsertAttendanceSchema>;

  const streamId = toObjectId(input.streamId, 'stream');
  const learningAreaId =
    input.session === 'LESSON' && input.learningAreaId
      ? toObjectId(input.learningAreaId, 'learning area')
      : null;
  const markedBy = toObjectId(req.user!.userId, 'user');

  const [{ year, termName }, stream, learningArea] = await Promise.all([
    resolveActiveYearAndTerm(schoolId, input.academicYearId, input.termName),
    Stream.findOne({ _id: streamId, schoolId }).populate('gradeId', 'name level').lean(),
    learningAreaId
      ? LearningArea.findOne({ _id: learningAreaId, schoolId }).select('_id name level').lean()
      : Promise.resolve(null),
  ]);

  if (!stream) throw new AppError(404, 'Stream not found');
  const grade = stream.gradeId as unknown as { _id: Types.ObjectId; name: string; level: string };
  if (input.session === 'LESSON') {
    if (!learningArea) throw new AppError(404, 'Learning area not found');
    if (learningArea.level !== grade.level) {
      throw new AppError(400, `${learningArea.name} does not match the CBE level of ${grade.name}`);
    }
  }

  await assertAttendanceScope(req, {
    schoolId,
    academicYearId: year._id,
    streamId,
    session: input.session,
    learningAreaId,
  });

  const uniqueStudentIds = [...new Set(input.records.map((r) => r.studentId))].map((id) =>
    toObjectId(id, 'student'),
  );
  const validCount = await Student.countDocuments({
    schoolId,
    currentStreamId: streamId,
    _id: { $in: uniqueStudentIds },
  });
  if (validCount !== uniqueStudentIds.length) {
    throw new AppError(400, 'One or more students do not belong to the selected stream in this school');
  }

  const ops = input.records.map((rec) => {
    const studentId = toObjectId(rec.studentId, 'student');
    const setFields: Record<string, unknown> = {
      academicYearId: year._id,
      termName,
      gradeId: grade._id,
      streamId,
      status: rec.status,
      markedBy,
    };
    const unsetFields: Record<string, 1> = {};
    if (rec.remark === null) unsetFields.remark = 1;
    else if (rec.remark !== undefined) setFields.remark = rec.remark;

    const update: Record<string, unknown> = { $set: setFields };
    if (Object.keys(unsetFields).length > 0) update.$unset = unsetFields;

    return {
      updateOne: {
        filter: {
          schoolId,
          studentId,
          date: input.date,
          session: input.session,
          learningAreaId,
        },
        update,
        upsert: true,
      },
    };
  });

  const result = await Attendance.bulkWrite(ops, { ordered: false });

  res.json({
    success: true,
    message: `Saved attendance for ${input.records.length} learner${input.records.length === 1 ? '' : 's'}`,
    data: {
      upsertedCount: result.upsertedCount,
      modifiedCount: result.modifiedCount,
      totalSaved: input.records.length,
    },
  });
});

export const getAttendanceSummary = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);

  const from =
    typeof req.query.from === 'string' && DATE_REGEX.test(req.query.from)
      ? req.query.from
      : daysAgoIsoEAT(30);
  const to =
    typeof req.query.to === 'string' && DATE_REGEX.test(req.query.to)
      ? req.query.to
      : todayIsoEAT();

  // PARENT view: attendance summary & log strictly for their linked children.
  if (req.user!.role === 'PARENT') {
    const children = await Student.find({
      schoolId,
      'guardians.parentUserId': toObjectId(req.user!.userId, 'user'),
    })
      .select('firstName middleName lastName admissionNumber currentGradeId currentStreamId')
      .populate('currentGradeId', 'name')
      .populate('currentStreamId', 'name')
      .lean();

    if (children.length === 0) {
      res.json({
        success: true,
        data: {
          children: [],
          summary: { total: 0, present: 0, absent: 0, late: 0, excused: 0, rate: 0 },
          records: [],
        },
      });
      return;
    }

    let targetIds = children.map((c) => c._id);
    if (typeof req.query.studentId === 'string' && req.query.studentId !== '') {
      const requested = toObjectId(req.query.studentId, 'student');
      targetIds = targetIds.filter((id) => id.equals(requested));
      if (targetIds.length === 0) {
        res.json({
          success: true,
          data: {
            children,
            summary: { total: 0, present: 0, absent: 0, late: 0, excused: 0, rate: 0 },
            records: [],
          },
        });
        return;
      }
    }

    const filter: Record<string, unknown> = {
      schoolId,
      studentId: { $in: targetIds },
      date: { $gte: from, $lte: to },
    };
    if (typeof req.query.termName === 'string' && TERM_NAMES.includes(req.query.termName as TermName)) {
      filter.termName = req.query.termName;
    }

    const [agg, records] = await Promise.all([
      Attendance.aggregate<{ _id: string; count: number }>([
        { $match: filter },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      Attendance.find(filter)
        .populate('studentId', 'firstName lastName admissionNumber')
        .populate('learningAreaId', 'name code')
        .sort({ date: -1, session: 1 })
        .limit(100)
        .lean(),
    ]);

    const counts = { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0 };
    for (const row of agg) {
      if (row._id in counts) counts[row._id as keyof typeof counts] = row.count;
    }
    const total = counts.PRESENT + counts.ABSENT + counts.LATE + counts.EXCUSED;
    const rate = total > 0 ? Math.round(((counts.PRESENT + counts.LATE) / total) * 1000) / 10 : 0;

    res.json({
      success: true,
      data: {
        children,
        from,
        to,
        summary: {
          total,
          present: counts.PRESENT,
          absent: counts.ABSENT,
          late: counts.LATE,
          excused: counts.EXCUSED,
          rate,
        },
        records,
      },
    });
    return;
  }

  // Staff view: stream or whole-school daily breakdown over [from, to].
  const sessionParam =
    typeof req.query.session === 'string' && ATTENDANCE_SESSIONS.includes(req.query.session as AttendanceSession)
      ? (req.query.session as AttendanceSession)
      : 'DAILY';

  const filter: Record<string, unknown> = {
    schoolId,
    session: sessionParam,
    date: { $gte: from, $lte: to },
  };
  if (typeof req.query.gradeId === 'string' && req.query.gradeId !== '') {
    filter.gradeId = toObjectId(req.query.gradeId, 'grade');
  }
  if (typeof req.query.streamId === 'string' && req.query.streamId !== '') {
    filter.streamId = toObjectId(req.query.streamId, 'stream');
  }

  const daily = await Attendance.aggregate<{
    _id: { date: string; status: string };
    count: number;
  }>([
    { $match: filter },
    { $group: { _id: { date: '$date', status: '$status' }, count: { $sum: 1 } } },
  ]);

  const byDate = new Map<
    string,
    { date: string; present: number; absent: number; late: number; excused: number }
  >();
  const overall = { present: 0, absent: 0, late: 0, excused: 0 };

  for (const row of daily) {
    const key = row._id.date;
    const bucket = byDate.get(key) ?? { date: key, present: 0, absent: 0, late: 0, excused: 0 };
    if (row._id.status === 'PRESENT') {
      bucket.present += row.count;
      overall.present += row.count;
    } else if (row._id.status === 'ABSENT') {
      bucket.absent += row.count;
      overall.absent += row.count;
    } else if (row._id.status === 'LATE') {
      bucket.late += row.count;
      overall.late += row.count;
    } else if (row._id.status === 'EXCUSED') {
      bucket.excused += row.count;
      overall.excused += row.count;
    }
    byDate.set(key, bucket);
  }

  const total = overall.present + overall.absent + overall.late + overall.excused;
  const breakdown = [...byDate.values()]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((d) => {
      const t = d.present + d.absent + d.late + d.excused;
      return {
        ...d,
        total: t,
        rate: t > 0 ? Math.round(((d.present + d.late) / t) * 1000) / 10 : 0,
      };
    });

  res.json({
    success: true,
    data: {
      from,
      to,
      session: sessionParam,
      summary: {
        total,
        ...overall,
        rate: total > 0 ? Math.round(((overall.present + overall.late) / total) * 1000) / 10 : 0,
      },
      breakdown,
    },
  });
});
