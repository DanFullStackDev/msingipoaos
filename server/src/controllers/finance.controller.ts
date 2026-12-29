import crypto from 'node:crypto';
import { Request, Response } from 'express';
import mongoose, { Types } from 'mongoose';
import { z } from 'zod';
import { env } from '../config/env';
import {
  CURRICULUM_LEVELS,
  CurriculumLevel,
  INVOICE_CATEGORIES,
  InvoiceCategory,
  INVOICE_STATUSES,
  InvoiceStatus,
  PAYMENT_METHODS,
  PaymentMethod,
  PAYMENT_STATUSES,
  PaymentStatus,
  SCHOOL_LEVEL_TO_CURRICULUM_LEVELS,
  TERM_NAMES,
  TermName,
} from '../constants';
import { AcademicYear } from '../models/AcademicYear';
import { nextSequence } from '../models/Counter';
import { FeeStructure, IFeeStructure } from '../models/FeeStructure';
import { DEFAULT_CONFIRMATION_INSTRUCTIONS, FinanceSettings } from '../models/FinanceSettings';
import { Grade } from '../models/Grade';
import { Invoice } from '../models/Invoice';
import { Payment } from '../models/Payment';
import { School } from '../models/School';
import { Stream } from '../models/Stream';
import { Student } from '../models/Student';
import { User } from '../models/User';
import * as paystackService from '../services/paystack.service';
import { buildCsvWithBom } from '../utils/csv';
import { AppError, asyncHandler } from '../utils/http';
import { getSchoolId, toObjectId } from '../utils/tenant';
import {
  cloneFeeStructuresSchema,
  createExtraFeeSchema,
  createFeeStructureSchema,
  generateInvoicesSchema,
  manualPaymentSchema,
  normalizePaymentReference,
  paystackInitSchema,
  resolvePaymentSchema,
  reversePaymentSchema,
  updateFeeStructureSchema,
  updateFinanceSettingsSchema,
} from '../validators/finance.validators';

const roundKes = (n: number) => Math.round(n * 100) / 100;
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const termShort = (t: TermName) => (t === 'Term 1' ? 'T1' : t === 'Term 2' ? 'T2' : 'T3');
const eatYearTag = () => new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 4);
const yearTagFromName = (name: string) => {
  const match = name.match(/\d{4}/);
  return match ? match[0] : name.replace(/[^A-Za-z0-9]/g, '').slice(0, 6) || eatYearTag();
};

async function resolveReceiptYearTag(
  schoolId: Types.ObjectId,
  academicYearId?: Types.ObjectId,
  session?: mongoose.ClientSession,
): Promise<string> {
  const query = academicYearId ? { _id: academicYearId, schoolId } : { schoolId, isCurrent: true };
  const year = await AcademicYear.findOne(query)
    .select('name')
    .session(session ?? null)
    .lean();
  return year ? yearTagFromName(year.name) : eatYearTag();
}

async function resolveAcademicYear(schoolId: Types.ObjectId, academicYearId?: string) {
  const query = academicYearId
    ? { _id: toObjectId(academicYearId, 'academic year'), schoolId }
    : { schoolId, isCurrent: true };
  const year = await AcademicYear.findOne(query).select('_id name').lean();
  if (!year) {
    throw new AppError(
      400,
      academicYearId
        ? 'Academic year not found'
        : 'Activate an academic year in Academics before managing fees and invoices',
    );
  }
  return year;
}

async function getParentStudentIds(schoolId: Types.ObjectId, parentUserId: string): Promise<Types.ObjectId[]> {
  const rows = await Student.find({
    schoolId,
    'guardians.parentUserId': toObjectId(parentUserId, 'user'),
  })
    .select('_id')
    .lean();
  return rows.map((r) => r._id);
}

const populateFeeStructure = (q: ReturnType<typeof FeeStructure.findOne>) =>
  q.populate('academicYearId', 'name').populate('gradeId', 'name order level');

const populateInvoice = (q: ReturnType<typeof Invoice.findOne>) =>
  q
    .populate({
      path: 'studentId',
      select: 'firstName middleName lastName admissionNumber currentGradeId currentStreamId boardingStatus',
      populate: [
        { path: 'currentGradeId', select: 'name level' },
        { path: 'currentStreamId', select: 'name' },
      ],
    })
    .populate('academicYearId', 'name');

const EMPTY_INVOICE_SUMMARY = {
  totalBilled: 0,
  totalCollected: 0,
  totalBalance: 0,
  collectionRate: 0,
  optionalBilled: 0,
  optionalCollected: 0,
  optionalBalance: 0,
};

const populatePayment = (q: ReturnType<typeof Payment.findOne>) =>
  q
    .populate('studentId', 'firstName middleName lastName admissionNumber')
    .populate('invoiceId', 'invoiceNumber termName category title isOptional totalAmount amountPaid balance status')
    .populate('recordedBy', 'firstName lastName role')
    .populate('reversedBy', 'firstName lastName role')
    .populate('resolvedBy', 'firstName lastName role');

// --------------------------------------------------------------- Paystack helper

async function settlePaystackPayment({
  reference,
  verifiedData,
  expectedSchoolId,
  allowedStudentIds,
}: {
  reference: string;
  verifiedData: paystackService.PaystackVerifiedTransaction;
  expectedSchoolId?: Types.ObjectId;
  allowedStudentIds?: Types.ObjectId[];
}): Promise<{ paymentId: Types.ObjectId; invoiceId: Types.ObjectId; schoolId: Types.ObjectId; alreadySettled: boolean } | null> {
  const session = await mongoose.startSession();
  try {
    let outcome: {
      paymentId: Types.ObjectId;
      invoiceId: Types.ObjectId;
      schoolId: Types.ObjectId;
      alreadySettled: boolean;
    } | null = null;

    await session.withTransaction(async () => {
      const payment = await Payment.findOne({
        reference,
        ...(expectedSchoolId ? { schoolId: expectedSchoolId } : {}),
      }).session(session);

      if (!payment) {
        outcome = null;
        return;
      }

      if (allowedStudentIds && !allowedStudentIds.some((id) => id.equals(payment.studentId))) {
        throw new AppError(403, 'You do not have permission to access this payment');
      }

      // Idempotent guard: never double-credit an already settled or flagged payment.
      if (payment.status === 'SUCCESS' || payment.status === 'NEEDS_REVIEW') {
        outcome = {
          paymentId: payment._id,
          invoiceId: payment.invoiceId,
          schoolId: payment.schoolId,
          alreadySettled: true,
        };
        return;
      }

      const gatewayStatus = String(verifiedData.status ?? '').toLowerCase();
      if (gatewayStatus !== 'success') {
        if (gatewayStatus === 'failed' || gatewayStatus === 'abandoned' || gatewayStatus === 'reversed') {
          payment.status = 'FAILED';
          payment.paystackData = {
            channel: verifiedData.channel,
            gatewayResponse: verifiedData.gateway_response,
            currency: verifiedData.currency,
            amountSubunits: verifiedData.amount,
            status: verifiedData.status,
          };
          await payment.save({ session });
        }
        outcome = {
          paymentId: payment._id,
          invoiceId: payment.invoiceId,
          schoolId: payment.schoolId,
          alreadySettled: false,
        };
        return;
      }

      const paidAt = verifiedData.paid_at ? new Date(verifiedData.paid_at) : new Date();
      const basePaystackData = {
        channel: verifiedData.channel,
        gatewayResponse: verifiedData.gateway_response,
        currency: verifiedData.currency,
        amountSubunits: verifiedData.amount,
        paidAt: verifiedData.paid_at,
      };

      const expectedSubunits = Math.round(payment.amount * 100);
      const receivedCurrency = String(verifiedData.currency ?? '').toUpperCase();
      const receivedSubunits = Number(verifiedData.amount);
      if (
        receivedCurrency !== 'KES' ||
        !Number.isFinite(receivedSubunits) ||
        receivedSubunits !== expectedSubunits
      ) {
        const receivedDisplay = Number.isFinite(receivedSubunits)
          ? roundKes(receivedSubunits / 100).toLocaleString()
          : String(verifiedData.amount ?? 'unknown');
        payment.status = 'NEEDS_REVIEW';
        payment.reviewReason =
          receivedCurrency !== 'KES'
            ? `Currency mismatch: gateway settled ${receivedCurrency || 'UNKNOWN'} ${receivedDisplay}, expected KES ${payment.amount.toLocaleString()}`
            : `Amount mismatch: gateway settled KES ${receivedDisplay}, expected KES ${payment.amount.toLocaleString()}`;
        payment.paidAt = paidAt;
        payment.paystackData = basePaystackData;
        await payment.save({ session });
        outcome = {
          paymentId: payment._id,
          invoiceId: payment.invoiceId,
          schoolId: payment.schoolId,
          alreadySettled: false,
        };
        return;
      }

      const invoice = await Invoice.findOne({ _id: payment.invoiceId, schoolId: payment.schoolId }).session(session);

      if (!invoice || invoice.status === 'VOID') {
        payment.status = 'NEEDS_REVIEW';
        payment.reviewReason = !invoice
          ? 'Target invoice missing before settlement'
          : 'Invoice voided before settlement';
        payment.excessAmount = payment.amount;
        payment.paidAt = paidAt;
        payment.paystackData = basePaystackData;
        await payment.save({ session });
        outcome = {
          paymentId: payment._id,
          invoiceId: payment.invoiceId,
          schoolId: payment.schoolId,
          alreadySettled: false,
        };
        return;
      }

      const creditable = roundKes(Math.min(payment.amount, Math.max(0, invoice.balance)));
      const excess = roundKes(Math.max(0, payment.amount - creditable));

      if (creditable > 0) {
        invoice.amountPaid = roundKes(invoice.amountPaid + creditable);
        invoice.balance = Math.max(0, roundKes(invoice.totalAmount - invoice.amountPaid));
        invoice.status = invoice.balance <= 0 ? 'PAID' : 'PARTIAL';
        await invoice.save({ session });
      }

      if (excess > 0) {
        payment.status = 'NEEDS_REVIEW';
        payment.excessAmount = excess;
        payment.reviewReason =
          creditable > 0
            ? `Overpayment of KES ${excess.toLocaleString()} (credited KES ${creditable.toLocaleString()} to clear invoice)`
            : `Overpayment of KES ${excess.toLocaleString()} on an already paid invoice`;
      } else {
        payment.status = 'SUCCESS';
      }

      payment.paidAt = paidAt;
      payment.paystackData = {
        ...basePaystackData,
        creditedAmount: creditable,
        ...(excess > 0 ? { excessAmount: excess } : {}),
      };
      await payment.save({ session });

      outcome = {
        paymentId: payment._id,
        invoiceId: payment.invoiceId,
        schoolId: payment.schoolId,
        alreadySettled: false,
      };
    });

    return outcome;
  } finally {
    await session.endSession();
  }
}

