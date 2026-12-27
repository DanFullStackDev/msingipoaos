/**
 * Normalizes Kenyan mobile & landline numbers to E.164 format (+254...).
 * Examples:
 * - "0712 345 678"  -> "+254712345678"
 * - "0110345678"    -> "+254110345678"
 * - "254712345678"  -> "+254712345678"
 * - "+254712345678" -> "+254712345678"
 * - "712345678"     -> "+254712345678"
 * - "0201234567"    -> "+254201234567"
 */
export function normalizeKenyanPhone(raw: string): string {
  const compact = raw.trim().replace(/[\s\-().]/g, '');

  let match = compact.match(/^0([71]\d{8})$/);
  if (match) return `+254${match[1]}`;

  match = compact.match(/^254([71]\d{8})$/);
  if (match) return `+254${match[1]}`;

  match = compact.match(/^\+254([71]\d{8})$/);
  if (match) return `+254${match[1]}`;

  match = compact.match(/^([71]\d{8})$/);
  if (match) return `+254${match[1]}`;

  match = compact.match(/^0(20\d{7})$/);
  if (match) return `+254${match[1]}`;

  match = compact.match(/^254(20\d{7})$/);
  if (match) return `+254${match[1]}`;

  return compact;
}

export function isValidPhone(raw: string): boolean {
  const normalized = normalizeKenyanPhone(raw);
  return /^\+?\d{9,15}$/.test(normalized);
}

/**
 * Returns equivalent phone string variants so MongoDB lookups match both
 * normalized (+2547XXXXXXXX) and legacy pre-normalized (07XXXXXXXX / 2547XXXXXXXX) rows.
 */
export function phoneLookupVariants(raw: string): string[] {
  const trimmed = raw.trim();
  const norm = normalizeKenyanPhone(trimmed);
  const variants = new Set<string>([norm]);
  if (trimmed) variants.add(trimmed);

  const ke = norm.match(/^\+254(\d{9})$/);
  if (ke) {
    variants.add(`0${ke[1]}`);
    variants.add(`254${ke[1]}`);
  }
  return [...variants];
}
