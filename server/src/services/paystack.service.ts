import crypto from 'node:crypto';
import type { IncomingHttpHeaders } from 'node:http';
import { env } from '../config/env';
import { AppError } from '../utils/http';

const PAYSTACK_BASE = 'https://api.paystack.co';

export interface InitializeTransactionInput {
  email: string;
  amountKes: number;
  reference: string;
  callbackUrl: string;
  subaccountCode?: string;
  metadata?: Record<string, unknown>;
}

export interface InitializeTransactionResult {
  authorizationUrl: string;
  accessCode: string;
  reference: string;
}

export interface PaystackVerifiedTransaction {
  status: string;
  reference: string;
  amount: number;
  currency: string;
  channel?: string;
  paid_at?: string;
  gateway_response?: string;
  metadata?: Record<string, unknown>;
  authorization?: Record<string, unknown>;
}

function requireSecretKey(): string {
  if (!env.PAYSTACK_SECRET_KEY) {
    throw new AppError(503, 'Paystack is not configured. Set PAYSTACK_SECRET_KEY in server/.env');
  }
  return env.PAYSTACK_SECRET_KEY;
}

function safeHexEqual(expectedHex: string, actualHex: string): boolean {
  if (!/^[a-fA-F0-9]+$/.test(expectedHex) || !/^[a-fA-F0-9]+$/.test(actualHex)) return false;
  if (expectedHex.length !== actualHex.length || expectedHex.length % 2 !== 0) return false;
  const a = Buffer.from(expectedHex, 'hex');
  const b = Buffer.from(actualHex, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Calls Paystack Initialize Transaction in KES (subunits = Math.round(amountKes * 100)).
 */
export async function initializeTransaction(
  input: InitializeTransactionInput,
): Promise<InitializeTransactionResult> {
  const secretKey = requireSecretKey();
  const body: Record<string, unknown> = {
    email: input.email,
    amount: Math.round(input.amountKes * 100),
    currency: 'KES',
    reference: input.reference,
    callback_url: input.callbackUrl,
    channels: ['mobile_money', 'card', 'bank'],
    metadata: input.metadata ?? {},
  };
  if (input.subaccountCode) {
    body.subaccount = input.subaccountCode;
  }

  let res: Response;
  try {
    res = await fetch(`${PAYSTACK_BASE}/transaction/initialize`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (err) {
    const name = (err as { name?: string })?.name;
    if (name === 'TimeoutError' || name === 'AbortError') {
      throw new AppError(504, 'Paystack gateway timed out. Please try again.');
    }
    throw err;
  }

  const payload = (await res.json().catch(() => null)) as {
    status?: boolean;
    message?: string;
    data?: { authorization_url?: string; access_code?: string; reference?: string };
  } | null;

  if (!res.ok || !payload?.status || !payload.data?.authorization_url) {
    throw new AppError(502, payload?.message || 'Failed to initialize Paystack transaction');
  }

  return {
    authorizationUrl: payload.data.authorization_url,
    accessCode: payload.data.access_code ?? '',
    reference: payload.data.reference ?? input.reference,
  };
}

/**
 * Verifies a Paystack transaction by reference.
 */
export async function verifyTransaction(reference: string): Promise<PaystackVerifiedTransaction> {
  const secretKey = requireSecretKey();
  let res: Response;
  try {
    res = await fetch(`${PAYSTACK_BASE}/transaction/verify/${encodeURIComponent(reference)}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${secretKey}`,
      },
      signal: AbortSignal.timeout(15_000),
    });
  } catch (err) {
    const name = (err as { name?: string })?.name;
    if (name === 'TimeoutError' || name === 'AbortError') {
      throw new AppError(504, 'Paystack gateway timed out. Please try again.');
    }
    throw err;
  }

  const payload = (await res.json().catch(() => null)) as {
    status?: boolean;
    message?: string;
    data?: PaystackVerifiedTransaction;
  } | null;

  if (!res.ok || !payload?.status || !payload.data) {
    throw new AppError(502, payload?.message || 'Failed to verify Paystack transaction');
  }

  return payload.data;
}

/**
 * Verifies Paystack webhook signatures.
 * Primary: `paystack-signature` header (HMAC-SHA512 of `${t}.${rawBody}` using PAYSTACK_WEBHOOK_SECRET, 300s replay tolerance).
 * Fallback: legacy `x-paystack-signature` header (HMAC-SHA512 of rawBody using PAYSTACK_SECRET_KEY).
 */
export function verifyWebhookSignature(rawBody: Buffer, headers: IncomingHttpHeaders): boolean {
  const modernHeader = headers['paystack-signature'];
  const modernSig = Array.isArray(modernHeader) ? modernHeader[0] : modernHeader;

  if (modernSig && env.PAYSTACK_WEBHOOK_SECRET) {
    const parts = modernSig.split(',').map((p) => p.trim());
    let timestamp: string | undefined;
    const signatures: string[] = [];

    for (const part of parts) {
      const idx = part.indexOf('=');
      if (idx === -1) continue;
      const key = part.slice(0, idx).trim();
      const value = part.slice(idx + 1).trim();
      if (key === 't') timestamp = value;
      else if (key === 'v1') signatures.push(value);
    }

    if (!timestamp || signatures.length === 0) return false;
    const tsSeconds = Number(timestamp);
    if (!Number.isFinite(tsSeconds)) return false;
    if (Math.abs(Math.floor(Date.now() / 1000) - tsSeconds) > 300) return false;

    const expected = crypto
      .createHmac('sha512', env.PAYSTACK_WEBHOOK_SECRET)
      .update(`${timestamp}.${rawBody.toString('utf8')}`)
      .digest('hex');

    return signatures.some((sig) => safeHexEqual(expected, sig));
  }

  const legacyHeader = headers['x-paystack-signature'];
  const legacySig = Array.isArray(legacyHeader) ? legacyHeader[0] : legacyHeader;

  if (legacySig && env.PAYSTACK_SECRET_KEY) {
    const expected = crypto
      .createHmac('sha512', env.PAYSTACK_SECRET_KEY)
      .update(rawBody)
      .digest('hex');

    return safeHexEqual(expected, legacySig);
  }

  return false;
}
