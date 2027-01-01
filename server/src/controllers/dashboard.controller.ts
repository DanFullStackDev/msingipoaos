import { Request, Response } from 'express';
import { Types } from 'mongoose';
import { ANNOUNCEMENT_LEVELS, AnnouncementTargetLevel, CURRICULUM_LEVELS, STAFF_ROLES } from '../constants';
import { AcademicYear } from '../models/AcademicYear';
import { Announcement } from '../models/Announcement';
import { Attendance } from '../models/Attendance';
import { Grade } from '../models/Grade';
import { Invoice } from '../models/Invoice';
import { Payment } from '../models/Payment';
import { School } from '../models/School';
import { Stream } from '../models/Stream';
import { Student } from '../models/Student';
import { TeacherAssignment } from '../models/TeacherAssignment';
import { User } from '../models/User';
import { SCHOOL_SUSPENDED_MSG } from '../middleware/auth.middleware';
import { AppError, asyncHandler } from '../utils/http';
import { getSchoolId, toObjectId } from '../utils/tenant';
import { todayIsoEAT } from './attendance.controller';

const roundKes = (n: number) => Math.round(n * 100) / 100;

async function getFinanceSummary(
  schoolId: Types.ObjectId,
  academicYearId?: Types.ObjectId,
  termName?: string,
  studentIds?: Types.ObjectId[],
) {
  if (!academicYearId || !termName) {
    return {
      totalBilled: 0,
      totalCollected: 0,
      totalBalance: 0,
      collectionRate: 0,
      optionalBilled: 0,
      optionalCollected: 0,
      optionalBalance: 0,
      unpaidCount: 0,
      partialCount: 0,
      paidCount: 0,
      hasActiveTerm: false,
    };
  }

  const match: Record<string, unknown> = {
    schoolId,
    academicYearId,
    termName,
    status: { $ne: 'VOID' },
    ...(studentIds ? { studentId: { $in: studentIds } } : {}),
  };

  const agg = await Invoice.aggregate<{
    totalBilled: number;
    totalCollected: number;
    totalBalance: number;
    optionalBilled: number;
    optionalCollected: number;
    optionalBalance: number;
    unpaidCount: number;
    partialCount: number;
    paidCount: number;
  }>([
    { $match: match },
    {
      $group: {
        _id: null,
        totalBilled: { $sum: { $cond: [{ $eq: ['$isOptional', true] }, 0, '$totalAmount'] } },
        totalCollected: { $sum: { $cond: [{ $eq: ['$isOptional', true] }, 0, '$amountPaid'] } },
        totalBalance: { $sum: { $cond: [{ $eq: ['$isOptional', true] }, 0, '$balance'] } },
        optionalBilled: { $sum: { $cond: [{ $eq: ['$isOptional', true] }, '$totalAmount', 0] } },
        optionalCollected: { $sum: { $cond: [{ $eq: ['$isOptional', true] }, '$amountPaid', 0] } },
        optionalBalance: { $sum: { $cond: [{ $eq: ['$isOptional', true] }, '$balance', 0] } },
        unpaidCount: {
          $sum: {
            $cond: [{ $and: [{ $ne: ['$isOptional', true] }, { $eq: ['$status', 'UNPAID'] }] }, 1, 0],
          },
        },
        partialCount: {
          $sum: {
            $cond: [{ $and: [{ $ne: ['$isOptional', true] }, { $eq: ['$status', 'PARTIAL'] }] }, 1, 0],
          },
        },
        paidCount: {
          $sum: {
            $cond: [{ $and: [{ $ne: ['$isOptional', true] }, { $eq: ['$status', 'PAID'] }] }, 1, 0],
          },
        },
      },
    },
  ]);

  const raw = agg[0] ?? {
    totalBilled: 0,
    totalCollected: 0,
    totalBalance: 0,
    optionalBilled: 0,
    optionalCollected: 0,
    optionalBalance: 0,
    unpaidCount: 0,
    partialCount: 0,
    paidCount: 0,
  };
  const totalBilled = roundKes(raw.totalBilled);
  const totalCollected = roundKes(raw.totalCollected);
  const totalBalance = roundKes(raw.totalBalance);
  const optionalBilled = roundKes(raw.optionalBilled);
  const optionalCollected = roundKes(raw.optionalCollected);
  const optionalBalance = roundKes(raw.optionalBalance);
  const collectionRate = totalBilled > 0 ? Math.round((totalCollected / totalBilled) * 1000) / 10 : 0;

  return {
    totalBilled,
    totalCollected,
    totalBalance,
    collectionRate,
    optionalBilled,
    optionalCollected,
    optionalBalance,
    unpaidCount: raw.unpaidCount,
    partialCount: raw.partialCount,
    paidCount: raw.paidCount,
    hasActiveTerm: true,
  };
}

