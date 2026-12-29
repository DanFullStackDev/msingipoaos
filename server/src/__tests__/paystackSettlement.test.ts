import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app';
import { Invoice } from '../models/Invoice';
import { Payment } from '../models/Payment';
import * as paystackService from '../services/paystack.service';
import {
  authHeaderFor,
  clearTestDb,
  connectTestDb,
  disconnectTestDb,
  seedSchoolContext,
  signModernPaystackWebhook,
} from './helpers/testHarness';

const app = createApp();

describe('Paystack settlement idempotency & overpayment safety', () => {
  beforeAll(async () => {
    await connectTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  it('prevents double-crediting when webhook and verify fire concurrently for the same reference', async () => {
    const ctx = await seedSchoolContext('pay');
    const reference = `MPOS-PAY01-CONCURRENT-${Date.now()}`;

    const invoice = await Invoice.create({
      schoolId: ctx.school._id,
      invoiceNumber: 'INV-2026-T1-0001',
      studentId: ctx.student._id,
      academicYearId: ctx.academicYear._id,
      termName: 'Term 1',
      items: [{ name: 'Tuition', amount: 10000 }],
      totalAmount: 10000,
      amountPaid: 0,
      balance: 10000,
      status: 'UNPAID',
    });

    await Payment.create({
      schoolId: ctx.school._id,
      receiptNumber: 'RCP-2026-0001',
      invoiceId: invoice._id,
      studentId: ctx.student._id,
      amount: 4000,
      method: 'PAYSTACK',
      reference,
      status: 'PENDING',
      recordedBy: ctx.parent._id,
    });

    const verifiedPayload: paystackService.PaystackVerifiedTransaction = {
      status: 'success',
      reference,
      amount: 4000 * 100,
      currency: 'KES',
      channel: 'mobile_money',
      paid_at: new Date().toISOString(),
      gateway_response: 'Approved',
    };

    vi.spyOn(paystackService, 'verifyTransaction').mockResolvedValue(verifiedPayload);

    const rawBody = JSON.stringify({ event: 'charge.success', data: verifiedPayload });
    const sig = signModernPaystackWebhook(rawBody);

    const [webhookRes, verifyRes] = await Promise.all([
      request(app)
        .post('/api/v1/finance/paystack/webhook')
        .set('Content-Type', 'application/json')
        .set('paystack-signature', sig)
        .send(rawBody),
      request(app)
        .get(`/api/v1/finance/paystack/verify/${encodeURIComponent(reference)}`)
        .set(authHeaderFor(ctx.parent)),
    ]);

    expect(webhookRes.status).toBe(200);
    expect(verifyRes.status).toBe(200);

    const updatedInvoice = await Invoice.findById(invoice._id).lean();
    const updatedPayment = await Payment.findOne({ reference }).lean();

    expect(updatedInvoice?.amountPaid).toBe(4000);
    expect(updatedInvoice?.balance).toBe(6000);
    expect(updatedInvoice?.status).toBe('PARTIAL');
    expect(updatedPayment?.status).toBe('SUCCESS');
  });

  it('caps invoice credit and flags overpayment as NEEDS_REVIEW with exact excessAmount', async () => {
    const ctx = await seedSchoolContext('over');
    const reference = `MPOS-OVER01-EXCESS-${Date.now()}`;

    const invoice = await Invoice.create({
      schoolId: ctx.school._id,
      invoiceNumber: 'INV-2026-T1-0001',
      studentId: ctx.student._id,
      academicYearId: ctx.academicYear._id,
      termName: 'Term 1',
      items: [{ name: 'Tuition', amount: 10000 }],
      totalAmount: 10000,
      amountPaid: 7000,
      balance: 3000,
      status: 'PARTIAL',
    });

    await Payment.create({
      schoolId: ctx.school._id,
      receiptNumber: 'RCP-2026-0001',
      invoiceId: invoice._id,
      studentId: ctx.student._id,
      amount: 5000,
      method: 'PAYSTACK',
      reference,
      status: 'PENDING',
      recordedBy: ctx.parent._id,
    });

    const verifiedPayload: paystackService.PaystackVerifiedTransaction = {
      status: 'success',
      reference,
      amount: 5000 * 100,
      currency: 'KES',
      channel: 'mobile_money',
      paid_at: new Date().toISOString(),
      gateway_response: 'Approved',
    };

    const rawBody = JSON.stringify({ event: 'charge.success', data: verifiedPayload });
    const sig = signModernPaystackWebhook(rawBody);

    const webhookRes = await request(app)
      .post('/api/v1/finance/paystack/webhook')
      .set('Content-Type', 'application/json')
      .set('paystack-signature', sig)
      .send(rawBody);

    expect(webhookRes.status).toBe(200);

    const updatedInvoice = await Invoice.findById(invoice._id).lean();
    const updatedPayment = await Payment.findOne({ reference }).lean();

    expect(updatedInvoice?.amountPaid).toBe(10000);
    expect(updatedInvoice?.balance).toBe(0);
    expect(updatedInvoice?.status).toBe('PAID');

    expect(updatedPayment?.status).toBe('NEEDS_REVIEW');
    expect(updatedPayment?.excessAmount).toBe(2000);
    expect(updatedPayment?.reviewReason).toMatch(/Overpayment/i);
  });
});
