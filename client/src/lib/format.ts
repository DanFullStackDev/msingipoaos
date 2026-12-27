const dateFmt = new Intl.DateTimeFormat('en-KE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const dateTimeFmt = new Intl.DateTimeFormat('en-KE', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
const kesFmt = new Intl.NumberFormat('en-KE', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

/** Dates are stored as UTC midnight, so always format in UTC to avoid off-by-one days. */
export function formatDate(iso: string): string {
  return dateFmt.format(new Date(iso));
}

export function formatDateTime(iso: string): string {
  return dateTimeFmt.format(new Date(iso));
}

export function formatKes(amount: number): string {
  return `KES ${kesFmt.format(Number.isFinite(amount) ? amount : 0)}`;
}

/** ISO string → value for <input type="date"> */
export function toInputDate(iso: string): string {
  return iso.slice(0, 10);
}
