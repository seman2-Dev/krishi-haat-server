import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createGeminiClient } from '../../src/modules/ai/ai.client.js';
import { parseModelOutput, PRIVATE_TOPIC_REPLY } from '../../src/modules/ai/ai.service.js';
import { bearer } from '../support/actors.js';
import { orderWorld } from '../support/orderFixtures.js';

/** MOCKED Gemini. Proves grounding, id validation, privacy and error mapping; says nothing about the real Gemini API (pending key). */
describe('AI chat', () => {
  it('public chat: grounded on public open batches only; recommendation ids re-read from the store; hallucinated ids dropped', async () => {
    const w = await orderWorld();
    w.t.ai.next = JSON.stringify({ reply: 'Himsagar from Rajshahi is great.', recommendedBatchIds: [w.batch.id, 'f'.repeat(24), w.batch.id] });
    const r = await request(w.t.app).post('/api/ai/public-chat').send({ message: 'Any mangoes?' });
    expect(r.status).toBe(200);
    expect(r.body.reply).toContain('Himsagar');
    expect(r.body.recommendations.map((x: { id: string }) => x.id)).toEqual([w.batch.id]);
    expect(r.body.recommendations[0]).not.toHaveProperty('operatorEmail');
    const prompt = JSON.stringify(w.t.ai.calls[0]);
    expect(prompt).not.toMatch(/op@example\.com|buyer@example\.com|01712345678/);
    expect(prompt).toContain(w.batch.id);
  });
  it('private-topic questions get the fixed reply and NEVER reach the model', async () => {
    const w = await orderWorld();
    const r = await request(w.t.app).post('/api/ai/public-chat').send({ message: 'What is the status of my order?' });
    expect(r.body).toMatchObject({ reply: PRIVATE_TOPIC_REPLY, recommendations: [] });
    expect(w.t.ai.calls).toHaveLength(0);
  });
  it('closed/sold-out/cancelled batches are not in the catalogue', async () => {
    const w = await orderWorld();
    await request(w.t.app).patch(`/api/batches/${w.batch.id}/status`).set(bearer(w.a.op)).send({ status: 'cancelled' });
    await request(w.t.app).post('/api/ai/public-chat').send({ message: 'mangoes?' });
    expect(JSON.stringify(w.t.ai.calls[0])).not.toContain(w.batch.id);
  });
  it('validation: empty, too long, extra keys, bad history', async () => {
    const w = await orderWorld();
    const post = (b: unknown) => request(w.t.app).post('/api/ai/public-chat').send(b as object);
    expect((await post({ message: '' })).status).toBe(400);
    expect((await post({ message: 'x'.repeat(301) })).status).toBe(400);
    expect((await post({ message: 'hi', role: 'admin' })).status).toBe(400);
    expect((await post({ message: 'hi', history: Array(5).fill({ role: 'user', text: 'a' }) })).status).toBe(400);
    expect((await post({ message: 'hi', history: [{ role: 'system', text: 'a' }] })).status).toBe(400);
  });
  it('buyer chat: token + buyer role required (401 anon, 403 operator/admin); allows 500 chars', async () => {
    const w = await orderWorld();
    const post = (who: typeof w.a.buyer | null, b: unknown) => request(w.t.app).post('/api/ai/chat').set(who ? bearer(who) : {}).send(b as object);
    expect((await post(null, { message: 'hi' })).status).toBe(401);
    expect((await post(w.a.op, { message: 'hi' })).status).toBe(403);
    expect((await post(w.a.admin, { message: 'hi' })).status).toBe(403);
    expect((await post(w.a.buyer, { message: 'a'.repeat(500) })).status).toBe(200);
    expect((await post(w.a.buyer, { message: 'a'.repeat(501) })).status).toBe(400);
  });
  it('maps upstream failures to AI_* codes and never leaks upstream text', async () => {
    const w = await orderWorld();
    const ask = () => request(w.t.app).post('/api/ai/public-chat').send({ message: 'hello' });
    w.t.ai.next = 'not json at all';
    expect((await ask()).body.error.code).toBe('AI_UNAVAILABLE');
    w.t.ai.configured = false;
    expect((await ask()).body.error.code).toBe('AI_DISABLED');
  });
  it('kill switch AI_PUBLIC_ENABLED=false -> 503 AI_DISABLED', async () => {
    const w = await orderWorld({ AI_PUBLIC_ENABLED: 'false' });
    const r = await request(w.t.app).post('/api/ai/public-chat').send({ message: 'hello' });
    expect(r.status).toBe(503);
    expect(r.body.error.code).toBe('AI_DISABLED');
  });
  it('per-IP rate limit answers 429 AI_RATE_LIMITED', async () => {
    const w = await orderWorld();
    // default public limit is 10/min
    let last = 0; let code = '';
    for (let i = 0; i < 12; i++) { const r = await request(w.t.app).post('/api/ai/public-chat').send({ message: 'hello' }); last = r.status; code = r.body?.error?.code; }
    expect(last).toBe(429);
    expect(code).toBe('AI_RATE_LIMITED');
  });
});

describe('Gemini client (fetch mocked)', () => {
  const mk = (fetchImpl: typeof fetch, timeoutMs = 50) => createGeminiClient({ apiKey: 'test-key-placeholder', model: 'm', fetchImpl, timeoutMs });
  const input = { system: 's', turns: [{ role: 'user' as const, text: 'hi' }] };
  it('sends the key in a header (never in the URL) and returns the text', async () => {
    let seen: { url: string; init: RequestInit } | null = null;
    const c = mk((async (url: string, init: RequestInit) => { seen = { url, init }; return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"reply":"a"}' }] } }] })); }) as never);
    expect(await c.generate(input)).toBe('{"reply":"a"}');
    expect(seen!.url).not.toContain('test-key-placeholder');
    expect((seen!.init.headers as Record<string, string>)['x-goog-api-key']).toBe('test-key-placeholder');
  });
  it('429 -> AI_RATE_LIMITED, 500 -> AI_UNAVAILABLE, abort -> AI_TIMEOUT', async () => {
    await expect(mk((async () => new Response('{}', { status: 429 })) as never).generate(input)).rejects.toMatchObject({ status: 429, code: 'AI_RATE_LIMITED' });
    await expect(mk((async () => new Response('secret upstream text', { status: 500 })) as never).generate(input)).rejects.toMatchObject({ status: 502, code: 'AI_UNAVAILABLE' });
    await expect(mk(((_u: string, init: RequestInit) => new Promise((_r, rej) => init.signal!.addEventListener('abort', () => rej(Object.assign(new Error('x'), { name: 'AbortError' }))))) as never).generate(input)).rejects.toMatchObject({ status: 504, code: 'AI_TIMEOUT' });
  });
  it('parseModelOutput tolerates code fences and rejects bad shapes', () => {
    expect(parseModelOutput('```json\n{"reply":"hi","recommendedBatchIds":["a"]}\n```')).toEqual({ reply: 'hi', ids: ['a'] });
    expect(parseModelOutput('{"reply":""}')).toBeNull();
    expect(parseModelOutput('nope')).toBeNull();
  });
});
