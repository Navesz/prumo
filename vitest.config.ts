import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // The same alias as apps/web/vite.config.ts, so the code of the page can be tested.
  resolve: { alias: { '@': fileURLToPath(new URL('./apps/web/src', import.meta.url)) } },
  test: {
    environment: 'node',
    // .test.tsx is included from day one, on purpose. The Herz config sets
    // environment 'node' and includes only *.test.ts, so component tests are
    // never even COLLECTED and the whole UI runs without a net. Here the UI is
    // the product and it is where money is shown.
    include: ['apps/**/*.test.{ts,tsx}', 'packages/**/*.test.{ts,tsx}', 'scripts/**/*.test.mjs'],
    exclude: ['**/node_modules/**', '**/dist/**'],
    setupFiles: ['apps/server/tests/setup.ts'],
    testTimeout: 30_000,
    // One file at a time, because the database suites share one database and one
    // of them empties it. In parallel they fail at random: a deadlock, or a user
    // that disappears between two statements. It is set for every file, not for a
    // list of them, so the next database test cannot be left out by accident.
    // tests/exclusive-database.ts fails the run if this line is removed.
    fileParallelism: false,
  },
})
