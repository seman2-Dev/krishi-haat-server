import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    // Integration tests need a real MongoDB replica set (see docs/TESTING.md); they self-skip without TEST_MONGODB_URI.
    testTimeout: 20000,
  },
});
