import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { AcademicYear } from '../../models/AcademicYear';
import { Announcement } from '../../models/Announcement';
import { Assessment } from '../../models/Assessment';
import { Attendance } from '../../models/Attendance';
import { Counter } from '../../models/Counter';
import { FeeStructure } from '../../models/FeeStructure';
import { FinanceSettings } from '../../models/FinanceSettings';
import { Grade } from '../../models/Grade';
import { Invoice } from '../../models/Invoice';
import { LearningArea } from '../../models/LearningArea';
import { Payment } from '../../models/Payment';
import { PortfolioItem } from '../../models/PortfolioItem';
import { School } from '../../models/School';
import { Stream } from '../../models/Stream';
import { Student } from '../../models/Student';
import { TeacherAssignment } from '../../models/TeacherAssignment';
import { TermReport } from '../../models/TermReport';
import { User } from '../../models/User';
import { Role } from '../../constants';
import { signAccessToken } from '../../utils/jwt';

let indexesInitialized = false;

export function eatTodayIso(): string {
  return new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);
}

export async function connectTestDb(): Promise<void> {
  const uri = process.env.TEST_MONGO_URI;
  if (!uri) {
    throw new Error('TEST_MONGO_URI is not set. Ensure vitest globalSetup ran.');
  }
  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(uri);
  }
  if (!indexesInitialized) {
    await Promise.all([
      School.init(),
      User.init(),
      AcademicYear.init(),
      Grade.init(),
      Stream.init(),
      LearningArea.init(),
      Student.init(),
      TeacherAssignment.init(),
      Counter.init(),
      FeeStructure.init(),
      FinanceSettings.init(),
      Invoice.init(),
      Payment.init(),
      Assessment.init(),
      TermReport.init(),
      PortfolioItem.init(),
      Attendance.init(),
      Announcement.init(),
    ]);
    indexesInitialized = true;
  }
}

export async function clearTestDb(): Promise<void> {
  const collections = mongoose.connection.collections;
  await Promise.all(Object.values(collections).map((c) => c.deleteMany({})));
}