// --------------------------------------------------------------- Fee Structures

export const listFeeStructures = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const filter: Record<string, unknown> = { schoolId };

  if (typeof req.query.academicYearId === 'string' && req.query.academicYearId !== '') {
    filter.academicYearId = toObjectId(req.query.academicYearId, 'academic year');
  }
  if (typeof req.query.termName === 'string' && req.query.termName !== '') {
    if (!TERM_NAMES.includes(req.query.termName as TermName)) throw new AppError(400, 'Invalid term');
    filter.termName = req.query.termName;
  }
  if (typeof req.query.level === 'string' && req.query.level !== '') {
    if (!CURRICULUM_LEVELS.includes(req.query.level as CurriculumLevel)) throw new AppError(400, 'Invalid level');
    filter.level = req.query.level;
  }

  const feeStructures = await FeeStructure.find(filter)
    .populate('academicYearId', 'name')
    .populate('gradeId', 'name order level')
    .sort({ level: 1, termName: 1, createdAt: -1 })
    .lean();

  res.json({ success: true, data: { feeStructures } });
});

export const createFeeStructure = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const input = req.body as z.infer<typeof createFeeStructureSchema>;

  const school = await School.findById(schoolId).select('levelsOffered').lean();
  if (!school) throw new AppError(404, 'School not found');
  const allowedLevels = school.levelsOffered.flatMap((l) => SCHOOL_LEVEL_TO_CURRICULUM_LEVELS[l]);
  if (!allowedLevels.includes(input.level)) {
    throw new AppError(400, 'Selected level is not offered by this school');
  }

  const year = await resolveAcademicYear(schoolId, input.academicYearId);
  let gradeId: Types.ObjectId | null = null;
  if (input.gradeId) {
    const grade = await Grade.findOne({ _id: toObjectId(input.gradeId, 'grade'), schoolId })
      .select('_id level name')
      .lean();
    if (!grade) throw new AppError(404, 'Grade not found');
    if (grade.level !== input.level) {
      throw new AppError(400, `${grade.name} does not belong to the selected level`);
    }
    gradeId = grade._id;
  }

  const totalMandatoryAmount = roundKes(
    input.items.reduce((acc, it) => (it.isOptional ? acc : acc + it.amount), 0),
  );

  const created = await FeeStructure.create({
    schoolId,
    academicYearId: year._id,
    termName: input.termName,
    level: input.level,
    gradeId,
    boardingStatus: input.boardingStatus,
    items: input.items,
    totalMandatoryAmount,
  }).catch((err) => {
    if (err?.code === 11000) {
      throw new AppError(409, 'A fee structure already exists for this year, term, level/grade, and boarding status');
    }
    throw err;
  });

  const feeStructure = await populateFeeStructure(FeeStructure.findOne({ _id: created._id, schoolId })).lean();
  res.status(201).json({ success: true, message: 'Fee structure created', data: { feeStructure } });
});

export const updateFeeStructure = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const input = req.body as z.infer<typeof updateFeeStructureSchema>;

  const doc = await FeeStructure.findOne({ _id: toObjectId(req.params.id), schoolId });
  if (!doc) throw new AppError(404, 'Fee structure not found');

  if (input.gradeId !== undefined) {
    if (input.gradeId === null) {
      doc.gradeId = null;
    } else {
      const grade = await Grade.findOne({ _id: toObjectId(input.gradeId, 'grade'), schoolId })
        .select('_id level name')
        .lean();
      if (!grade) throw new AppError(404, 'Grade not found');
      if (grade.level !== doc.level) {
        throw new AppError(400, `${grade.name} does not belong to this fee structure’s level`);
      }
      doc.gradeId = grade._id;
    }
  }
  if (input.boardingStatus !== undefined) doc.boardingStatus = input.boardingStatus;
  if (input.items !== undefined) doc.items = input.items;

  await doc.save().catch((err) => {
    if (err?.code === 11000) {
      throw new AppError(409, 'A fee structure already exists for this combination');
    }
    throw err;
  });

  const feeStructure = await populateFeeStructure(FeeStructure.findOne({ _id: doc._id, schoolId })).lean();
  res.json({ success: true, message: 'Fee structure updated', data: { feeStructure } });
});

export const deleteFeeStructure = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const result = await FeeStructure.deleteOne({ _id: toObjectId(req.params.id), schoolId });
  if (result.deletedCount === 0) throw new AppError(404, 'Fee structure not found');
  res.json({ success: true, message: 'Fee structure deleted' });
});

// --------------------------------------------------------------------- Invoices

function matchFeeStructure(
  structures: Array<IFeeStructure & { _id: Types.ObjectId }>,
  level: CurriculumLevel,
  gradeId: Types.ObjectId,
  boardingStatus: 'DAY' | 'BOARDING',
) {
  const sameLevel = structures.filter((f) => f.level === level);
  const gradeStr = String(gradeId);
  return (
    sameLevel.find((f) => f.gradeId && String(f.gradeId) === gradeStr && f.boardingStatus === boardingStatus) ??
    sameLevel.find((f) => f.gradeId && String(f.gradeId) === gradeStr && f.boardingStatus === 'ALL') ??
    sameLevel.find((f) => !f.gradeId && f.boardingStatus === boardingStatus) ??
    sameLevel.find((f) => !f.gradeId && f.boardingStatus === 'ALL') ??
    null
  );
}

const eatTodayIso = () => new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);

type GuardianEntry = {
  isPrimary?: boolean;
  parentUserId?: { firstName?: string; lastName?: string; phone?: string } | null;
};

function pickPrimaryGuardian(guardians?: GuardianEntry[] | null): {
  firstName: string;
  lastName: string;
  phone?: string;
} | null {
  if (!Array.isArray(guardians) || guardians.length === 0) return null;
  const chosen =
    guardians.find((g) => g.isPrimary && g.parentUserId?.phone) ??
    guardians.find((g) => g.parentUserId?.phone) ??
    guardians.find((g) => g.isPrimary && g.parentUserId) ??
    guardians.find((g) => g.parentUserId);
  const p = chosen?.parentUserId;
  if (!p?.firstName) return null;
  return {
    firstName: p.firstName,
    lastName: p.lastName ?? '',
    ...(p.phone ? { phone: p.phone } : {}),
  };
}

