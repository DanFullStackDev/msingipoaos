const dateFmt = new Intl.DateTimeFormat('en-KE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** Dates are stored as UTC midnight, so always format in UTC to avoid off-by-one days. */
export function formatDate(iso: string): string {
  return dateFmt.format(new Date(iso));
}

/** ISO string → value for <input type="date"> */
export function toInputDate(iso: string): string {
  return iso.slice(0, 10);
}
