import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { makeTestApp } from '../support/testApp.js';


const { app } = makeTestApp();

describe('GET /api/health', () => {
  it('returns ok with the standard success envelope', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
    expect(res.body.data.service).toBe('krishihaat-server');
  });

  it('sets security headers and hides x-powered-by', async () => {
    const res = await request(app).get('/api/health');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });
});

describe('CORS allow-list', () => {
  it('allows the configured origin with credentials', async () => {
    const res = await request(app).get('/api/health').set('Origin', 'http://localhost:3000');
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    expect(res.headers['access-control-allow-credentials']).toBe('true');
  });

  it('does not emit CORS headers for an unlisted origin', async () => {
    const res = await request(app).get('/api/health').set('Origin', 'https://evil.example.com');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('answers preflight for the listed origin with Authorization allowed', async () => {
    const res = await request(app)
      .options('/api/health')
      .set('Origin', 'http://localhost:3000')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'authorization,content-type');
    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-headers']).toMatch(/Authorization/i);
  });
});

describe('error handling', () => {
  it('returns the standard 404 envelope for unknown routes', async () => {
    const res = await request(app).get('/api/nope');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ success: false, error: { code: 'NOT_FOUND', message: 'Route GET /api/nope not found' } });
  });

  it('returns 400 INVALID_JSON for a malformed body', async () => {
    const res = await request(app).post('/api/health').set('Content-Type', 'application/json').send('{bad');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_JSON');
  });
});

describe('CORS headers on error responses (hosting POC P5)', () => {
  const origin = 'http://localhost:3000';
  it('404 carries CORS headers for the allowed origin', async () => {
    const res = await request(app).get('/api/nope').set('Origin', origin);
    expect(res.status).toBe(404);
    expect(res.headers['access-control-allow-origin']).toBe(origin);
  });
  it('401 carries CORS headers for the allowed origin', async () => {
    const res = await request(app).get('/api/users/me').set('Origin', origin);
    expect(res.status).toBe(401);
    expect(res.headers['access-control-allow-origin']).toBe(origin);
  });
  it('400 (malformed JSON) carries CORS headers', async () => {
    const res = await request(app).post('/api/health').set('Origin', origin).set('Content-Type', 'application/json').send('{bad');
    expect(res.status).toBe(400);
    expect(res.headers['access-control-allow-origin']).toBe(origin);
  });
  it('an unlisted origin never receives CORS headers, even on errors', async () => {
    const res = await request(app).get('/api/nope').set('Origin', 'https://evil.example.com');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
});
