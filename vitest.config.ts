import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: { obsidian: new URL('./plugin/obsidian-stub.ts', import.meta.url).pathname },
  },
  test: {
    include: ['core/**/*.test.ts', 'web/**/*.test.ts', 'cli/**/*.test.ts', 'plugin/**/*.test.ts'],
    environment: 'node',
  },
});
