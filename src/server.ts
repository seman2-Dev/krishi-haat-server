import 'dotenv/config';
import { parseEnv } from './config/env.js';
import { connectDb } from './config/db.js';
import { createApp } from './app.js';
import { createLogger } from './utils/logger.js';
import { createAuth } from './auth/auth.js';
import { mongoAuthDatabase } from './auth/mongoDatabase.js';
import { mongooseUserRepo } from './modules/user/user.repo.js';

async function main() {
  const env = parseEnv(process.env);
  const logger = createLogger(env.LOG_LEVEL ?? 'info');
  await connectDb(env.MONGODB_URI, env.MONGODB_DB);
  logger.info('MongoDB connected');
  const auth = createAuth(env, mongoAuthDatabase(env));
  const app = createApp(env, { auth, users: mongooseUserRepo });
  app.listen(env.PORT, () => logger.info(`krishihaat-server listening on :${env.PORT}`));
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
