import { defineConfig } from 'vitest/config';

// Integration tests share one real PostgreSQL test database: run files one at a time.
export default defineConfig({
  test: {
    globals: true,
    include: ['test/**/*.int-spec.ts'],
    fileParallelism: false,
    globalSetup: ['test/support/global-setup.ts'],
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
