import { createImgbbHost } from './modules/upload/upload.js';
import { createGeminiClient } from './modules/ai/ai.client.js';
import 'dotenv/config';
import { parseEnv } from './config/env.js';
import { connectDb, disconnectDb } from './config/db.js';
import { createApp } from './app.js';
import { createLogger } from './utils/logger.js';
import { createAuth } from './auth/auth.js';
import { mongoAuthDatabase } from './auth/mongoDatabase.js';
import { mongooseOrderRepo } from './modules/order/order.repo.js';
import { createSslcommerzClient } from './modules/payment/sslcommerz.client.js';
import { mongooseStatsRepo } from './modules/stats/stats.repo.js';
import { mongooseUserRepo } from './modules/user/user.repo.js';
import { mongooseCropRepo } from './modules/crop/crop.repo.js';
import { mongooseBatchRepo } from './modules/batch/batch.repo.js';

async function main() {
  const env = parseEnv(process.env);
  const logger = createLogger(env.LOG_LEVEL ?? 'info');
  await connectDb(env.MONGODB_URI, env.MONGODB_DB);
  logger.info('MongoDB connected');
  const auth = createAuth(env, mongoAuthDatabase(env));
  const app = createApp(env, { auth, users: mongooseUserRepo, crops: mongooseCropRepo, batches: mongooseBatchRepo, stats: mongooseStatsRepo, imageHost: createImgbbHost(env.IMGBB_API_KEY), ai: createGeminiClient({ apiKey: env.GEMINI_API_KEY, model: env.GEMINI_MODEL }), orders: mongooseOrderRepo, gateway: createSslcommerzClient(env) });
  const server = app.listen(env.PORT, () => logger.info(`krishihaat-server listening on :${env.PORT}`));
  let closing = false;
  const shutdown = (signal: string) => {
    if (closing) return;
    closing = true;
    logger.info(`${signal} received, shutting down`);
    const force = setTimeout(() => process.exit(1), 10_000);
    force.unref();
    server.close(() => {
      disconnectDb().finally(() => process.exit(0));
    });
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
