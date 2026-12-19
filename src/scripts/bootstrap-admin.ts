/* eslint-disable no-console */
import 'dotenv/config';
import { parseEnv } from '../config/env.js';
import { connectDb, disconnectDb } from '../config/db.js';
import { createAuth } from '../auth/auth.js';
import { mongoAuthDatabase } from '../auth/mongoDatabase.js';
import { bootstrapAdmin } from '../auth/bootstrapAdmin.js';
import { User } from '../modules/user/user.model.js';

/** Usage: ADMIN_EMAIL=... ADMIN_PASSWORD=... ADMIN_NAME=... npm run bootstrap-admin   (values come from env / host dashboard, never from the repo) */
async function main() {
  const env = parseEnv(process.env);
  const { ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME } = process.env;
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD || !ADMIN_NAME) throw new Error('ADMIN_EMAIL, ADMIN_PASSWORD and ADMIN_NAME must be set');
  await connectDb(env.MONGODB_URI, env.MONGODB_DB);
  const auth = createAuth(env, mongoAuthDatabase(env));
  const outcome = await bootstrapAdmin(
    { auth, promote: async (email) => { await User.updateOne({ email }, { $set: { role: 'admin', isVerified: true } }); } },
    { name: ADMIN_NAME, email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
  );
  console.log(`Admin ${outcome}: ${ADMIN_EMAIL}`); // never print the password
  await disconnectDb();
}

main().catch(async (err) => {
  console.error('bootstrap-admin failed:', err instanceof Error ? err.message : err);
  await disconnectDb().catch(() => undefined);
  process.exit(1);
});
