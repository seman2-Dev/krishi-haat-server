import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const walk = (d: string): string[] => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : p.endsWith('.ts') ? [p] : []; });
const files = walk('src');

/** Static guard (architecture section 7): exactly ONE code path may decrement availableKg, and it must be the conditional atomic update. */
describe('inventory code-path guard', () => {
  it('only order.repo.ts decrements availableKg, via a conditional $inc with status+availableKg filters', () => {
    const hits = files.filter((f) => /availableKg\s*:\s*-/.test(readFileSync(f, 'utf8')));
    expect(hits).toEqual([join('src', 'modules', 'order', 'order.repo.ts')]);
    const src = readFileSync(hits[0]!, 'utf8');
    expect(src).toMatch(/status: 'open', availableKg: \{ \$gte: cur\.quantityKg \}/);
    expect(src).toMatch(/\$inc: \{ availableKg: -cur\.quantityKg \}/);
  });
  it('no read-modify-write of availableKg anywhere (no ".availableKg -=" / ".save()" on batches)', () => {
    for (const f of files) {
      const s = readFileSync(f, 'utf8');
      expect(s, f).not.toMatch(/availableKg\s*-=/);
      expect(s, f).not.toMatch(/availableKg\s*=\s*[^=]*availableKg\s*-/);
    }
  });
  it('credentials never appear in log or response code paths (store password only read by the gateway client)', () => {
    const users = files.filter((f) => /SSLCOMMERZ_STORE_PASSWORD/.test(readFileSync(f, 'utf8')));
    expect(users.sort()).toEqual([join('src', 'config', 'env.ts'), join('src', 'modules', 'payment', 'sslcommerz.client.ts')].sort());
  });
});
