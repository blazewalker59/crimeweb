/**
 * Narrate a few LOCAL Stories with the real model (ADR-0007), through the
 * same code the cron runs: prompt, validation, the neuron ledger, the cache.
 *
 *   bun scripts/narrate-local.ts case_dev_idaho case_dev_read
 *   bun scripts/narrate-local.ts --fixture case_dev_idaho case_dev_read
 *
 * D1 is the local one (.wrangler/state); only the AI binding is remote, so
 * this needs `wrangler login`, and each Story costs ~60–200 neurons of the
 * account's daily allocation. At most three Stories per run — it is a
 * prompt check, not a backfill.
 *
 * `--fixture` answers with the hand-written responses in
 * src/__tests__/_fixtures/narration.ts instead of calling the model — no
 * login, no neurons — and still runs the prompt, validator and cache. It is
 * how the local dev data gets narration to look at.
 */
interface BunPluginBuilder {
  module: (id: string, load: () => { exports: Record<string, unknown>; loader: "object" }) => void;
}
const { Bun } = globalThis as unknown as {
  Bun: { plugin: (p: { name: string; setup: (b: BunPluginBuilder) => void }) => void };
};

// The server modules import `cloudflare:workers` for the Worker's env; here
// the bindings come from wrangler's platform proxy instead.
Bun.plugin({
  name: "cloudflare-workers-shim",
  setup(build) {
    build.module("cloudflare:workers", () => ({ exports: { env: {} }, loader: "object" }));
  },
});

const fixture = process.argv.includes("--fixture");
const ids = process.argv.slice(2).filter((a) => a !== "--fixture");
if (ids.length === 0 || ids.length > 3) {
  console.error("Usage: bun scripts/narrate-local.ts <case id> [<case id> <case id>]");
  process.exit(2);
}

const { getPlatformProxy } = await import("wrangler");
const { drizzle } = await import("drizzle-orm/d1");
const schema = await import("../src/db/schema");
const { aiNarrator, narrateStories, narrationRow, requestRegeneration } =
  await import("../src/server/ingest/narrate");

const { LOCAL_FIXTURES, asWorkersAi } = await import("../src/__tests__/_fixtures/narration");

const proxy = await getPlatformProxy<Cloudflare.Env>({ remoteBindings: !fixture });
try {
  const d = drizzle(proxy.env.DB, { schema });
  const now = new Date();
  for (const caseId of ids) {
    await requestRegeneration(d, caseId, now);
    const report = await narrateStories({
      d,
      now,
      caseId,
      maxCalls: 1,
      narrator: fixture
        ? () => {
            const body = LOCAL_FIXTURES[caseId];
            if (!body) throw new Error(`no fixture for ${caseId}`);
            return Promise.resolve(asWorkersAi(body));
          }
        : aiNarrator(proxy.env.AI),
    });
    const row = await narrationRow(d, caseId);
    console.log(`\n── ${caseId}: ${JSON.stringify(report)}`);
    console.log(
      JSON.stringify(
        { draft: row?.draft, rejected: row?.rejected, error: row?.lastError },
        null,
        2,
      ),
    );
  }
} finally {
  await proxy.dispose();
}
export {};
