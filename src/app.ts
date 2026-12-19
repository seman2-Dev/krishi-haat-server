import express, { type Express } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import type { Env } from './config/env.js';
import { dbState } from './config/db.js';
import { createCors } from './config/cors.js';

import { createLogger } from './utils/logger.js';
import { notFound } from './middlewares/notFound.js';
import { createErrorHandler } from './middlewares/errorHandler.js';
import { toNodeHandler } from 'better-auth/node';
import type { Auth } from './auth/auth.js';
import { AUTH_BASE_PATH, JWT_AUDIENCE, authIssuer } from './auth/auth.js';
import { createTokenVerifier } from './auth/tokenVerifier.js';
import { createAuthMiddlewares } from './middlewares/auth.js';
import { authLimiter, globalLimiter } from './middlewares/rateLimit.js';
import type { UserRepo } from './modules/user/user.repo.js';
import { createUserRouter } from './modules/user/user.routes.js';

export interface AppDeps {
  auth: Auth;
  users: UserRepo;
  /** Test hook: lower the rate limits. */
  limits?: { global?: number; auth?: number };
}

/** App factory: testable without listen(), and reusable by a serverless entry. */
export function createApp(env: Env, deps: AppDeps): Express {
  const logger = createLogger(env.LOG_LEVEL ?? (env.NODE_ENV === 'test' ? 'silent' : 'info'));
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1); // hosts terminate TLS in front of us (needed for correct client IPs / rate limits)

  app.use(helmet());
  app.use(createCors(env.CORS_ORIGINS));
  app.use(pinoHttp({ logger, autoLogging: env.NODE_ENV !== 'test' }));

  app.use(globalLimiter(deps.limits?.global));

  // BetterAuth is mounted BEFORE express.json(): it reads the raw request body itself.
  app.all(`${AUTH_BASE_PATH}/{*splat}`, authLimiter(deps.limits?.auth), toNodeHandler(deps.auth));

  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: false, limit: '100kb' })); // SSLCommerz callbacks are form-encoded (Phase 7)

  const verifier = createTokenVerifier({
    getJwks: async () => (await deps.auth.api.getJwks()) as never,
    issuer: authIssuer(env),
    audience: JWT_AUDIENCE,
  });
  const mw = createAuthMiddlewares({ verifier, users: deps.users });

  app.get('/api/health', (_req, res) => {
    res.json({
      success: true,
      data: { status: 'ok', service: 'krishihaat-server', env: env.NODE_ENV, db: dbState(), time: new Date().toISOString() },
    });
  });

  app.use('/api/users', createUserRouter({ mw, users: deps.users }));

  app.use(notFound);
  app.use(createErrorHandler(logger, env.NODE_ENV === 'production'));
  return app;
}