export const cloneFeeStructures = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const input = req.body as z.infer<typeof cloneFeeStructuresSchema>;

  const sourceYearId = toObjectId(input.sourceAcademicYearId, 'source academic year');
  const targetYearId = toObjectId(input.targetAcademicYearId, 'target academic year');

  const [sourceYear, targetYear] = await Promise.all([
    AcademicYear.findOne({ _id: sourceYearId, schoolId }).select('_id name').lean(),
    AcademicYear.findOne({ _id: targetYearId, schoolId }).select('_id name').lean(),
  ]);
  if (!sourceYear) throw new AppError(404, 'Source academic year not found');
  if (!targetYear) throw new AppError(404, 'Target academic year not found');

  const sourceStructures = await FeeStructure.find({
    schoolId,
    academicYearId: sourceYearId,
    termName: input.sourceTermName,
  }).lean();

  if (sourceStructures.length === 0) {
    throw new AppError(
      400,
      `No fee structures found in ${sourceYear.name} ${input.sourceTermName} to clone`,
    );
  }

  const existingTargets = await FeeStructure.find({
    schoolId,
    academicYearId: targetYearId,
    termName: input.targetTermName,
  })
    .select('level gradeId boardingStatus')
    .lean();

  const existingKeys = new Set(
    existingTargets.map((f) => `${f.level}:${f.gradeId ? String(f.gradeId) : 'ALL'}:${f.boardingStatus}`),
  );

  const toInsert = sourceStructures
    .filter((f) => !existingKeys.has(`${f.level}:${f.gradeId ? String(f.gradeId) : 'ALL'}:${f.boardingStatus}`))
    .map((f) => ({
      schoolId,
      academicYearId: targetYearId,
      termName: input.targetTermName,
      level: f.level,
      gradeId: f.gradeId ?? null,
      boardingStatus: f.boardingStatus,
      items: f.items.map((it) => ({ name: it.name, amount: it.amount, isOptional: it.isOptional })),
      totalMandatoryAmount: roundKes(
        f.items.reduce((acc, it) => (it.isOptional ? acc : acc + it.amount), 0),
      ),
    }));

  const skipped = sourceStructures.length - toInsert.length;

  if (toInsert.length === 0) {
    res.status(200).json({
      success: true,
      message: `All ${skipped} fee structure${skipped === 1 ? '' : 's'} already exist in ${targetYear.name} ${input.targetTermName}`,
      data: { created: 0, skipped },
    });
    return;
  }

  await FeeStructure.insertMany(toInsert, { ordered: true });
  res.status(201).json({
    success: true,
    message: `Cloned ${toInsert.length} fee structure${toInsert.length === 1 ? '' : 's'} to ${targetYear.name} ${input.targetTermName}${skipped ? ` (${skipped} skipped — already exist)` : ''}`,
    data: { created: toInsert.length, skipped },
  });
});

export const generateInvoices = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const input = req.body as z.infer<typeof generateInvoicesSchema>;

  const year = await resolveAcademicYear(schoolId, input.academicYearId);

  let grades: Array<{ _id: Types.ObjectId; name: string; level: CurriculumLevel }>;
  let students: Array<{ _id: Types.ObjectId; currentGradeId: Types.ObjectId; boardingStatus: 'DAY' | 'BOARDING' }>;

  if (input.studentId) {
    const single = await Student.findOne({
      _id: toObjectId(input.studentId, 'student'),
      schoolId,
      status: 'ACTIVE',
    })
      .select('_id currentGradeId boardingStatus')
      .lean();
    if (!single) {
      throw new AppError(404, 'Active learner not found in this school');
    }
    const grade = await Grade.findOne({ _id: single.currentGradeId, schoolId })
      .select('_id name level')
      .lean();
    if (!grade) {
      throw new AppError(404, 'Learner’s grade was not found');
    }
    grades = [grade];
    students = [single];
  } else {
    const gradeFilter: Record<string, unknown> = { schoolId };
    if (input.gradeId) gradeFilter._id = toObjectId(input.gradeId, 'grade');
    else if (input.level) gradeFilter.level = input.level;

    grades = await Grade.find(gradeFilter).select('_id name level').lean();
    if (grades.length === 0) {
      throw new AppError(404, 'No matching grades found for this school');
    }

    students = await Student.find({
      schoolId,
      status: 'ACTIVE',
      currentGradeId: { $in: grades.map((g) => g._id) },
    })
      .select('_id currentGradeId boardingStatus')
      .lean();
  }

  const gradeMap = new Map(grades.map((g) => [String(g._id), g]));
  const levels = [...new Set(grades.map((g) => g.level))];

  if (students.length === 0) {
    res.json({
      success: true,
      message: 'No active learners found in the selected scope',
      data: { created: 0, skipped: 0, missingFeeStructure: 0 },
    });
    return;
  }

  const structures = await FeeStructure.find({
    schoolId,
    academicYearId: year._id,
    termName: input.termName,
    level: { $in: levels },
  }).lean();

  const yearTag = yearTagFromName(year.name);
  const tCode = termShort(input.termName);

  const session = await mongoose.startSession();
  try {
    let createdCount = 0;
    let skipped = 0;
    let missingFeeStructure = 0;

    await session.withTransaction(async () => {
      createdCount = 0;
      skipped = 0;
      missingFeeStructure = 0;

      const existingInvoices = await Invoice.find({
        schoolId,
        academicYearId: year._id,
        termName: input.termName,
        category: { $ne: 'EXTRA_FEE' },
        status: { $in: ['UNPAID', 'PARTIAL', 'PAID'] },
        studentId: { $in: students.map((s) => s._id) },
      })
        .select('studentId')
        .session(session)
        .lean();

      const invoicedSet = new Set(existingInvoices.map((i) => String(i.studentId)));
      const toCreate: Array<{
        studentId: Types.ObjectId;
        items: { name: string; amount: number }[];
        totalAmount: number;
      }> = [];

      for (const s of students) {
        if (invoicedSet.has(String(s._id))) {
          skipped++;
          continue;
        }
        const grade = gradeMap.get(String(s.currentGradeId));
        if (!grade) continue;

        const fs = matchFeeStructure(
          structures as Array<IFeeStructure & { _id: Types.ObjectId }>,
          grade.level,
          grade._id,
          s.boardingStatus,
        );
        if (!fs) {
          missingFeeStructure++;
          continue;
        }

        const items = fs.items
          .filter((it) => input.includeOptionalItems || !it.isOptional)
          .map((it) => ({ name: it.name, amount: it.amount }));
        const totalAmount = roundKes(items.reduce((acc, it) => acc + it.amount, 0));

        toCreate.push({ studentId: s._id, items, totalAmount });
      }

      if (toCreate.length === 0) {
        return;
      }

      const startSeq = await nextSequence(schoolId, `INV-${yearTag}-${tCode}`, toCreate.length, session);
      const docs = toCreate.map((row, idx) => ({
        schoolId,
        invoiceNumber: `INV-${yearTag}-${tCode}-${String(startSeq + idx).padStart(4, '0')}`,
        studentId: row.studentId,
        academicYearId: year._id,
        termName: input.termName,
        category: 'TERM_FEE' as const,
        isOptional: false,
        items: row.items,
        totalAmount: row.totalAmount,
        amountPaid: 0,
        balance: row.totalAmount,
        status: row.totalAmount === 0 ? ('PAID' as const) : ('UNPAID' as const),
        ...(input.dueDate ? { dueDate: input.dueDate } : {}),
      }));

      await Invoice.insertMany(docs, { session, ordered: true });
      createdCount = docs.length;
    });

    if (createdCount === 0) {
      if (missingFeeStructure > 0 && skipped === 0) {
        throw new AppError(
          400,
          `No matching fee structure found for ${input.termName} (${year.name}). Create one in the Fee Structures tab first.`,
        );
      }
      res.json({
        success: true,
        message: `No new invoices created (${skipped} already invoiced, ${missingFeeStructure} missing fee structure)`,
        data: { created: 0, skipped, missingFeeStructure },
      });
      return;
    }

    res.status(201).json({
      success: true,
      message: `Generated ${createdCount} invoice${createdCount === 1 ? '' : 's'}${skipped ? ` (${skipped} skipped — already invoiced)` : ''}`,
      data: { created: createdCount, skipped, missingFeeStructure },
    });
  } catch (err) {
    if ((err as { code?: number })?.code === 11000) {
      throw new AppError(409, 'Invoices were concurrently generated for one or more learners. Please refresh and try again.');
    }
    throw err;
  } finally {
    await session.endSession();
  }
});

