import request from 'supertest';
import type { TestApp } from './testApp.js';

export const ORIGIN = 'http://localhost:3000';
export const validSignUp = (over: Record<string, unknown> = {}) => ({
  name: 'Rahim Uddin', email: 'rahim@example.com', password: 'Passw0rd', phone: '01712345678', district: 'Dhaka', ...over,
});

export interface Session { sessionToken: string; cookie: string; jwt: string; userId: string; email: string }

/** Registers (via the real HTTP route) and returns the session bearer token, cookie and a freshly issued JWT. */
export async function signUp(t: TestApp, body: Record<string, unknown> = {}): Promise<Session> {
  const res = await request(t.app).post('/api/auth/sign-up/email').set('Origin', ORIGIN).send(validSignUp(body));
  if (res.status !== 200) throw new Error(`sign-up failed: ${res.status} ${JSON.stringify(res.body)}`);
  const sessionToken = String(res.headers['set-auth-token']);
  const cookie = String(res.headers['set-cookie']?.[0] ?? '').split(';')[0] ?? '';
  const jwt = await getJwt(t, sessionToken);
  return { sessionToken, cookie, jwt, userId: res.body.user.id, email: res.body.user.email };
}

export async function getJwt(t: TestApp, sessionToken: string): Promise<string> {
  const res = await request(t.app).get('/api/auth/token').set('Authorization', `Bearer ${sessionToken}`);
  if (res.status !== 200) throw new Error(`token failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.token as string;
}

/** Test-only: flip a stored user's role/verification directly in the store (the way an admin action would). */
export function setStored(t: TestApp, email: string, patch: Record<string, unknown>) {
  const row = t.db.users.find((u) => u.email === email.toLowerCase());
  if (!row) throw new Error('no such user');
  Object.assign(row, patch);
}
export const decodePayload = (jwt: string) => JSON.parse(Buffer.from(jwt.split('.')[1] as string, 'base64url').toString());
