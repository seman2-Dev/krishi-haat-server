import { parseEnv } from '../src/config/env.js';

export const testEnv = (over: Record<string, string> = {}) =>
  parseEnv({
    NODE_ENV: 'test',
    SERVER_PUBLIC_URL: 'http://localhost:5000',
    CLIENT_URL: 'http://localhost:3000',
    CORS_ORIGINS: 'http://localhost:3000',
    BETTER_AUTH_SECRET: 'test-secret-test-secret-test-secret-123456',
    MONGODB_URI: 'mongodb://localhost:27017/?replicaSet=rs0',
    ...over,
  });
