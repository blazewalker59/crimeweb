import { defineConfig } from "vitest/config";

/**
 * Vitest config, deliberately separate from vite.config.ts: that file loads
 * @cloudflare/vite-plugin, which sets `resolve.external` for the SSR
 * environment and breaks Vitest's module resolution.
 *
 * Unit examples and tear properties (`propTest`). Model tests are
 * `*.tear.ts` and run under `tear test` (`bun run test:model`), so this glob
 * never picks them up.
 */
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    environment: "node",
    include: ["src/__tests__/**/*.test.{ts,tsx}"],
    // Integration tests need a real D1 binding and run under workerd via
    // vitest.integration.config.ts (`bun run test:integration`). They would
    // fail here, where there is no binding and no Worker runtime.
    exclude: ["node_modules", ".output", "dist", "src/__tests__/integration/**"],
  },
});
