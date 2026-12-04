// Vitest configuration for the web client unit and property tests. Run through pnpm test in apps/web.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    css: { include: [/\.css/] },
    environment: 'node',
  },
});
