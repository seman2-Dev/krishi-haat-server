import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { sniffImage } from '../../src/modules/upload/upload.js';
import { bearer } from '../support/actors.js';
import { setStored } from '../support/authFlow.js';
import { orderWorld } from '../support/orderFixtures.js';

const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100)]);
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(50)]);

describe('POST /api/uploads/image (ImgBB MOCKED)', () => {
  it('accepts a real jpeg/png by magic bytes and returns the https url', async () => {
    const w = await orderWorld();
    for (const [buf, name] of [[jpeg, 'a.jpg'], [png, 'a.png']] as const) {
      const r = await request(w.t.app).post('/api/uploads/image').set(bearer(w.a.op)).attach('file', buf, name);
      expect(r.status).toBe(201);
      expect(r.body.url).toMatch(/^https:\/\//);
    }
    expect(w.t.imageHost.uploads).toBe(2);
  });
  it('rejects a non-image renamed .jpg, missing file, oversize (413), anonymous (401); 503 when unconfigured', async () => {
    const w = await orderWorld();
    const up = (b?: Buffer, n = 'x.jpg', who: typeof w.a.op | null = w.a.op) => { const q = request(w.t.app).post('/api/uploads/image').set(who ? bearer(who) : {}); return b ? q.attach('file', b, n) : q; };
    expect((await up(Buffer.from('<script>alert(1)</script>'))).status).toBe(400);
    expect((await up()).status).toBe(400);
    expect((await up(Buffer.concat([jpeg, Buffer.alloc(2 * 1024 * 1024)]))).status).toBe(413);
    expect((await up(jpeg, 'x.jpg', null)).status).toBe(401);
    expect(w.t.imageHost.uploads).toBe(0);
    w.t.imageHost.configured = false;
    expect((await up(jpeg)).body.error.code).toBe('UPLOAD_NOT_CONFIGURED');
  });
  it('sniffImage recognises webp and rejects short/garbage buffers', () => {
    const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP')]);
    expect(sniffImage(webp)).toBe('webp');
    expect(sniffImage(Buffer.alloc(2))).toBeNull();
    expect(sniffImage(Buffer.from('GIF89a......'))).toBeNull();
  });
});

describe('F-3 profile completion (Google-style account without phone/district)', () => {
  it('/users/me reports missing fields; PATCH /users/me completes them; role/isVerified stay untouchable', async () => {
    const w = await orderWorld();
    setStored(w.t, 'buyer@example.com', { phone: null, district: null });
    const me = await request(w.t.app).get('/api/users/me').set(bearer(w.a.buyer));
    expect(me.body.user).toMatchObject({ profileComplete: false, missingProfileFields: ['phone', 'district'] });
    const bad = await request(w.t.app).patch('/api/users/me').set(bearer(w.a.buyer)).send({ role: 'admin', phone: '01712345678' });
    expect(bad.status).toBe(400);
    const ok = await request(w.t.app).patch('/api/users/me').set(bearer(w.a.buyer)).send({ phone: '01912345678', district: 'Sylhet' });
    expect(ok.status).toBe(200);
    expect(ok.body.user).toMatchObject({ role: 'user', profileComplete: true, missingProfileFields: [], phone: '01912345678', district: 'Sylhet' });
    expect((await request(w.t.app).patch('/api/users/me').send({ phone: '01912345678' })).status).toBe(401);
  });
});

describe('F-2 harvest date contract', () => {
  it('input is YYYY-MM-DD; response carries harvestDate (ISO instant = Dhaka midnight) AND harvestDay (YYYY-MM-DD, Asia/Dhaka)', async () => {
    const w = await orderWorld();
    const r = await request(w.t.app).get(`/api/batches/${w.batch.id}`);
    expect(r.body.batch.harvestDate).toBe('2027-01-09T18:00:00.000Z');
    expect(r.body.batch.harvestDay).toBe('2027-01-10');
  });
});
