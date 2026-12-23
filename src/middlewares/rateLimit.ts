import { rateLimit } from 'express-rate-limit';

const body = { success: false, error: { code: 'RATE_LIMITED', message: 'Too many requests, please try again later' } };

/** NOTE: counters are in memory per instance. On serverless hosts each instance counts separately (documented limitation). */
export const createLimiter = (opts: { windowMs: number; limit: number; code?: string; message?: string }) =>
  rateLimit({
    windowMs: opts.windowMs, limit: opts.limit, standardHeaders: 'draft-7', legacyHeaders: false,
    message: opts.code ? { success: false, error: { code: opts.code, message: opts.message ?? body.error.message } } : body,
  });

export const globalLimiter = (limit = 300) => createLimiter({ windowMs: 15 * 60 * 1000, limit });
export const authLimiter = (limit = 20) => createLimiter({ windowMs: 15 * 60 * 1000, limit });
