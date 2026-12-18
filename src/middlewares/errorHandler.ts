import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { ApiError } from '../utils/ApiError.js';
import type { Logger } from '../utils/logger.js';

/** One error shape everywhere: { success:false, error:{ code, message, details? } } */
export function createErrorHandler(logger: Logger, isProd: boolean): ErrorRequestHandler {
  return (err, req, res, next) => {
    if (res.headersSent) return next(err);

    if (err instanceof ApiError) {
      return res.status(err.status).json({
        success: false,
        error: { code: err.code, message: err.message, ...(err.details !== undefined ? { details: err.details } : {}) },
      });
    }
    if (err instanceof ZodError) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid request data',
          details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
        },
      });
    }
    // body-parser errors
    const e = err as { type?: string; status?: number };
    if (e?.type === 'entity.parse.failed') {
      return res.status(400).json({ success: false, error: { code: 'INVALID_JSON', message: 'Malformed JSON body' } });
    }
    if (e?.type === 'entity.too.large') {
      return res.status(413).json({ success: false, error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body too large' } });
    }

    logger.error({ err, method: req.method, url: req.originalUrl }, 'Unhandled error');
    return res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: isProd ? 'Something went wrong' : String((err as Error)?.message ?? err) },
    });
  };
}