export const getDashboardOverview = asyncHandler(async (req: Request, res: Response) => {
  const role = req.user!.role;

  // Platform owner (no schoolId)
  if (role === 'SUPER_ADMIN') {
    const [statusAgg, totalSchools, recentSchools] = await Promise.all([
      School.aggregate<{ _id: string; count: number }>([
        { $group: { _id: '$subscriptionStatus', count: { $sum: 1 } } },
      ]),
      School.countDocuments(),
      School.find()
        .select('name code slug levelsOffered subscriptionStatus isActive createdAt')
        .sort({ createdAt: -1 })
        .limit(6)
        .lean(),
    ]);

    const counts = { ACTIVE: 0, TRIAL: 0, SUSPENDED: 0 };
    for (const r of statusAgg) {
      if (r._id in counts) counts[r._id as keyof typeof counts] = r.count;
    }

    res.json({
      success: true,
      data: {
        role: 'SUPER_ADMIN',
        stats: {
          totalSchools,
          activeSchools: counts.ACTIVE,
          trialSchools: counts.TRIAL,
          suspendedSchools: counts.SUSPENDED,
        },
        recentSchools,
      },
    });
    return;
  }

  // Tenant roles: enforce active school (mirrors requireTenant)
  const schoolId = getSchoolId(req);
  const school = await School.findById(schoolId)
    .select('isActive subscriptionStatus suspensionReason')
    .lean();
  if (!school || !school.isActive || school.subscriptionStatus === 'SUSPENDED') {
    throw new AppError(403, SCHOOL_SUSPENDED_MSG, undefined, {
      code: 'SCHOOL_SUSPENDED',
      suspensionReason: school?.suspensionReason ?? null,
    });
  }

  const today = todayIsoEAT();
  const activeYear = await AcademicYear.findOne({ schoolId, isCurrent: true })
    .select('_id name terms')
    .lean();
  const activeTerm = activeYear?.terms.find((t) => t.isCurrent)?.name ?? undefined;
  const termContext = activeYear ? { academicYearName: activeYear.name, termName: activeTerm ?? null } : null;

  // SCHOOL_ADMIN / DEPUTY_HEAD
  if (role === 'SCHOOL_ADMIN' || role === 'DEPUTY_HEAD') {
    const [grades, studentAgg, activeStaff, attendanceAgg, finance, announcements] = await Promise.all([
      Grade.find({ schoolId }).select('_id level').lean(),
      Student.aggregate<{ _id: Types.ObjectId; count: number }>([
        { $match: { schoolId, status: 'ACTIVE' } },
        { $group: { _id: '$currentGradeId', count: { $sum: 1 } } },
      ]),
      User.countDocuments({ schoolId, role: { $in: STAFF_ROLES }, isActive: true }),
      Attendance.aggregate<{ _id: string; count: number }>([
        { $match: { schoolId, date: today, session: 'DAILY' } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      getFinanceSummary(schoolId, activeYear?._id, activeTerm),
      Announcement.find({ schoolId })
        .populate('createdBy', 'firstName lastName role')
        .sort({ isPinned: -1, createdAt: -1 })
        .limit(5)
        .lean(),
    ]);

    const levelByGrade = new Map(grades.map((g) => [String(g._id), g.level]));
    const byLevel: Record<string, number> = Object.fromEntries(CURRICULUM_LEVELS.map((l) => [l, 0]));
    let activeStudents = 0;
    for (const row of studentAgg) {
      activeStudents += row.count;
      const lvl = levelByGrade.get(String(row._id));
      if (lvl) byLevel[lvl] = (byLevel[lvl] ?? 0) + row.count;
    }

    const attCounts = { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0 };
    for (const row of attendanceAgg) {
      if (row._id in attCounts) attCounts[row._id as keyof typeof attCounts] = row.count;
    }
    const attTotal = attCounts.PRESENT + attCounts.ABSENT + attCounts.LATE + attCounts.EXCUSED;
    const todayAttendanceRate =
      attTotal > 0 ? Math.round(((attCounts.PRESENT + attCounts.LATE) / attTotal) * 1000) / 10 : null;

    res.json({
      success: true,
      data: {
        role,
        termContext,
        today,
        stats: {
          activeStudents,
          activeStaff,
          todayAttendanceRate,
          todayMarkedCount: attTotal,
          todayPresentCount: attCounts.PRESENT + attCounts.LATE,
        },
        studentsByLevel: CURRICULUM_LEVELS.map((level) => ({ level, count: byLevel[level] ?? 0 })),
        finance,
        announcements,
      },
    });
    return;
  }

  // BURSAR
  if (role === 'BURSAR') {
    const [finance, recentPayments, announcements] = await Promise.all([
      getFinanceSummary(schoolId, activeYear?._id, activeTerm),
      Payment.find({ schoolId, status: 'SUCCESS' })
        .populate('studentId', 'firstName lastName admissionNumber')
        .populate('invoiceId', 'invoiceNumber termName')
        .sort({ paidAt: -1, createdAt: -1 })
        .limit(5)
        .lean(),
      Announcement.find({ schoolId, audience: { $in: ['ALL', 'STAFF'] } })
        .populate('createdBy', 'firstName lastName role')
        .sort({ isPinned: -1, createdAt: -1 })
        .limit(5)
        .lean(),
    ]);

    res.json({
      success: true,
      data: {
        role: 'BURSAR',
        termContext,
        finance,
        recentPayments,
        announcements,
      },
    });
    return;
  }

  // CLASS_TEACHER / SUBJECT_TEACHER
  if (role === 'CLASS_TEACHER' || role === 'SUBJECT_TEACHER') {
    const teacherId = toObjectId(req.user!.userId, 'user');
    const [classStreams, assignments, announcements] = await Promise.all([
      Stream.find({ schoolId, classTeacherId: teacherId })
        .populate('gradeId', 'name level')
        .lean(),
      activeYear
        ? TeacherAssignment.find({ schoolId, academicYearId: activeYear._id, teacherId })
            .populate('gradeId', 'name')
            .populate('streamId', 'name')
            .populate('learningAreaId', 'name code')
            .lean()
        : Promise.resolve([]),
      Announcement.find({ schoolId, audience: { $in: ['ALL', 'STAFF'] } })
        .populate('createdBy', 'firstName lastName role')
        .sort({ isPinned: -1, createdAt: -1 })
        .limit(5)
        .lean(),
    ]);

    const streamIds = [
      ...new Set([
        ...classStreams.map((s) => String(s._id)),
        ...assignments.map((a) => {
          const st = a.streamId as unknown as { _id?: Types.ObjectId } | null;
          return st?._id ? String(st._id) : '';
        }),
      ].filter(Boolean)),
    ].map((id) => new Types.ObjectId(id));

    const [studentCounts, todayMarkedCounts] =
      streamIds.length > 0
        ? await Promise.all([
            Student.aggregate<{ _id: Types.ObjectId; count: number }>([
              { $match: { schoolId, currentStreamId: { $in: streamIds }, status: 'ACTIVE' } },
              { $group: { _id: '$currentStreamId', count: { $sum: 1 } } },
            ]),
            Attendance.aggregate<{ _id: Types.ObjectId; count: number }>([
              { $match: { schoolId, streamId: { $in: streamIds }, date: today, session: 'DAILY' } },
              { $group: { _id: '$streamId', count: { $sum: 1 } } },
            ]),
          ])
        : [[], []];

    const sCountMap = new Map(studentCounts.map((r) => [String(r._id), r.count]));
    const mCountMap = new Map(todayMarkedCounts.map((r) => [String(r._id), r.count]));

    const rollCallStreams = classStreams.map((s) => {
      const g = s.gradeId as unknown as { name?: string } | null;
      const total = sCountMap.get(String(s._id)) ?? 0;
      const marked = mCountMap.get(String(s._id)) ?? 0;
      return {
        streamId: s._id,
        label: `${g?.name ?? ''} ${s.name}`.trim(),
        studentCount: total,
        markedCount: marked,
        completed: total > 0 && marked >= total,
      };
    });

    res.json({
      success: true,
      data: {
        role,
        termContext,
        today,
        stats: {
          classStreamCount: classStreams.length,
          assignedSubjectsCount: assignments.length,
          assignedStreamCount: streamIds.length,
          rollCallsCompleted: rollCallStreams.filter((r) => r.completed).length,
        },
        rollCallStreams,
        assignments: assignments.slice(0, 8),
        announcements,
      },
    });
    return;
  }

  // PARENT
  const childrenDocs = await Student.find({
    schoolId,
    'guardians.parentUserId': toObjectId(req.user!.userId, 'user'),
  })
    .select('firstName middleName lastName admissionNumber currentGradeId currentStreamId')
    .populate('currentGradeId', 'name level')
    .populate('currentStreamId', 'name')
    .lean();

  const levels = new Set<AnnouncementTargetLevel>(['ALL']);
  for (const c of childrenDocs) {
    const g = c.currentGradeId as unknown as { level?: string } | null;
    if (g?.level && ANNOUNCEMENT_LEVELS.includes(g.level as AnnouncementTargetLevel)) {
      levels.add(g.level as AnnouncementTargetLevel);
    }
  }

  const children = await Promise.all(
    childrenDocs.map(async (child) => {
      const [finance, attAgg] = await Promise.all([
        getFinanceSummary(schoolId, activeYear?._id, activeTerm, [child._id]),
        Attendance.aggregate<{ _id: string; count: number }>([
          {
            $match: {
              schoolId,
              studentId: child._id,
              ...(activeYear ? { academicYearId: activeYear._id } : {}),
              ...(activeTerm ? { termName: activeTerm } : {}),
            },
          },
          { $group: { _id: '$status', count: { $sum: 1 } } },
        ]),
      ]);
      const counts = { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0 };
      for (const r of attAgg) {
        if (r._id in counts) counts[r._id as keyof typeof counts] = r.count;
      }
      const total = counts.PRESENT + counts.ABSENT + counts.LATE + counts.EXCUSED;
      return {
        _id: child._id,
        firstName: child.firstName,
        middleName: child.middleName,
        lastName: child.lastName,
        admissionNumber: child.admissionNumber,
        currentGradeId: child.currentGradeId,
        currentStreamId: child.currentStreamId,
        feeBalance: finance.totalBalance,
        feeBilled: finance.totalBilled,
        optionalFeeBalance: finance.optionalBalance,
        hasActiveTerm: finance.hasActiveTerm,
        attendance: {
          present: counts.PRESENT,
          absent: counts.ABSENT,
          late: counts.LATE,
          excused: counts.EXCUSED,
          total,
          rate: total > 0 ? Math.round(((counts.PRESENT + counts.LATE) / total) * 1000) / 10 : null,
        },
      };
    }),
  );

  const announcements = await Announcement.find({
    schoolId,
    audience: { $in: ['ALL', 'PARENTS'] },
    targetLevel: { $in: [...levels] },
  })
    .populate('createdBy', 'firstName lastName role')
    .sort({ isPinned: -1, createdAt: -1 })
    .limit(5)
    .lean();

  res.json({
    success: true,
    data: {
      role: 'PARENT',
      termContext,
      children,
      announcements,
    },
  });
});
