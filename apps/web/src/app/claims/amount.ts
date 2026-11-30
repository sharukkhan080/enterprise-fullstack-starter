/**
 * Converting what a person types ("42.5", "1,250.00") to integer cents and back,
 * with string arithmetic only: Number("0.29") * 100 is 28.999999999999996.
 */
const AMOUNT = /^\d{1,7}(\.\d{1,2})?$/;

/** Cents for a typed amount, or null if it is not a valid positive amount. */
export function toCents(text: string): number | null {
  const clean = text.trim().replaceAll(',', '');
  if (!AMOUNT.test(clean)) return null;
  const [whole = '0', fraction = ''] = clean.split('.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return cents > 0 ? cents : null;
}

export function fromCents(cents: number): string {
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;
}

/** Today in the user's time zone, as YYYY-MM-DD. */
export function today(now = new Date()): string {
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}
