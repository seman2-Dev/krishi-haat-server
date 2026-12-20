import { describe, expect, it } from 'vitest';
import { evaluateValidation, gatewayAmountToPaisa, generateTranId, type GatewayValidation } from '../../src/modules/payment/payment.logic.js';

const good: GatewayValidation = { status: 'VALID', tranId: 'KH-1', valId: 'V1', amount: '1260.00', currencyType: 'BDT', currencyAmount: '1260.00' };
const exp = { tranId: 'KH-1', valId: 'V1', totalAmountBdt: 1260 };

describe('generateTranId', () => {
  it('is KH-<dhaka date>-<12 url-safe chars>, within the gateway 30-char limit, and unique', () => {
    const id = generateTranId(new Date('2026-12-19T20:00:00Z')); // already 20 Dec in Dhaka
    expect(id).toMatch(/^KH-20261220-[A-Za-z0-9_-]{12}$/);
    expect(id.length).toBeLessThanOrEqual(30);
    expect(new Set(Array.from({ length: 5000 }, () => generateTranId())).size).toBe(5000);
  });
});

describe('gatewayAmountToPaisa', () => {
  it.each([['1260.00', 126000], ['1260', 126000], ['0.5', 50], ['10.10', 1010], ['1260.0000', 126000], ['19.99', 1999]])('%s -> %i', (s, p) => expect(gatewayAmountToPaisa(s)).toBe(p));
  it.each([['1260.001'], ['-5'], ['1e3'], [' 12'], ['12 '], ['abc'], [''], ['1,260.00'], ['NaN'], ['Infinity'], ['0x10'], ['12.345']])('rejects %j', (s) => expect(gatewayAmountToPaisa(s)).toBeNull());
  it('rejects non-strings', () => { for (const v of [12, null, undefined, {}, ['1']]) expect(gatewayAmountToPaisa(v)).toBeNull(); });
});

describe('evaluateValidation', () => {
  it('accepts VALID and VALIDATED when every field matches', () => {
    expect(evaluateValidation(exp, good)).toEqual({ ok: true });
    expect(evaluateValidation(exp, { ...good, status: 'VALIDATED' })).toEqual({ ok: true });
  });
  it('rejects every other status', () => {
    for (const status of ['FAILED', 'CANCELLED', 'CANCEL', 'INVALID_TRANSACTION', 'UNATTEMPTED', 'EXPIRED', 'valid', '']) expect(evaluateValidation(exp, { ...good, status })).toEqual({ ok: false, reason: 'STATUS' });
  });
  it('rejects a transaction-id mismatch (another buyer\'s valid val_id replayed on this order)', () => {
    expect(evaluateValidation(exp, { ...good, tranId: 'KH-OTHER' })).toEqual({ ok: false, reason: 'TRAN_ID' });
  });
  it('rejects a val_id the gateway did not echo', () => expect(evaluateValidation(exp, { ...good, valId: 'V2' })).toEqual({ ok: false, reason: 'VAL_ID' }));
  it('rejects a currency other than BDT', () => {
    for (const currencyType of ['USD', 'bdt', '']) expect(evaluateValidation(exp, { ...good, currencyType })).toEqual({ ok: false, reason: 'CURRENCY' });
  });
  it('rejects any amount difference, even one paisa, under- or over-payment, or unparsable amounts', () => {
    for (const amount of ['1259.99', '1260.01', '1.00', '12600.00', '', 'abc', '1260.001']) expect(evaluateValidation(exp, { ...good, amount, currencyAmount: undefined }), amount).toEqual({ ok: false, reason: 'AMOUNT' });
    expect(evaluateValidation(exp, { ...good, currencyAmount: '1.00' })).toEqual({ ok: false, reason: 'AMOUNT' });
  });
  it('compares in integer paisa (19.99 x 3 style totals have no float drift)', () => {
    expect(evaluateValidation({ ...exp, totalAmountBdt: 59.97 }, { ...good, amount: '59.97', currencyAmount: '59.97' })).toEqual({ ok: true });
    expect(evaluateValidation({ ...exp, totalAmountBdt: 0.3 }, { ...good, amount: '0.30', currencyAmount: '0.30' })).toEqual({ ok: true });
  });
});