export const listInvoices = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);

  const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit ?? '25'), 10) || 25));
  const skip = (page - 1) * limit;

  const filter: Record<string, unknown> = { schoolId };

  if (typeof req.query.academicYearId === 'string' && req.query.academicYearId !== '') {
    filter.academicYearId = toObjectId(req.query.academicYearId, 'academic year');
  }
  if (typeof req.query.termName === 'string' && req.query.termName !== '') {
    if (!TERM_NAMES.includes(req.query.termName as TermName)) throw new AppError(400, 'Invalid term filter');
    filter.termName = req.query.termName;
  }
  if (typeof req.query.status === 'string' && req.query.status !== '') {
    if (!INVOICE_STATUSES.includes(req.query.status as InvoiceStatus)) throw new AppError(400, 'Invalid status filter');
    filter.status = req.query.status;
  }
  if (typeof req.query.category === 'string' && req.query.category !== '') {
    if (!INVOICE_CATEGORIES.includes(req.query.category as InvoiceCategory)) {
      throw new AppError(400, 'Invalid category filter');
    }
    filter.category = req.query.category === 'TERM_FEE' ? { $ne: 'EXTRA_FEE' } : 'EXTRA_FEE';
  }

  let allowedStudentIds: Types.ObjectId[] | null = null;

  // Strict parent isolation: parents can ONLY view non-voided invoices for their linked children.
  if (req.user!.role === 'PARENT') {
    if (filter.status === 'VOID') {
      res.json({
        success: true,
        data: {
          invoices: [],
          summary: EMPTY_INVOICE_SUMMARY,
          pagination: { page, limit, total: 0, totalPages: 1 },
        },
      });
      return;
    }
    if (!filter.status) {
      filter.status = { $ne: 'VOID' };
    }
    allowedStudentIds = await getParentStudentIds(schoolId, req.user!.userId);
    if (allowedStudentIds.length === 0) {
      res.json({
        success: true,
        data: {
          invoices: [],
          summary: EMPTY_INVOICE_SUMMARY,
          pagination: { page, limit, total: 0, totalPages: 1 },
        },
      });
      return;
    }
  }

  if (typeof req.query.studentId === 'string' && req.query.studentId !== '') {
    const requested = toObjectId(req.query.studentId, 'student');
    if (allowedStudentIds) {
      allowedStudentIds = allowedStudentIds.filter((id) => id.equals(requested));
      if (allowedStudentIds.length === 0) {
        res.json({
          success: true,
          data: {
            invoices: [],
            summary: EMPTY_INVOICE_SUMMARY,
            pagination: { page, limit, total: 0, totalPages: 1 },
          },
        });
        return;
      }
    } else {
      allowedStudentIds = [requested];
    }
  }

  if (typeof req.query.gradeId === 'string' && req.query.gradeId !== '') {
    const gradeStudents = await Student.find({
      schoolId,
      currentGradeId: toObjectId(req.query.gradeId, 'grade'),
      ...(allowedStudentIds ? { _id: { $in: allowedStudentIds } } : {}),
    })
      .select('_id')
      .lean();
    allowedStudentIds = gradeStudents.map((s) => s._id);
    if (allowedStudentIds.length === 0) {
      res.json({
        success: true,
        data: {
          invoices: [],
          summary: EMPTY_INVOICE_SUMMARY,
          pagination: { page, limit, total: 0, totalPages: 1 },
        },
      });
      return;
    }
  }

  if (allowedStudentIds !== null) {
    filter.studentId = { $in: allowedStudentIds };
  }

  if (typeof req.query.search === 'string' && req.query.search.trim() !== '') {
    const rx = new RegExp(escapeRegex(req.query.search.trim()), 'i');
    const matchedStudents = await Student.find({
      schoolId,
      ...(allowedStudentIds ? { _id: { $in: allowedStudentIds } } : {}),
      $or: [{ firstName: rx }, { middleName: rx }, { lastName: rx }, { admissionNumber: rx }],
    })
      .select('_id')
      .lean();

    filter.$or = [
      { invoiceNumber: rx },
      { title: rx },
      ...(matchedStudents.length > 0 ? [{ studentId: { $in: matchedStudents.map((s) => s._id) } }] : []),
    ];
  }

  // Exclude VOID invoices from financial KPI totals so voiding never inflates billing.
  const kpiMatch = { ...filter, ...(filter.status ? {} : { status: { $ne: 'VOID' } }) };

  const isParent = req.user!.role === 'PARENT';
  const [invoicesRaw, total, agg] = await Promise.all([
    Invoice.find(filter)
      .populate({
        path: 'studentId',
        select: isParent
          ? 'firstName middleName lastName admissionNumber currentGradeId currentStreamId boardingStatus'
          : 'firstName middleName lastName admissionNumber currentGradeId currentStreamId boardingStatus guardians',
        populate: [
          { path: 'currentGradeId', select: 'name level' },
          { path: 'currentStreamId', select: 'name' },
          ...(!isParent ? [{ path: 'guardians.parentUserId', select: 'firstName lastName phone' }] : []),
        ],
      })
      .populate('academicYearId', 'name')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Invoice.countDocuments(filter),
    Invoice.aggregate<{
      totalBilled: number;
      totalCollected: number;
      totalBalance: number;
      optionalBilled: number;
      optionalCollected: number;
      optionalBalance: number;
    }>([
      { $match: kpiMatch },
      {
        $group: {
          _id: null,
          totalBilled: { $sum: { $cond: [{ $eq: ['$isOptional', true] }, 0, '$totalAmount'] } },
          totalCollected: { $sum: { $cond: [{ $eq: ['$isOptional', true] }, 0, '$amountPaid'] } },
          totalBalance: { $sum: { $cond: [{ $eq: ['$isOptional', true] }, 0, '$balance'] } },
          optionalBilled: { $sum: { $cond: [{ $eq: ['$isOptional', true] }, '$totalAmount', 0] } },
          optionalCollected: { $sum: { $cond: [{ $eq: ['$isOptional', true] }, '$amountPaid', 0] } },
          optionalBalance: { $sum: { $cond: [{ $eq: ['$isOptional', true] }, '$balance', 0] } },
        },
      },
    ]),
  ]);

  const invoices = isParent
    ? invoicesRaw
    : invoicesRaw.map((inv) => {
        const studentObj = inv.studentId as unknown as
          | (Record<string, unknown> & { guardians?: GuardianEntry[] })
          | null;
        if (!studentObj) return inv;
        const primaryGuardian = pickPrimaryGuardian(studentObj.guardians);
        const rest = { ...studentObj };
        delete rest.guardians;
        return {
          ...inv,
          studentId: {
            ...rest,
            primaryGuardian,
          },
        };
      });

  const raw = agg[0] ?? EMPTY_INVOICE_SUMMARY;
  const totalBilled = roundKes(raw.totalBilled);
  const totalCollected = roundKes(raw.totalCollected);
  const totalBalance = roundKes(raw.totalBalance);
  const optionalBilled = roundKes(raw.optionalBilled);
  const optionalCollected = roundKes(raw.optionalCollected);
  const optionalBalance = roundKes(raw.optionalBalance);
  const collectionRate = totalBilled > 0 ? Math.round((totalCollected / totalBilled) * 1000) / 10 : 0;

  res.json({
    success: true,
    data: {
      invoices,
      summary: {
        totalBilled,
        totalCollected,
        totalBalance,
        collectionRate,
        optionalBilled,
        optionalCollected,
        optionalBalance,
      },
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    },
  });
});

export const voidInvoice = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const doc = await Invoice.findOne({ _id: toObjectId(req.params.id), schoolId });
  if (!doc) throw new AppError(404, 'Invoice not found');
  if (doc.status === 'VOID') throw new AppError(409, 'Invoice is already voided');
  if (doc.amountPaid > 0) {
    throw new AppError(409, 'Cannot void an invoice that already has recorded payments');
  }
  const hasPending = await Payment.exists({ schoolId, invoiceId: doc._id, status: 'PENDING' });
  if (hasPending) {
    throw new AppError(409, 'Cannot void an invoice with a pending payment in progress');
  }
  const hasReview = await Payment.exists({ schoolId, invoiceId: doc._id, status: 'NEEDS_REVIEW' });
  if (hasReview) {
    throw new AppError(409, 'Cannot void an invoice with a payment awaiting bursar review');
  }

  doc.status = 'VOID';
  doc.balance = 0;
  await doc.save();

  const invoice = await populateInvoice(Invoice.findOne({ _id: doc._id, schoolId })).lean();
  res.json({ success: true, message: 'Invoice voided', data: { invoice } });
});

// --------------------------------------------------------------------- Payments

export const recordManualPayment = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const input = req.body as z.infer<typeof manualPaymentSchema>;
  const amount = roundKes(input.amount);

  const session = await mongoose.startSession();
  try {
    let createdPaymentId!: Types.ObjectId;
    let updatedInvoiceId!: Types.ObjectId;

    await session.withTransaction(async () => {
      const invoice = await Invoice.findOne({ _id: toObjectId(input.invoiceId, 'invoice'), schoolId }).session(session);
      if (!invoice) throw new AppError(404, 'Invoice not found');
      if (invoice.status === 'VOID') throw new AppError(400, 'Cannot record payment against a voided invoice');
      if (invoice.balance <= 0 || invoice.status === 'PAID') {
        throw new AppError(400, 'This invoice is already fully paid');
      }
      if (amount > invoice.balance) {
        throw new AppError(400, `Payment amount exceeds remaining balance of KES ${invoice.balance.toLocaleString()}`);
      }

      const reference = normalizePaymentReference(input.reference);
      const duplicate = await Payment.exists({
        schoolId,
        status: { $in: ['PENDING', 'SUCCESS', 'NEEDS_REVIEW'] },
        reference: new RegExp(`^${escapeRegex(reference)}$`, 'i'),
      }).session(session);
      if (duplicate) {
        throw new AppError(409, `A payment with reference "${reference}" has already been recorded`);
      }

      const yearTag = await resolveReceiptYearTag(schoolId, invoice.academicYearId, session);
      const seq = await nextSequence(schoolId, `RCP-${yearTag}`, 1, session);
      const receiptNumber = `RCP-${yearTag}-${String(seq).padStart(4, '0')}`;

      const [payment] = await Payment.create(
        [
          {
            schoolId,
            receiptNumber,
            invoiceId: invoice._id,
            studentId: invoice.studentId,
            amount,
            method: input.method,
            reference,
            status: 'SUCCESS',
            paidAt: input.paidAt ?? new Date(),
            recordedBy: toObjectId(req.user!.userId, 'user'),
            ...(input.notes ? { notes: input.notes } : {}),
          },
        ],
        { session },
      );

      invoice.amountPaid = roundKes(invoice.amountPaid + amount);
      invoice.balance = Math.max(0, roundKes(invoice.totalAmount - invoice.amountPaid));
      invoice.status = invoice.balance <= 0 ? 'PAID' : 'PARTIAL';
      await invoice.save({ session });

      createdPaymentId = payment._id;
      updatedInvoiceId = invoice._id;
    });

    const [payment, invoice] = await Promise.all([
      populatePayment(Payment.findOne({ _id: createdPaymentId, schoolId })).lean(),
      populateInvoice(Invoice.findOne({ _id: updatedInvoiceId, schoolId })).lean(),
    ]);

    res.status(201).json({
      success: true,
      message: 'Payment recorded successfully',
      data: { payment, invoice },
    });
  } catch (err) {
    if ((err as { code?: number })?.code === 11000) {
      throw new AppError(409, 'Duplicate payment reference or receipt number');
    }
    throw err;
  } finally {
    await session.endSession();
  }
});

