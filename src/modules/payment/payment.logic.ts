import { randomBytes } from 'node:crypto';
import { formatDhakaDate } from '../../utils/dhakaDate.js';

/** Unique attempt id stored in Stripe Checkout Session metadata and the order record. */
export function generateTranId(now: Date = new Date()): string {
  const rnd = randomBytes(9).toString('base64url').slice(0, 12);
  return `KH-${formatDhakaDate(now).replaceAll('-', '')}-${rnd}`;
}

export const PAYMENT_MIN_PAISA = 1_000;
export const PAYMENT_MAX_PAISA = 50_000_000;
