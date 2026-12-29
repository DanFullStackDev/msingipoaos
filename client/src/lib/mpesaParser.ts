export interface ParsedMpesaSms {
  reference?: string;
  amount?: number;
  paidAt?: string;
  senderNote?: string;
}

function getTodayEatIso(): string {
  return new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);
}

/**
 * Pure client-side parser for standard Safaricom M-Pesa confirmation SMS templates
 * (Paybill, Buy Goods/Till, and Send Money).
 */
export function parseMpesaSms(raw: string): ParsedMpesaSms | null {
  const text = raw.replace(/\s+/g, ' ').trim();
  if (!text) return null;

  const result: ParsedMpesaSms = {};

  // 1. Transaction code: prefer leading token before "Confirmed", else first 10-char mixed alphanumeric token.
  const leadingMatch = text.match(/^([A-Z0-9]{10})\s+Confirmed\b/i);
  if (leadingMatch) {
    result.reference = leadingMatch[1].toUpperCase();
  } else {
    const tokens = text.match(/\b[A-Z0-9]{10}\b/gi) ?? [];
    const mixed = tokens.find((t) => /[A-Za-z]/.test(t) && /\d/.test(t));
    if (mixed) result.reference = mixed.toUpperCase();
  }

  // 2. Amount in KES (e.g., Ksh15,000.00 / Ksh 15,000 / KES 1,500)
  const amountMatch = text.match(/(?:Ksh|KES)\.?\s*([\d,]+(?:\.\d{1,2})?)/i);
  if (amountMatch) {
    const parsed = Number(amountMatch[1].replace(/,/g, ''));
    if (Number.isFinite(parsed) && parsed > 0) {
      result.amount = Math.round(parsed * 100) / 100;
    }
  }

  // 3. Date (e.g., "on 12/1/26" or "on 12/01/2026") — reject invalid or future EAT dates.
  const dateMatch = text.match(/\bon\s+(\d{1,2})\/(\d{1,2})\/(\d{2,4})\b/i);
  if (dateMatch) {
    const day = Number(dateMatch[1]);
    const month = Number(dateMatch[2]);
    let year = Number(dateMatch[3]);
    if (year < 100) year += 2000;

    if (month >= 1 && month <= 12 && day >= 1 && day <= 31 && year >= 2015 && year <= 2100) {
      const check = new Date(Date.UTC(year, month - 1, day));
      if (
        check.getUTCFullYear() === year &&
        check.getUTCMonth() === month - 1 &&
        check.getUTCDate() === day
      ) {
        const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        if (iso <= getTodayEatIso()) {
          result.paidAt = iso;
        }
      }
    }
  }

  // 4. Optional sender / account context for bursar notes.
  const fromMatch = text.match(/\bfrom\s+([A-Za-z][A-Za-z\s.'-]{2,60}?)(?:\s+(\+?\d{9,13}))?(?=\s+on\b|\.|,|$)/i);
  const paybillMatch = text.match(/\bsent to\s+([A-Za-z0-9\s.&'-]{2,50}?)\s+for account\s+([A-Za-z0-9/\-_.]+)\b/i);

  if (fromMatch) {
    const name = fromMatch[1].trim();
    const phone = fromMatch[2]?.trim();
    result.senderNote = phone ? `M-Pesa from ${name} (${phone})`.slice(0, 120) : `M-Pesa from ${name}`.slice(0, 120);
  } else if (paybillMatch) {
    result.senderNote = `Paybill ${paybillMatch[1].trim()} · Acc ${paybillMatch[2].trim()}`.slice(0, 120);
  }

  if (!result.reference && !result.amount) return null;
  return result;
}