// --------------------------------------------------------------- Finance Settings

export const getFinanceSettings = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const existing = await FinanceSettings.findOne({ schoolId }).lean();

  const settings = existing
    ? {
        ...existing,
        paymentAccounts:
          req.user!.role === 'PARENT'
            ? (existing.paymentAccounts ?? []).filter((a) => a.isActive !== false)
            : (existing.paymentAccounts ?? []),
        confirmationContact: {
          officeName: existing.confirmationContact?.officeName || 'Accounts / Bursar Office',
          phone: existing.confirmationContact?.phone,
          whatsapp: existing.confirmationContact?.whatsapp,
          email: existing.confirmationContact?.email,
          officeHours: existing.confirmationContact?.officeHours,
          instructions: existing.confirmationContact?.instructions || DEFAULT_CONFIRMATION_INSTRUCTIONS,
        },
      }
    : {
        schoolId,
        onlinePaymentsEnabled: false,
        paymentAccounts: [],
        confirmationContact: {
          officeName: 'Accounts / Bursar Office',
          instructions: DEFAULT_CONFIRMATION_INSTRUCTIONS,
        },
      };

  res.json({ success: true, data: { settings } });
});

export const updateFinanceSettings = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const input = req.body as z.infer<typeof updateFinanceSettingsSchema>;

  const updateFields: Record<string, unknown> = {
    schoolId,
    paymentAccounts: input.paymentAccounts,
    confirmationContact: {
      officeName: input.confirmationContact.officeName || 'Accounts / Bursar Office',
      ...(input.confirmationContact.phone ? { phone: input.confirmationContact.phone } : {}),
      ...(input.confirmationContact.whatsapp ? { whatsapp: input.confirmationContact.whatsapp } : {}),
      ...(input.confirmationContact.email ? { email: input.confirmationContact.email } : {}),
      ...(input.confirmationContact.officeHours ? { officeHours: input.confirmationContact.officeHours } : {}),
      instructions: input.confirmationContact.instructions || DEFAULT_CONFIRMATION_INSTRUCTIONS,
    },
  };

  if (input.onlinePaymentsEnabled !== undefined) {
    if (req.user!.role !== 'SCHOOL_ADMIN') {
      const existing = await FinanceSettings.findOne({ schoolId }).select('onlinePaymentsEnabled').lean();
      if (input.onlinePaymentsEnabled !== Boolean(existing?.onlinePaymentsEnabled)) {
        throw new AppError(403, 'Only a School Admin can enable or disable online payments');
      }
    } else {
      updateFields.onlinePaymentsEnabled = input.onlinePaymentsEnabled;
    }
  }

  const settings = await FinanceSettings.findOneAndUpdate(
    { schoolId },
    { $set: updateFields },
    { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true },
  ).lean();

  res.json({ success: true, message: 'Finance settings saved', data: { settings } });
});

// ------------------------------------------------------------------- Extra Fees

export const createExtraFee = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const input = req.body as z.infer<typeof createExtraFeeSchema>;
  const amount = roundKes(input.amount);

  const year = await resolveAcademicYear(schoolId, input.academicYearId);
  const studentFilter: Record<string, unknown> = { schoolId, status: 'ACTIVE' };

  if (input.targetType === 'LEVEL') {
    const grades = await Grade.find({ schoolId, level: input.targetLevel }).select('_id').lean();
    if (grades.length === 0) {
      throw new AppError(404, 'No grades found in the selected CBE level');
    }
    studentFilter.currentGradeId = { $in: grades.map((g) => g._id) };
  } else if (input.targetType === 'GRADE') {
    const uniqueIds = [...new Set(input.targetGradeIds ?? [])].map((id) => toObjectId(id, 'grade'));
    const found = await Grade.find({ schoolId, _id: { $in: uniqueIds } }).select('_id').lean();
    if (found.length !== uniqueIds.length) {
      throw new AppError(404, 'One or more selected grades were not found');
    }
    studentFilter.currentGradeId = { $in: uniqueIds };
  } else if (input.targetType === 'STREAM') {
    const uniqueIds = [...new Set(input.targetStreamIds ?? [])].map((id) => toObjectId(id, 'stream'));
    const found = await Stream.find({ schoolId, _id: { $in: uniqueIds } }).select('_id').lean();
    if (found.length !== uniqueIds.length) {
      throw new AppError(404, 'One or more selected streams were not found');
    }
    studentFilter.currentStreamId = { $in: uniqueIds };
  } else if (input.targetType === 'STUDENTS') {
    const uniqueIds = [...new Set(input.targetStudentIds ?? [])].map((id) => toObjectId(id, 'student'));
    const found = await Student.find({ schoolId, _id: { $in: uniqueIds }, status: 'ACTIVE' }).select('_id').lean();
    if (found.length !== uniqueIds.length) {
      throw new AppError(404, 'One or more selected learners are not active in this school');
    }
    studentFilter._id = { $in: uniqueIds };
  }

  const students = await Student.find(studentFilter).select('_id').lean();
  if (students.length === 0) {
    throw new AppError(400, 'No active learners matched the selected target');
  }

  const yearTag = yearTagFromName(year.name);
  const tCode = termShort(input.termName);

  const session = await mongoose.startSession();
  try {
    let createdCount = 0;
    let skippedCount = 0;

    await session.withTransaction(async () => {
      createdCount = 0;
      skippedCount = 0;

      let targetStudents = students;
      if (!input.allowDuplicate) {
        const existing = await Invoice.find({
          schoolId,
          academicYearId: year._id,
          termName: input.termName,
          category: 'EXTRA_FEE',
          status: { $ne: 'VOID' },
          studentId: { $in: students.map((s) => s._id) },
          title: new RegExp(`^${escapeRegex(input.title)}$`, 'i'),
        })
          .select('studentId')
          .session(session)
          .lean();

        const alreadyBilled = new Set(existing.map((inv) => String(inv.studentId)));
        targetStudents = students.filter((s) => !alreadyBilled.has(String(s._id)));
        skippedCount = students.length - targetStudents.length;
      }

      if (targetStudents.length === 0) {
        return;
      }

      const startSeq = await nextSequence(schoolId, `EXT-${yearTag}-${tCode}`, targetStudents.length, session);
      const docs = targetStudents.map((s, idx) => ({
        schoolId,
        invoiceNumber: `EXT-${yearTag}-${tCode}-${String(startSeq + idx).padStart(4, '0')}`,
        studentId: s._id,
        academicYearId: year._id,
        termName: input.termName,
        category: 'EXTRA_FEE' as const,
        title: input.title,
        ...(input.description ? { description: input.description } : {}),
        isOptional: input.isOptional,
        items: [{ name: input.title, amount }],
        totalAmount: amount,
        amountPaid: 0,
        balance: amount,
        status: 'UNPAID' as const,
        ...(input.dueDate ? { dueDate: input.dueDate } : {}),
      }));

      await Invoice.insertMany(docs, { session, ordered: true });
      createdCount = docs.length;
    });

    if (createdCount === 0) {
      res.status(200).json({
        success: true,
        message: `All ${skippedCount} targeted learner${skippedCount === 1 ? '' : 's'} already have an active invoice for "${input.title}"`,
        data: {
          created: 0,
          skipped: skippedCount,
          title: input.title,
          totalExpected: 0,
        },
      });
      return;
    }

    res.status(201).json({
      success: true,
      message: `Introduced "${input.title}" for ${createdCount} learner${createdCount === 1 ? '' : 's'}${skippedCount ? ` (${skippedCount} skipped — already billed)` : ''}`,
      data: {
        created: createdCount,
        skipped: skippedCount,
        title: input.title,
        totalExpected: roundKes(createdCount * amount),
      },
    });
  } finally {
    await session.endSession();
  }
});

// ------------------------------------------------ Reversal & Needs-Review Actions

