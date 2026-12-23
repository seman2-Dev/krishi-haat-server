import { createUploadRouter, type ImageHost } from './modules/upload/upload.js';
import { createAiRouter } from './modules/ai/ai.routes.js';
import { createAiService } from './modules/ai/ai.service.js';
import type { AiClient } from './modules/ai/ai.client.js';
import { createStatsRouter } from './modules/stats/stats.routes.js';
import type { StatsRepo } from './modules/stats/stats.repo.js';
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
import { createOrderService } from './modules/order/order.service.js';
import { createOrderRouter } from './modules/order/order.routes.js';
import type { OrderRepo } from './modules/order/order.repo.js';
import { createPaymentService } from './modules/payment/payment.service.js';
import { createPaymentRouter } from './modules/payment/payment.routes.js';
import type { GatewayClient } from './modules/payment/sslcommerz.client.js';
import { createAdminUserRouter } from './modules/user/admin.routes.js';
import type { UserRepo } from './modules/user/user.repo.js';
import { createUserRouter } from './modules/user/user.routes.js';
import type { CropRepo } from './modules/crop/crop.repo.js';
import type { BatchRepo } from './modules/batch/batch.repo.js';
import { createCropService } from './modules/crop/crop.service.js';
import { createCropRouter } from './modules/crop/crop.routes.js';
import { createBatchService } from './modules/batch/batch.service.js';
import { createBatchRouter } from './modules/batch/batch.routes.js';

export interface AppDeps {
  auth: Auth;
  users: UserRepo;
  orders: OrderRepo;
  gateway: GatewayClient;
  crops: CropRepo;
  batches: BatchRepo;
  stats: StatsRepo;
  ai: AiClient;
  imageHost: ImageHost;
  /** Test hook: fixed clock for date rules. */
  now?: () => Date;
  /** Test hook: lower the rate limits. */
  limits?: { global?: number; auth?: number; ai?: { public?: number; buyer?: number } };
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
  app.use('/api/admin', createAdminUserRouter({ mw, users: deps.users }));
  const cropSvc = createCropService({ crops: deps.crops, batches: deps.batches });
  const batchSvc = createBatchService({ batches: deps.batches, crops: deps.crops, now: deps.now });
  app.use('/api', createCropRouter({ mw, svc: cropSvc }));
  app.use('/api', createBatchRouter({ mw, svc: batchSvc }));
  const orderSvc = createOrderService({ orders: deps.orders, batches: deps.batches, gateway: deps.gateway, env, now: deps.now });
  app.use('/api', createOrderRouter({ mw, svc: orderSvc }));
  const aiSvc = createAiService({ ai: deps.ai, batches: deps.batches, enabled: env.AI_PUBLIC_ENABLED === 'true', now: deps.now });
  app.use('/api/ai', createAiRouter({ mw, svc: aiSvc, limits: deps.limits?.ai }));
  app.use('/api/uploads', createUploadRouter({ mw, host: deps.imageHost }));
  app.use('/api', createStatsRouter({ mw, stats: deps.stats }));
  const paymentSvc = createPaymentService({ orders: deps.orders, gateway: deps.gateway, logger });
  app.use('/api/payment', createPaymentRouter({ svc: paymentSvc, clientUrl: env.CLIENT_URL, logger }));

  app.use(notFound);
  app.use(createErrorHandler(logger, env.NODE_ENV === 'production'));
  return app;
}
