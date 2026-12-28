import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // Prevent mocked globals/storage and module caches leaking between files.
    isolate: true,
    // Avoid oversubscribing small CI runners during concurrent module imports.
    maxWorkers: 3,
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['./src/test/setup.ts'],
  },
});
