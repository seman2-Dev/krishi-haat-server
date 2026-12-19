import { describe, expect, it } from 'vitest';
import { parseEnv } from '../../src/config/env.js';

const base = {
  SERVER_PUBLIC_URL: 'https://api.example.com',
  CLIENT_URL: 'https://app.example.com',
  CORS_ORIGINS: 'https://app.example.com, https://preview.example.com',
  MONGODB_URI: 'mongodb://x',
  BETTER_AUTH_SECRET: 'x'.repeat(32),
};

describe('parseEnv', () => {
  it('parses a valid production env and splits CORS origins', () => {
    const env = parseEnv({ ...base, NODE_ENV: 'production' });
    expect(env.CORS_ORIGINS).toEqual(['https://app.example.com', 'https://preview.example.com']);
    expect(env.PORT).toBe(5000);
    expect(env.MONGODB_DB).toBe('krishihaat');
  });

  it('fails fast when required variables are missing, without echoing values', () => {
    expect(() => parseEnv({ MONGODB_URI: 'mongodb://secret-host' })).toThrow(/SERVER_PUBLIC_URL/);
    try {
      parseEnv({ MONGODB_URI: 'mongodb://secret-host' });
    } catch (e) {
      expect(String(e)).not.toContain('secret-host');
    }
  });

  it('rejects wildcard and malformed CORS origins', () => {
    expect(() => parseEnv({ ...base, CORS_ORIGINS: '*' })).toThrow(/CORS_ORIGINS/);
    expect(() => parseEnv({ ...base, CORS_ORIGINS: 'https://app.example.com/' })).toThrow(/CORS_ORIGINS/);
    expect(() => parseEnv({ ...base, CORS_ORIGINS: 'app.example.com' })).toThrow(/CORS_ORIGINS/);
  });

  it('refuses localhost / non-https SERVER_PUBLIC_URL in production (SSLCommerz callbacks)', () => {
    expect(() => parseEnv({ ...base, NODE_ENV: 'production', SERVER_PUBLIC_URL: 'http://localhost:5000' })).toThrow(/localhost/);
    expect(() => parseEnv({ ...base, NODE_ENV: 'production', SERVER_PUBLIC_URL: 'http://api.example.com' })).toThrow(/https/);
  });

  it('refuses localhost CORS origins in production but allows them in development', () => {
    expect(() => parseEnv({ ...base, NODE_ENV: 'production', CORS_ORIGINS: 'http://localhost:3000' })).toThrow(/localhost/);
    expect(() => parseEnv({ ...base, NODE_ENV: 'development', SERVER_PUBLIC_URL: 'http://localhost:5000', CORS_ORIGINS: 'http://localhost:3000' })).not.toThrow();
  });

  it('requires BETTER_AUTH_SECRET of at least 32 characters', () => {
    expect(() => parseEnv({ ...base, BETTER_AUTH_SECRET: 'short' })).toThrow(/BETTER_AUTH_SECRET/);
    expect(() => parseEnv({ ...base, BETTER_AUTH_SECRET: undefined })).toThrow(/BETTER_AUTH_SECRET/);
  });
  it('requires the Google credential pair together', () => {
    expect(() => parseEnv({ ...base, GOOGLE_CLIENT_ID: 'id' })).toThrow(/GOOGLE_CLIENT/);
    expect(() => parseEnv({ ...base, GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'sec' })).not.toThrow();
  });
});