export const reverseManualPayment = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const { reason } = req.body as z.infer<typeof reversePaymentSchema>;
  const paymentId = toObjectId(req.params.id, 'payment');

  const session = await mongoose.startSession();
  try {
    let updatedInvoiceId!: Types.ObjectId;

    await session.withTransaction(async () => {
      const payment = await Payment.findOne({ _id: paymentId, schoolId }).session(session);
      if (!payment) throw new AppError(404, 'Payment not found');
      if (payment.method === 'PAYSTACK') {
        throw new AppError(400, 'Only manual payments can be reversed here. Use Paystack dashboard for online refunds.');
      }
      if (payment.status === 'REVERSED') {
        throw new AppError(409, 'This payment has already been reversed');
      }
      if (payment.status !== 'SUCCESS') {
        throw new AppError(400, 'Only successful manual payments can be reversed');
      }

      const invoice = await Invoice.findOne({ _id: payment.invoiceId, schoolId }).session(session);
      if (!invoice || invoice.status === 'VOID') {
        throw new AppError(409, 'Target invoice is missing or voided and cannot be adjusted');
      }

      payment.status = 'REVERSED';
      payment.reversedAt = new Date();
      payment.reversedBy = toObjectId(req.user!.userId, 'user');
      payment.reversalReason = reason;
      await payment.save({ session });

      invoice.amountPaid = Math.max(0, roundKes(invoice.amountPaid - payment.amount));
      invoice.balance = Math.max(0, roundKes(invoice.totalAmount - invoice.amountPaid));
      invoice.status = invoice.amountPaid <= 0 ? 'UNPAID' : invoice.balance <= 0 ? 'PAID' : 'PARTIAL';
      await invoice.save({ session });

      updatedInvoiceId = invoice._id;
    });

    const [payment, invoice] = await Promise.all([
      populatePayment(Payment.findOne({ _id: paymentId, schoolId })).lean(),
      populateInvoice(Invoice.findOne({ _id: updatedInvoiceId, schoolId })).lean(),
    ]);

    res.json({
      success: true,
      message: 'Payment reversed and invoice balance restored',
      data: { payment, invoice },
    });
  } finally {
    await session.endSession();
  }
});

export const resolvePaymentReview = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const { resolutionNote } = req.body as z.infer<typeof resolvePaymentSchema>;
  const paymentId = toObjectId(req.params.id, 'payment');

  const doc = await Payment.findOne({ _id: paymentId, schoolId });
  if (!doc) throw new AppError(404, 'Payment not found');
  if (doc.status !== 'NEEDS_REVIEW') {
    throw new AppError(409, 'Only payments flagged as Needs Review can be resolved');
  }

  doc.status = 'SUCCESS';
  doc.resolvedAt = new Date();
  doc.resolvedBy = toObjectId(req.user!.userId, 'user');
  doc.resolutionNote = resolutionNote;
  await doc.save();

  const payment = await populatePayment(Payment.findOne({ _id: paymentId, schoolId })).lean();
  res.json({
    success: true,
    message: 'Payment review marked as resolved',
    data: { payment },
  });
});

