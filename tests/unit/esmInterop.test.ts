import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Regression for F-1: mongoose is CommonJS, so `models` is NOT a valid named ESM export when run as plain Node ESM.
function walk(d: string): string[] {
  return readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : p.endsWith('.ts') ? [p] : []; });
}
describe('mongoose ESM named-import safety (F-1)', () => {
  it('no source file named-imports "models" from mongoose', () => {
    const offenders = walk('src').filter((f) => /import\s*\{[^}]*\bmodels\b[^}]*\}\s*from\s*'mongoose'/.test(readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });
});
