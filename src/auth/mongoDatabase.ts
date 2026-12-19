import { mongodbAdapter } from 'better-auth/adapters/mongodb';
import mongoose from 'mongoose';
import type { Env } from '../config/env.js';
import type { DatabaseOption } from './auth.js';

/**
 * BetterAuth MongoDB adapter bound to the existing Mongoose connection (one connection pool).
 * Call only after connectDb(). Adapter transactions need a replica set (Atlas has one); AUTH_DB_TRANSACTIONS=false for a standalone local mongod.
 */
export function mongoAuthDatabase(env: Env): DatabaseOption {
  const conn = mongoose.connection;
  if (conn.readyState !== 1) throw new Error('mongoAuthDatabase() called before the MongoDB connection is ready');
  const client = conn.getClient();
  const db = conn.db;
  if (!db) throw new Error('MongoDB database handle unavailable');
  return mongodbAdapter(db, { client, transaction: env.AUTH_DB_TRANSACTIONS === 'true' });
}
