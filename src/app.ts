import express, { type Express } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import type { Env } from './config/env.js';
import { dbState } from './config/db.js';
import { createCors } from './config/cors.js';

import { createLogger } from './utils/logger.js';
import { notFound } from './middlewares/notFound.js';
import { createErrorHandler } from './middlewares/errorHandler.js';

/** App factory: testable without listen(), and reusable by a serverless entry. */
export function createApp(env: Env): Express {
  const logger = createLogger(env.LOG_LEVEL ?? (env.NODE_ENV === 'test' ? 'silent' : 'info'));
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1); // hosts terminate TLS in front of us (needed for correct client IPs / rate limits)

  app.use(helmet());
  app.use(createCors(env.CORS_ORIGINS));
  app.use(pinoHttp({ logger, autoLogging: env.NODE_ENV !== 'test' }));

  // NOTE (Phase 2): the BetterAuth handler is mounted HERE, before express.json(), because it reads the raw body.

  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: false, limit: '100kb' })); // SSLCommerz callbacks are form-encoded (Phase 7)

  app.get('/api/health', (_req, res) => {
    res.json({
      success: true,
      data: { status: 'ok', service: 'krishihaat-server', env: env.NODE_ENV, db: dbState(), time: new Date().toISOString() },
    });
  });

  app.use(notFound);
  app.use(createErrorHandler(logger, env.NODE_ENV === 'production'));
  return app;
}
