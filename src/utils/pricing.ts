/** Money is computed in integer paisa (1 BDT = 100 paisa) to avoid float drift. The client NEVER supplies a total. */
export const toPaisa = (bdt: number): number => Math.round(bdt * 100);
export const fromPaisa = (paisa: number): number => paisa / 100;

export function computeTotalPaisa(quantityKg: number, pricePerKg: number, deliveryCharge: number): number {
  return quantityKg * toPaisa(pricePerKg) + toPaisa(deliveryCharge);
}

/** totalAmount = quantityKg x pricePerKg + deliveryCharge, in BDT with at most 2 decimals. */
export function computeTotalAmount(quantityKg: number, pricePerKg: number, deliveryCharge: number): number {
  return fromPaisa(computeTotalPaisa(quantityKg, pricePerKg, deliveryCharge));
}

/** Gateway amount comparison: exact in paisa (SSLCommerz returns strings like "1050.00"). */
export function amountsMatch(expectedBdt: number, gatewayAmount: string | number): boolean {
  const g = typeof gatewayAmount === 'number' ? gatewayAmount : Number(gatewayAmount);
  if (!Number.isFinite(g)) return false;
  return toPaisa(expectedBdt) === toPaisa(g);
}
