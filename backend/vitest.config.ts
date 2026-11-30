import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

/**
 * Vitest + NestJS note.
 * NestJS resolves dependencies from TypeScript decorator metadata, which esbuild
 * (Vitest's default transformer) does not emit. Compiling the tests through SWC
 * restores that metadata, so the test suite exercises the same dependency
 * injection graph as the production build. Without this, every service that
 * injects ConfigService appears to receive `undefined`.
 */
export default defineConfig({
  plugins: [
    swc.vite({
      module: { type: 'es6' },
      jsc: {
        target: 'es2022',
        parser: { syntax: 'typescript', decorators: true },
        transform: { legacyDecorator: true, decoratorMetadata: true },
        keepClassNames: true,
      },
    }),
  ],
  test: {
    globals: true,
    environment: 'node',
    include: ['test/**/*.spec.ts', 'src/**/*.spec.ts'],
    setupFiles: ['test/setup-env.ts'],
    globalSetup: ['test/global-setup.ts'],
    pool: 'forks',
    /**
     * ONE TEST FILE AT A TIME, and this is a correctness requirement, not a
     * preference.
     *
     * Every e2e file here talks to the same Postgres database and starts by
     * emptying the shared tables (`resetUsers()`). When two files run at once, one
     * file's DELETE lands in the middle of the other file's fixture: users vanish
     * between a create and a login, riders disappear between an approval and a
     * document upload. The symptoms are a wall of P2002 (duplicate riderCode),
     * P2003/P2025 (foreign key, record not found), deadlocks, and a suite that
     * fails 150 tests without a single one of them being wrong.
     *
     * This used to be expressed as `poolOptions.forks.singleFork`, which Vitest 4
     * removed — the key is now silently ignored, which is why the CI runner (four
     * cores, four forks) started failing while a two-core laptop still passed.
     * `fileParallelism` is the top-level option that replaced it, and it is
     * honoured by both Vitest 3 and 4.
     */
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
