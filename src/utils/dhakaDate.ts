/**
 * Asia/Dhaka calendar-day rules (decision I-14). Bangladesh has no DST (UTC+06:00), so a fixed offset is exact.
 * Harvest dates are stored as midnight Dhaka of the harvest day. ALL date rules live in this one module.
 */
const OFFSET_MS = 6 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** UTC instant of 00:00 Dhaka on the Dhaka calendar day containing `instant`. */
export function dhakaDayStart(instant: Date): Date {
  const shifted = instant.getTime() + OFFSET_MS;
  const dayFloor = Math.floor(shifted / DAY_MS) * DAY_MS;
  return new Date(dayFloor - OFFSET_MS);
}

/** 'YYYY-MM-DD' -> UTC instant of 00:00 Dhaka that day. Returns null if not a real calendar date. */
export function parseDhakaDate(ymd: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const utc = new Date(Date.UTC(y, mo - 1, d));
  if (utc.getUTCFullYear() !== y || utc.getUTCMonth() !== mo - 1 || utc.getUTCDate() !== d) return null;
  return new Date(utc.getTime() - OFFSET_MS);
}

/** Dhaka calendar day of an instant as 'YYYY-MM-DD'. */
export function formatDhakaDate(instant: Date): string {
  return new Date(dhakaDayStart(instant).getTime() + OFFSET_MS).toISOString().slice(0, 10);
}

/** New or edited batch: harvest day must be strictly after today (Dhaka). */
export function isHarvestDateAllowedForNewBatch(harvestDate: Date, now: Date = new Date()): boolean {
  return dhakaDayStart(harvestDate).getTime() > dhakaDayStart(now).getTime();
}

/** Ordering closes when the harvest day ends in Dhaka time (the first instant of the next Dhaka day). */
export function orderClosesAt(harvestDate: Date): Date {
  return new Date(dhakaDayStart(harvestDate).getTime() + DAY_MS);
}

/** True while buyers may still order: through the whole harvest day in Dhaka. */
export function isOrderingOpen(harvestDate: Date, now: Date = new Date()): boolean {
  return now.getTime() < orderClosesAt(harvestDate).getTime();
}
