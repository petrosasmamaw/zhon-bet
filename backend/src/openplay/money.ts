// OpenPlay money helpers — all game math runs in integer cents.
// The shared wallet stores dollars with 2 decimals; we convert at the boundary only.

export class OpenPlayError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/** Dollars (as stored on the account) -> integer cents. */
export const toCents = (dollars: number): number => Math.round(dollars * 100);
/** Integer cents -> dollars with exactly 2 decimals (safe for the shared wallet). */
export const fromCents = (cents: number): number => Math.round(cents) / 100;

/**
 * Parse a client-supplied stake. Accepts a number or numeric string in dollars
 * with at most 2 decimals. Returns integer cents or throws a 400.
 */
export function parseStakeCents(input: unknown): number {
  const s = typeof input === 'number' ? String(input) : typeof input === 'string' ? input.trim() : '';
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(s)) throw new OpenPlayError(400, 'Invalid bet amount');
  const [whole, frac = ''] = s.split('.');
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents) || cents <= 0) throw new OpenPlayError(400, 'Invalid bet amount');
  return cents;
}

/** Multiply cents by a multiplier given in hundredths (e.g. 250 = 2.50x), rounding down. */
export const mulCents = (cents: number, multHundredths: number): number =>
  Math.floor((cents * multHundredths) / 100);

/** Multiply cents by a rational multiplier num/den, rounding down (no float drift). */
export const mulRatio = (cents: number, num: number, den: number): number =>
  Math.floor((cents * num) / den);

export function parseRequestId(input: unknown): string {
  if (typeof input !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(input)) throw new OpenPlayError(400, 'Missing or invalid requestId');
  return input;
}