export async function disconnectTestDb(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

export function authHeaderFor(user: {
  _id: mongoose.Types.ObjectId;
  role: Role;
  schoolId: mongoose.Types.ObjectId | null;
  tokenVersion?: number;
}): { Authorization: string } {
  const token = signAccessToken({
    userId: String(user._id),
    role: user.role,
    schoolId: user.schoolId ? String(user.schoolId) : null,
    tokenVersion: user.tokenVersion ?? 0,
  });
  return { Authorization: `Bearer ${token}` };
}

export function signModernPaystackWebhook(rawBody: string, secret = process.env.PAYSTACK_WEBHOOK_SECRET!): string {
  const ts = Math.floor(Date.now() / 1000);
  const sig = crypto.createHmac('sha512', secret).update(`${ts}.${rawBody}`).digest('hex');
  return `t=${ts},v1=${sig}`;
}

export async function seedSchoolContext(prefix: string) {
  const p = prefix.toUpperCase();
  const slug = prefix.toLowerCase();
  const passwordHash = await bcrypt.hash('TestPass!2026', 6);

  const school = await School.create({
    name: `${p} Academy`,
    slug: `${slug}-academy`,
    code: `${p}01`,
    email: `info@${slug}.ac.ke`,
    levelsOffered: ['PRE_PRIMARY', 'PRIMARY', 'JUNIOR_SCHOOL'],
    subscriptionStatus: 'ACTIVE',
    isActive: true,
  });

  // Term 1 spans 30 days ago through 30 days from today (EAT) so today's attendance always falls in Term 1.
  const nowMs = Date.now() + 3 * 3_600_000;
  const t1Start = new Date(nowMs - 30 * 86_400_000);
  const t1End = new Date(nowMs + 30 * 86_400_000);
  const t2Start = new Date(nowMs + 35 * 86_400_000);
  const t2End = new Date(nowMs + 95 * 86_400_000);
  const t3Start = new Date(nowMs + 100 * 86_400_000);
  const t3End = new Date(nowMs + 160 * 86_400_000);

  const academicYear = await AcademicYear.create({
    schoolId: school._id,
    name: '2026',
    isCurrent: true,
    status: 'ACTIVE',
    terms: [
      { name: 'Term 1', startDate: t1Start, endDate: t1End, isCurrent: true },
      { name: 'Term 2', startDate: t2Start, endDate: t2End, isCurrent: false },
      { name: 'Term 3', startDate: t3Start, endDate: t3End, isCurrent: false },
    ],
  });

  const makeUser = (role: Role, label: string, phone?: string) =>
    User.create({
      schoolId: school._id,
      firstName: p,
      lastName: label,
      email: `${label.toLowerCase()}@${slug}.ac.ke`,
      phone,
      passwordHash,
      role,
      isActive: true,
      tokenVersion: 0,
      mustChangePassword: false,
    });

  const [admin, deputy, bursar, classTeacher, subjectTeacher, parent, otherParent] = await Promise.all([
    makeUser('SCHOOL_ADMIN', 'Admin'),
    makeUser('DEPUTY_HEAD', 'Deputy'),
    makeUser('BURSAR', 'Bursar'),
    makeUser('CLASS_TEACHER', 'ClassTeacher'),
    makeUser('SUBJECT_TEACHER', 'SubjectTeacher'),
    makeUser('PARENT', 'Parent', '+254712000001'),
    makeUser('PARENT', 'OtherParent', '+254712000002'),
  ]);

  const grade = await Grade.create({
    schoolId: school._id,
    name: 'Grade 7',
    order: 9,
    level: 'JUNIOR_SCHOOL',
  });

  const stream = await Stream.create({
    schoolId: school._id,
    gradeId: grade._id,
    name: 'North',
    classTeacherId: classTeacher._id,
    capacity: 40,
  });

  const learningArea = await LearningArea.create({
    schoolId: school._id,
    name: 'Mathematics',
    code: 'MATH',
    level: 'JUNIOR_SCHOOL',
    isCore: true,
    strands: [{ name: 'Numbers', subStrands: ['Whole Numbers'] }],
  });

  await TeacherAssignment.create({
    schoolId: school._id,
    academicYearId: academicYear._id,
    teacherId: subjectTeacher._id,
    gradeId: grade._id,
    streamId: stream._id,
    learningAreaId: learningArea._id,
  });

  const student = await Student.create({
    schoolId: school._id,
    admissionNumber: `${p}-001`,
    upi: `${p}UPI001`,
    birthCertificateNumber: `${p}-BC-999`,
    firstName: 'Amani',
    lastName: `${p}`,
    gender: 'FEMALE',
    dateOfBirth: new Date('2013-05-10'),
    currentGradeId: grade._id,
    currentStreamId: stream._id,
    boardingStatus: 'DAY',
    medicalNotes: 'Peanut allergy — sensitive test note',
    status: 'ACTIVE',
    guardians: [{ parentUserId: parent._id, relationship: 'MOTHER', isPrimary: true }],
  });

  const otherStudent = await Student.create({
    schoolId: school._id,
    admissionNumber: `${p}-002`,
    upi: `${p}UPI002`,
    firstName: 'Baraka',
    lastName: `${p}`,
    gender: 'MALE',
    dateOfBirth: new Date('2013-07-20'),
    currentGradeId: grade._id,
    currentStreamId: stream._id,
    boardingStatus: 'DAY',
    status: 'ACTIVE',
    guardians: [{ parentUserId: otherParent._id, relationship: 'FATHER', isPrimary: true }],
  });

  return {
    school,
    academicYear,
    grade,
    stream,
    learningArea,
    admin,
    deputy,
    bursar,
    classTeacher,
    subjectTeacher,
    parent,
    otherParent,
    student,
    otherStudent,
  };
}
