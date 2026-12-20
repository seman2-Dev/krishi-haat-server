import { signUp, setStored, type Session } from './authFlow.js';
import type { TestApp } from './testApp.js';

export interface Actors { buyer: Session; op: Session; op2: Session; unverified: Session; admin: Session }

/** buyer, two verified operators, one unverified operator, one admin — all via the real sign-up flow, roles flipped in the store like an admin action. */
export async function makeActors(t: TestApp): Promise<Actors> {
  const buyer = await signUp(t, { email: 'buyer@example.com', name: 'Buyer One' });
  const op = await signUp(t, { email: 'op@example.com', name: 'Operator One', role: 'operator', farmName: 'Green Farm' });
  const op2 = await signUp(t, { email: 'op2@example.com', name: 'Operator Two', role: 'operator', farmName: 'Blue Farm' });
  const unverified = await signUp(t, { email: 'new@example.com', name: 'New Operator', role: 'operator', farmName: 'New Farm' });
  const admin = await signUp(t, { email: 'admin@example.com', name: 'Admin One' });
  // The in-memory adapter issues non-ObjectId ids; give each row a deterministic 24-hex id (sessions are looked up by email, so this is harmless).
  ['buyer', 'op', 'op2', 'new', 'admin'].forEach((e, i) => setStored(t, `${e}@example.com`, { id: String(i + 1).padStart(24, '0') }));
  setStored(t, 'op@example.com', { isVerified: true });
  setStored(t, 'op2@example.com', { isVerified: true });
  setStored(t, 'admin@example.com', { role: 'admin', isVerified: true });
  return { buyer, op, op2, unverified, admin };
}
export const bearer = (s: Session) => ({ Authorization: `Bearer ${s.jwt}` });
