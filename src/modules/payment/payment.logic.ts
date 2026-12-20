import { randomBytes } from 'node:crypto';
import { formatDhakaDate } from '../../utils/dhakaDate.js';
import { toPaisa } from '../../utils/pricing.js';

/** SSLCommerz tran_id is limited to 30 chars. Format: KH-<yyyymmdd>-<12 crypto-random url-safe chars> = 24 chars. Uniqueness is also enforced by a unique index. */
export function generateTranId(now: Date = new Date()): string {
  const rnd = randomBytes(9).toString('base64url').slice(0, 12);
  return `KH-${formatDhakaDate(now).replaceAll('-', '')}-${rnd}`;
}

/** Gateway limits for total_amount (SSLCommerz v4 session API): 10.00 to 500000.00 BDT. */
export const GATEWAY_MIN_PAISA = 1_000;
export const GATEWAY_MAX_PAISA = 50_000_000;

/**
 * Parses a gateway decimal string ("1050.00", "1050") to integer paisa WITHOUT float arithmetic.
 * More than 2 significant decimals, signs, exponents, spaces or non-digits -> null (treated as a mismatch).
 */
export function gatewayAmountToPaisa(raw: unknown): number | null {
  if (typeof raw !== 'string') return null;
  const m = /^(\d{1,9})(?:\.(\d{1,4}))?$/.exec(raw);
  if (!m) return null;
  const frac = m[2] ?? '';
  if (frac.length > 2 && /[1-9]/.test(frac.slice(2))) return null;
  return Number(m[1]) * 100 + Number((frac + '00').slice(0, 2));
}

/** What the Validation API told us (normalised by the gateway client). */
export interface GatewayValidation {
  status: string;
  tranId: string;
  valId: string;
  amount: string;
  currencyType: string;
  currencyAmount?: string;
  cardType?: string;
}

export type ValidationVerdict = { ok: true } | { ok: false; reason: 'STATUS' | 'TRAN_ID' | 'VAL_ID' | 'CURRENCY' | 'AMOUNT' };

/**
 * Pure decision: is this Validation API response proof of payment for THIS order attempt?
 * Every check must pass: status VALID|VALIDATED, tran_id equals the callback's tran_id, val_id equals the one we asked about,
 * currency BDT, amount equals the server-side order total in paisa (and currency_amount too when present).
 */
export function evaluateValidation(expected: { tranId: string; valId: string; totalAmountBdt: number }, v: GatewayValidation): ValidationVerdict {
  if (v.status !== 'VALID' && v.status !== 'VALIDATED') return { ok: false, reason: 'STATUS' };
  if (v.tranId !== expected.tranId) return { ok: false, reason: 'TRAN_ID' };
  if (v.valId !== expected.valId) return { ok: false, reason: 'VAL_ID' };
  if (v.currencyType !== 'BDT') return { ok: false, reason: 'CURRENCY' };
  const want = toPaisa(expected.totalAmountBdt);
  if (gatewayAmountToPaisa(v.amount) !== want) return { ok: false, reason: 'AMOUNT' };
  if (v.currencyAmount !== undefined && gatewayAmountToPaisa(v.currencyAmount) !== want) return { ok: false, reason: 'AMOUNT' };
  return { ok: true };
}