export const initializePaystackPayment = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const input = req.body as z.infer<typeof paystackInitSchema>;
  const amount = roundKes(input.amount);

  const settings = await FinanceSettings.findOne({ schoolId }).select('onlinePaymentsEnabled').lean();
  if (!settings?.onlinePaymentsEnabled) {
    throw new AppError(
      403,
      'Online payments are currently disabled for this school. Please pay via the school’s listed Bank or M-Pesa accounts.',
    );
  }

  const invoice = await Invoice.findOne({ _id: toObjectId(input.invoiceId, 'invoice'), schoolId }).lean();
  if (!invoice) throw new AppError(404, 'Invoice not found');
  if (invoice.status === 'VOID') throw new AppError(400, 'Cannot pay a voided invoice');
  if (invoice.balance <= 0 || invoice.status === 'PAID') {
    throw new AppError(400, 'This invoice is already fully paid');
  }
  if (amount > invoice.balance) {
    throw new AppError(400, `Amount exceeds remaining balance of KES ${invoice.balance.toLocaleString()}`);
  }

  const cutoff = new Date(Date.now() - 30 * 60_000);
  const pendingAgg = await Payment.aggregate<{ total: number }>([
    {
      $match: {
        schoolId,
        invoiceId: invoice._id,
        status: 'PENDING',
        createdAt: { $gte: cutoff },
      },
    },
    { $group: { _id: null, total: { $sum: '$amount' } } },
  ]);
  const reservedPending = roundKes(pendingAgg[0]?.total ?? 0);
  const availableBalance = roundKes(Math.max(0, invoice.balance - reservedPending));
  if (availableBalance <= 0) {
    throw new AppError(
      409,
      'A pending payment already covers the remaining balance on this invoice. Complete it or try again in 30 minutes.',
    );
  }
  if (amount > availableBalance) {
    throw new AppError(
      400,
      reservedPending > 0
        ? `Amount exceeds available balance of KES ${availableBalance.toLocaleString()} (KES ${reservedPending.toLocaleString()} reserved by pending checkout)`
        : `Amount exceeds remaining balance of KES ${invoice.balance.toLocaleString()}`,
    );
  }

  if (req.user!.role === 'PARENT') {
    const childIds = await getParentStudentIds(schoolId, req.user!.userId);
    if (!childIds.some((id) => id.equals(invoice.studentId))) {
      throw new AppError(403, 'You can only pay invoices for your linked children');
    }
  }

  const [school, user] = await Promise.all([
    School.findById(schoolId).select('code paystackSubaccountCode').lean(),
    User.findById(req.user!.userId).select('email').lean(),
  ]);
  if (!school) throw new AppError(404, 'School not found');

  const email = input.email ?? user?.email;
  if (!email) throw new AppError(400, 'A valid email address is required for Paystack checkout');

  const reference = `MPOS-${school.code}-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

  // Initialize with Paystack BEFORE allocating a receipt number so failed init calls never burn sequence numbers.
  const init = await paystackService.initializeTransaction({
    email,
    amountKes: amount,
    reference,
    callbackUrl: env.PAYSTACK_CALLBACK_URL,
    subaccountCode: school.paystackSubaccountCode || undefined,
    metadata: {
      schoolId: String(schoolId),
      invoiceId: String(invoice._id),
      studentId: String(invoice.studentId),
      reference,
    },
  });

  const yearTag = await resolveReceiptYearTag(schoolId, invoice.academicYearId);
  const seq = await nextSequence(schoolId, `RCP-${yearTag}`, 1);
  const receiptNumber = `RCP-${yearTag}-${String(seq).padStart(4, '0')}`;

  const payment = await Payment.create({
    schoolId,
    receiptNumber,
    invoiceId: invoice._id,
    studentId: invoice.studentId,
    amount,
    method: 'PAYSTACK',
    reference: init.reference,
    status: 'PENDING',
    recordedBy: toObjectId(req.user!.userId, 'user'),
  });

  res.status(201).json({
    success: true,
    message: 'Paystack checkout initialized',
    data: {
      authorizationUrl: init.authorizationUrl,
      reference: init.reference,
      receiptNumber,
      paymentId: String(payment._id),
    },
  });
});

export const verifyPaystackPayment = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const reference = String(req.params.reference ?? '').trim();
  if (!reference) throw new AppError(400, 'Payment reference is required');

  const existing = await Payment.findOne({ reference, schoolId }).lean();
  if (!existing) throw new AppError(404, 'Payment record not found');

  let allowedStudentIds: Types.ObjectId[] | undefined;
  if (req.user!.role === 'PARENT') {
    allowedStudentIds = await getParentStudentIds(schoolId, req.user!.userId);
    if (!allowedStudentIds.some((id) => id.equals(existing.studentId))) {
      throw new AppError(403, 'You do not have permission to verify this payment');
    }
  }

  // Already settled (e.g. webhook ran first or page refreshed) — return immediately.
  if (existing.status === 'SUCCESS' || existing.status === 'NEEDS_REVIEW') {
    const [payment, invoice] = await Promise.all([
      populatePayment(Payment.findOne({ _id: existing._id, schoolId })).lean(),
      populateInvoice(Invoice.findOne({ _id: existing.invoiceId, schoolId })).lean(),
    ]);
    res.json({
      success: true,
      message:
        existing.status === 'NEEDS_REVIEW'
          ? 'Payment received and flagged for bursar review'
          : 'Payment verified successfully',
      data: { payment, invoice, alreadySettled: true },
    });
    return;
  }

  const verifiedData = await paystackService.verifyTransaction(reference);
  const settled = await settlePaystackPayment({
    reference,
    verifiedData,
    expectedSchoolId: schoolId,
    allowedStudentIds,
  });

  if (!settled) throw new AppError(404, 'Payment record not found');

  const [payment, invoice] = await Promise.all([
    populatePayment(Payment.findOne({ _id: settled.paymentId, schoolId })).lean(),
    populateInvoice(Invoice.findOne({ _id: settled.invoiceId, schoolId })).lean(),
  ]);

  res.json({
    success: true,
    message:
      payment?.status === 'SUCCESS'
        ? 'Payment verified successfully'
        : payment?.status === 'NEEDS_REVIEW'
          ? 'Payment received and flagged for bursar review'
          : payment?.status === 'FAILED'
            ? 'Payment failed or was cancelled'
            : 'Payment is still pending confirmation',
    data: { payment, invoice, alreadySettled: settled.alreadySettled },
  });
});

/**
 * Public Paystack webhook handler. Mounted BEFORE express.json() with express.raw().
 */
export const handlePaystackWebhook = asyncHandler(async (req: Request, res: Response) => {
  const rawBody = req.body;
  if (!Buffer.isBuffer(rawBody)) {
    throw new AppError(400, 'Expected raw request body for webhook signature verification');
  }

  const valid = paystackService.verifyWebhookSignature(rawBody, req.headers);
  if (!valid) {
    throw new AppError(401, 'Invalid Paystack webhook signature');
  }

  let event: { event?: string; data?: paystackService.PaystackVerifiedTransaction } | null = null;
  try {
    event = JSON.parse(rawBody.toString('utf8'));
  } catch {
    throw new AppError(400, 'Invalid JSON webhook payload');
  }

  if (event?.event === 'charge.success' && event.data?.reference) {
    await settlePaystackPayment({
      reference: String(event.data.reference),
      verifiedData: event.data,
    });
  }

  res.status(200).json({ received: true });
});

export const listPayments = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);

  const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit ?? '25'), 10) || 25));
  const skip = (page - 1) * limit;

  const filter: Record<string, unknown> = { schoolId };

  if (req.user!.role === 'PARENT') {
    const childIds = await getParentStudentIds(schoolId, req.user!.userId);
    if (childIds.length === 0) {
      res.json({
        success: true,
        data: { payments: [], pagination: { page, limit, total: 0, totalPages: 1 } },
      });
      return;
    }
    filter.studentId = { $in: childIds };
  }

  if (typeof req.query.method === 'string' && req.query.method !== '') {
    if (!PAYMENT_METHODS.includes(req.query.method as PaymentMethod)) throw new AppError(400, 'Invalid method filter');
    filter.method = req.query.method;
  }
  if (typeof req.query.status === 'string' && req.query.status !== '') {
    if (!PAYMENT_STATUSES.includes(req.query.status as PaymentStatus)) throw new AppError(400, 'Invalid status filter');
    filter.status = req.query.status;
  }
  if (typeof req.query.invoiceId === 'string' && req.query.invoiceId !== '') {
    filter.invoiceId = toObjectId(req.query.invoiceId, 'invoice');
  }
  if (typeof req.query.studentId === 'string' && req.query.studentId !== '') {
    const requested = toObjectId(req.query.studentId, 'student');
    if (req.user!.role === 'PARENT') {
      const existingIds = (filter.studentId as { $in: Types.ObjectId[] }).$in;
      const filtered = existingIds.filter((id) => id.equals(requested));
      if (filtered.length === 0) {
        res.json({
          success: true,
          data: { payments: [], pagination: { page, limit, total: 0, totalPages: 1 } },
        });
        return;
      }
      filter.studentId = { $in: filtered };
    } else {
      filter.studentId = requested;
    }
  }
  if (typeof req.query.search === 'string' && req.query.search.trim() !== '') {
    const rx = new RegExp(escapeRegex(req.query.search.trim()), 'i');
    const studentScope = filter.studentId as { $in?: Types.ObjectId[] } | Types.ObjectId | undefined;
    const matchedStudents = await Student.find({
      schoolId,
      ...(studentScope
        ? typeof studentScope === 'object' && '$in' in studentScope && studentScope.$in
          ? { _id: { $in: studentScope.$in } }
          : { _id: studentScope }
        : {}),
      $or: [{ firstName: rx }, { middleName: rx }, { lastName: rx }, { admissionNumber: rx }],
    })
      .select('_id')
      .lean();

    filter.$or = [
      { receiptNumber: rx },
      { reference: rx },
      ...(matchedStudents.length > 0 ? [{ studentId: { $in: matchedStudents.map((s) => s._id) } }] : []),
    ];
  }

  const [payments, total] = await Promise.all([
    Payment.find(filter)
      .populate('studentId', 'firstName middleName lastName admissionNumber')
      .populate('invoiceId', 'invoiceNumber termName category title isOptional totalAmount amountPaid balance status')
      .populate('recordedBy', 'firstName lastName role')
      .populate('reversedBy', 'firstName lastName role')
      .populate('resolvedBy', 'firstName lastName role')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Payment.countDocuments(filter),
  ]);

  res.json({
    success: true,
    data: {
      payments,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    },
  });
});

// ------------------------------------------------ Statements, Parent Portal & CSV Exports

export const getLearnerStatement = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const sid = toObjectId(req.params.studentId, 'student');

  const studentExists = await Student.exists({ _id: sid, schoolId });
  if (!studentExists) throw new AppError(404, 'Learner not found');

  if (req.user!.role === 'PARENT') {
    const childIds = await getParentStudentIds(schoolId, req.user!.userId);
    if (!childIds.some((id) => id.equals(sid))) {
      throw new AppError(403, 'You can only view fee statements for your linked children');
    }
  }

  const [school, student, invoices, payments] = await Promise.all([
    School.findById(schoolId).select('name code address phone email').lean(),
    Student.findOne({ _id: sid, schoolId })
      .select('firstName middleName lastName admissionNumber upi boardingStatus currentGradeId currentStreamId')
      .populate('currentGradeId', 'name level')
      .populate('currentStreamId', 'name')
      .lean(),
    Invoice.find({ schoolId, studentId: sid, status: { $ne: 'VOID' } })
      .populate('academicYearId', 'name')
      .sort({ createdAt: 1 })
      .lean(),
    Payment.find({ schoolId, studentId: sid, status: 'SUCCESS' })
      .populate('invoiceId', 'invoiceNumber termName category title isOptional')
      .sort({ paidAt: 1, createdAt: 1 })
      .lean(),
  ]);

  let totalBilled = 0;
  let totalPaid = 0;
  let optionalBilled = 0;
  let optionalPaid = 0;

  for (const inv of invoices) {
    if (inv.isOptional) {
      optionalBilled += inv.totalAmount;
      optionalPaid += inv.amountPaid;
    } else {
      totalBilled += inv.totalAmount;
      totalPaid += inv.amountPaid;
    }
  }

  const rawEntries: Array<{
    id: string;
    date: Date;
    type: 'DEBIT' | 'CREDIT';
    reference: string;
    description: string;
    termLabel: string;
    category: 'TERM_FEE' | 'EXTRA_FEE' | 'PAYMENT';
    isOptional: boolean;
    debit: number;
    credit: number;
    method?: PaymentMethod;
  }> = [];

  for (const inv of invoices) {
    const yr = (inv.academicYearId as unknown as { name?: string } | null)?.name ?? '';
    const isExtra = inv.category === 'EXTRA_FEE';
    rawEntries.push({
      id: `inv-${String(inv._id)}`,
      date: inv.createdAt,
      type: 'DEBIT',
      reference: inv.invoiceNumber,
      description: isExtra && inv.title ? inv.title : `${inv.termName} Fees`,
      termLabel: yr ? `${yr} · ${inv.termName}` : inv.termName,
      category: isExtra ? 'EXTRA_FEE' : 'TERM_FEE',
      isOptional: Boolean(inv.isOptional),
      debit: roundKes(inv.totalAmount),
      credit: 0,
    });
  }

  for (const p of payments) {
    const invObj = p.invoiceId as unknown as {
      invoiceNumber?: string;
      termName?: TermName;
      title?: string;
      isOptional?: boolean;
    } | null;
    rawEntries.push({
      id: `pay-${String(p._id)}`,
      date: p.paidAt ?? p.createdAt,
      type: 'CREDIT',
      reference: p.receiptNumber,
      description: `Payment (${p.reference})${invObj?.title ? ` — ${invObj.title}` : ''}`,
      termLabel: invObj?.termName ?? '',
      category: 'PAYMENT',
      isOptional: Boolean(invObj?.isOptional),
      debit: 0,
      credit: roundKes(p.amount),
      method: p.method,
    });
  }

  rawEntries.sort((a, b) => {
    const diff = new Date(a.date).getTime() - new Date(b.date).getTime();
    if (diff !== 0) return diff;
    return a.type === b.type ? 0 : a.type === 'DEBIT' ? -1 : 1;
  });

  let runningBalance = 0;
  const entries = rawEntries.map((entry) => {
    runningBalance = roundKes(runningBalance + entry.debit - entry.credit);
    return {
      ...entry,
      date: new Date(entry.date).toISOString(),
      runningBalance,
    };
  });

  const roundedBilled = roundKes(totalBilled);
  const roundedPaid = roundKes(totalPaid);
  const roundedOptBilled = roundKes(optionalBilled);
  const roundedOptPaid = roundKes(optionalPaid);

  res.json({
    success: true,
    data: {
      school,
      student,
      entries,
      summary: {
        totalBilled: roundedBilled,
        totalPaid: roundedPaid,
        netBalance: Math.max(0, roundKes(roundedBilled - roundedPaid)),
        optionalBilled: roundedOptBilled,
        optionalPaid: roundedOptPaid,
        optionalBalance: Math.max(0, roundKes(roundedOptBilled - roundedOptPaid)),
      },
      generatedAt: new Date().toISOString(),
    },
  });
});

export const getParentPortal = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const parentId = toObjectId(req.user!.userId, 'user');

  const [children, existingSettings] = await Promise.all([
    Student.find({ schoolId, 'guardians.parentUserId': parentId })
      .select('firstName middleName lastName admissionNumber currentGradeId currentStreamId')
      .populate('currentGradeId', 'name level')
      .populate('currentStreamId', 'name')
      .lean(),
    FinanceSettings.findOne({ schoolId }).lean(),
  ]);

  const settings = existingSettings
    ? {
        ...existingSettings,
        paymentAccounts: (existingSettings.paymentAccounts ?? []).filter((a) => a.isActive !== false),
        confirmationContact: {
          officeName: existingSettings.confirmationContact?.officeName || 'Accounts / Bursar Office',
          phone: existingSettings.confirmationContact?.phone,
          whatsapp: existingSettings.confirmationContact?.whatsapp,
          email: existingSettings.confirmationContact?.email,
          officeHours: existingSettings.confirmationContact?.officeHours,
          instructions: existingSettings.confirmationContact?.instructions || DEFAULT_CONFIRMATION_INSTRUCTIONS,
        },
      }
    : {
        schoolId,
        onlinePaymentsEnabled: false,
        paymentAccounts: [],
        confirmationContact: {
          officeName: 'Accounts / Bursar Office',
          instructions: DEFAULT_CONFIRMATION_INSTRUCTIONS,
        },
      };

  if (children.length === 0) {
    res.json({
      success: true,
      data: { children: [], invoices: [], payments: [], settings },
    });
    return;
  }

  const childIds = children.map((c) => c._id);

  const [invoices, payments] = await Promise.all([
    Invoice.find({ schoolId, studentId: { $in: childIds }, status: { $ne: 'VOID' } })
      .populate({
        path: 'studentId',
        select: 'firstName middleName lastName admissionNumber currentGradeId currentStreamId boardingStatus',
        populate: [
          { path: 'currentGradeId', select: 'name level' },
          { path: 'currentStreamId', select: 'name' },
        ],
      })
      .populate('academicYearId', 'name')
      .sort({ createdAt: -1 })
      .lean(),
    Payment.find({ schoolId, studentId: { $in: childIds } })
      .populate('studentId', 'firstName middleName lastName admissionNumber')
      .populate('invoiceId', 'invoiceNumber termName category title isOptional totalAmount amountPaid balance status')
      .populate('recordedBy', 'firstName lastName role')
      .sort({ createdAt: -1 })
      .lean(),
  ]);

  res.json({
    success: true,
    data: { children, invoices, payments, settings },
  });
});

export const exportPaymentsCsv = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const filter: Record<string, unknown> = { schoolId };

  if (typeof req.query.method === 'string' && req.query.method !== '') {
    if (!PAYMENT_METHODS.includes(req.query.method as PaymentMethod)) {
      throw new AppError(400, 'Invalid payment method filter');
    }
    filter.method = req.query.method;
  }
  if (typeof req.query.status === 'string' && req.query.status !== '') {
    if (!PAYMENT_STATUSES.includes(req.query.status as PaymentStatus)) {
      throw new AppError(400, 'Invalid payment status filter');
    }
    filter.status = req.query.status;
  }

  const dateFilter: Record<string, Date> = {};
  if (typeof req.query.from === 'string' && req.query.from !== '') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(req.query.from)) {
      throw new AppError(400, 'Invalid "from" date (expected YYYY-MM-DD)');
    }
    dateFilter.$gte = new Date(`${req.query.from}T00:00:00.000+03:00`);
  }
  if (typeof req.query.to === 'string' && req.query.to !== '') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(req.query.to)) {
      throw new AppError(400, 'Invalid "to" date (expected YYYY-MM-DD)');
    }
    dateFilter.$lte = new Date(`${req.query.to}T23:59:59.999+03:00`);
  }
  if (Object.keys(dateFilter).length > 0) {
    filter.paidAt = dateFilter;
  }

  const payments = await Payment.find(filter)
    .populate({
      path: 'studentId',
      select: 'firstName middleName lastName admissionNumber currentGradeId',
      populate: { path: 'currentGradeId', select: 'name' },
    })
    .populate('invoiceId', 'invoiceNumber category title termName')
    .populate('recordedBy', 'firstName lastName')
    .sort({ paidAt: -1, createdAt: -1 })
    .lean();

  const headers = [
    'Receipt No',
    'Paid Date',
    'Admission No',
    'Learner',
    'Grade',
    'Invoice No',
    'Fee Type',
    'Method',
    'Reference',
    'Amount (KES)',
    'Status',
    'Recorded By',
  ];

  const rows = payments.map((p) => {
    const s = p.studentId as unknown as {
      firstName?: string;
      middleName?: string;
      lastName?: string;
      admissionNumber?: string;
      currentGradeId?: { name?: string } | null;
    } | null;
    const inv = p.invoiceId as unknown as {
      invoiceNumber?: string;
      category?: string;
      title?: string;
      termName?: string;
    } | null;
    const rec = p.recordedBy as unknown as { firstName?: string; lastName?: string } | null;
    const learnerName = s ? [s.firstName, s.middleName, s.lastName].filter(Boolean).join(' ') : '';
    const paidDate = p.paidAt ? new Date(p.paidAt.getTime() + 3 * 3_600_000).toISOString().slice(0, 10) : '';
    const feeType =
      inv?.category === 'EXTRA_FEE' ? inv.title || 'Extra Fee' : inv?.termName ? `${inv.termName} Fee` : 'Term Fee';
    return [
      p.receiptNumber,
      paidDate,
      s?.admissionNumber ?? '',
      learnerName,
      s?.currentGradeId?.name ?? '',
      inv?.invoiceNumber ?? '',
      feeType,
      p.method,
      p.reference,
      p.amount,
      p.status,
      rec ? `${rec.firstName ?? ''} ${rec.lastName ?? ''}`.trim() : '',
    ];
  });

  const csv = buildCsvWithBom(headers, rows);
  const filename = `Payments-Ledger-${eatTodayIso()}.csv`;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.status(200).send(csv);
});

export const exportArrearsCsv = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const includeOptional = req.query.includeOptional === 'true';

  const match: Record<string, unknown> = {
    schoolId,
    status: { $ne: 'VOID' },
    ...(includeOptional ? {} : { isOptional: { $ne: true } }),
  };

  if (typeof req.query.academicYearId === 'string' && req.query.academicYearId !== '') {
    match.academicYearId = toObjectId(req.query.academicYearId, 'academic year');
  }
  if (typeof req.query.termName === 'string' && req.query.termName !== '') {
    if (!TERM_NAMES.includes(req.query.termName as TermName)) {
      throw new AppError(400, 'Invalid term filter');
    }
    match.termName = req.query.termName;
  }
  if (typeof req.query.gradeId === 'string' && req.query.gradeId !== '') {
    const gradeStudents = await Student.find({
      schoolId,
      currentGradeId: toObjectId(req.query.gradeId, 'grade'),
    })
      .select('_id')
      .lean();
    if (gradeStudents.length === 0) {
      const csv = buildCsvWithBom(
        ['Admission No', 'Learner', 'Grade', 'Stream', 'Guardian Name', 'Guardian Phone', 'Total Billed', 'Total Paid', 'Balance Due'],
        [],
      );
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="Fee-Arrears-${eatTodayIso()}.csv"`);
      res.status(200).send(csv);
      return;
    }
    match.studentId = { $in: gradeStudents.map((s) => s._id) };
  }

  const grouped = await Invoice.aggregate<{
    _id: Types.ObjectId;
    totalBilled: number;
    totalPaid: number;
    balanceDue: number;
  }>([
    { $match: match },
    {
      $group: {
        _id: '$studentId',
        totalBilled: { $sum: '$totalAmount' },
        totalPaid: { $sum: '$amountPaid' },
        balanceDue: { $sum: '$balance' },
      },
    },
    { $match: { balanceDue: { $gt: 0 } } },
    { $sort: { balanceDue: -1 } },
  ]);

  const studentDocs =
    grouped.length > 0
      ? await Student.find({ schoolId, _id: { $in: grouped.map((g) => g._id) } })
          .select('firstName middleName lastName admissionNumber currentGradeId currentStreamId guardians')
          .populate('currentGradeId', 'name')
          .populate('currentStreamId', 'name')
          .populate('guardians.parentUserId', 'firstName lastName phone')
          .lean()
      : [];

  const studentMap = new Map(studentDocs.map((s) => [String(s._id), s]));

  const headers = [
    'Admission No',
    'Learner',
    'Grade',
    'Stream',
    'Guardian Name',
    'Guardian Phone',
    'Total Billed',
    'Total Paid',
    'Balance Due',
  ];

  const rows = grouped.map((row) => {
    const s = studentMap.get(String(row._id)) as unknown as {
      firstName?: string;
      middleName?: string;
      lastName?: string;
      admissionNumber?: string;
      currentGradeId?: { name?: string } | null;
      currentStreamId?: { name?: string } | null;
      guardians?: GuardianEntry[];
    } | undefined;
    const learnerName = s ? [s.firstName, s.middleName, s.lastName].filter(Boolean).join(' ') : '';
    const g = pickPrimaryGuardian(s?.guardians);
    return [
      s?.admissionNumber ?? '',
      learnerName,
      s?.currentGradeId?.name ?? '',
      s?.currentStreamId?.name ?? '',
      g ? `${g.firstName} ${g.lastName}`.trim() : '',
      g?.phone ?? '',
      roundKes(row.totalBilled),
      roundKes(row.totalPaid),
      roundKes(row.balanceDue),
    ];
  });

  const csv = buildCsvWithBom(headers, rows);
  const filename = `Fee-Arrears-${eatTodayIso()}.csv`;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.status(200).send(csv);
});
