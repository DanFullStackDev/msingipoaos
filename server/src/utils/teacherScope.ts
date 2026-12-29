import { Types } from 'mongoose';
import { Role } from '../constants';
import { AcademicYear } from '../models/AcademicYear';
import { Stream } from '../models/Stream';
import { TeacherAssignment } from '../models/TeacherAssignment';
import { toObjectId } from './tenant';

/**
 * Returns the distinct stream ObjectIds assigned to a teacher for the given academic year
 * (falling back to the school's active academic year when `academicYearId` is omitted).
 * - CLASS_TEACHER & SUBJECT_TEACHER: streams where they are `classTeacherId` (class tutor)
 *   UNION `TeacherAssignment` streams.
 * - Subject-specific writes (assessments & LESSON attendance) remain gated by `TeacherAssignment`.
 * - All other non-admin roles: empty array.
 */
export async function getTeacherAssignedStreamIds(
  schoolId: Types.ObjectId,
  role: Role,
  userId: string,
  academicYearId?: Types.ObjectId | null,
): Promise<Types.ObjectId[]> {
  if (role !== 'CLASS_TEACHER' && role !== 'SUBJECT_TEACHER') {
    return [];
  }

  const teacherId = toObjectId(userId, 'user');
  let yearId = academicYearId ?? null;
  if (academicYearId === undefined) {
    const activeYear = await AcademicYear.findOne({ schoolId, isCurrent: true }).select('_id').lean();
    yearId = activeYear?._id ?? null;
  }

  const [classStreams, assignments] = await Promise.all([
    Stream.find({ schoolId, classTeacherId: teacherId }).select('_id').lean(),
    yearId
      ? TeacherAssignment.find({ schoolId, academicYearId: yearId, teacherId }).select('streamId').lean()
      : Promise.resolve([]),
  ]);

  const uniqueIds = new Set<string>();
  for (const s of classStreams) uniqueIds.add(String(s._id));
  for (const a of assignments) uniqueIds.add(String(a.streamId));
  return [...uniqueIds].map((id) => new Types.ObjectId(id));
}
