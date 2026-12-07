// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { privateNoStore } from "@/lib/headers";

/**
 * public/sw.js, run against fake Cache Storage and fetch: it must never keep
 * a signed-in page or a server-function response, must drop the old
 * worker's caches on activate, and must purge everything when asked.
 */

type Listener = (event: Record<string, unknown>) => void;

function loadWorker(network: (req: Request) => Promise<Response>) {
  const listeners = new Map<string, Listener>();
  const stores = new Map<string, Map<string, Response>>();
  const caches = {
    open: (name: string) => {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = stores.get(name)!;
      return Promise.resolve({
        put: (req: Request, res: Response) => Promise.resolve(void store.set(req.url, res)),
        addAll: (urls: Array<string>) =>
          Promise.resolve(
            void urls.forEach((u) => store.set(`https://cw.test${u}`, new Response("x"))),
          ),
      });
    },
    match: (req: Request) => {
      for (const s of stores.values()) if (s.has(req.url)) return Promise.resolve(s.get(req.url));
      return Promise.resolve(undefined);
    },
    keys: () => Promise.resolve([...stores.keys()]),
    delete: (name: string) => Promise.resolve(stores.delete(name)),
  };
  const self = {
    location: { origin: "https://cw.test" },
    addEventListener: (type: string, fn: Listener) => listeners.set(type, fn),
    skipWaiting: () => undefined,
    clients: { claim: () => Promise.resolve() },
  };
  const fetchCalls: Array<string> = [];
  const fetchFn = (req: Request) => {
    fetchCalls.push(req.url);
    return network(req);
  };
  new Function("self", "caches", "fetch", readFileSync("public/sw.js", "utf8"))(
    self,
    caches,
    fetchFn,
  );

  async function dispatch(type: string, extra: Record<string, unknown> = {}) {
    const pending: Array<Promise<unknown>> = [];
    let responded: Promise<Response> | undefined;
    listeners.get(type)!({
      ...extra,
      waitUntil: (p: Promise<unknown>) => pending.push(p),
      respondWith: (p: Promise<Response>) => (responded = p),
    });
    await Promise.all(pending);
    return responded;
  }
  // Request.mode is read-only in Node; a stand-in with the fields sw.js reads.
  const request = (path: string, mode = "cors") =>
    ({ url: `https://cw.test${path}`, method: "GET", mode }) as unknown as Request;
  return { dispatch, stores, request, fetchCalls };
}

const ok = () => Promise.resolve(new Response("<html>signed in</html>", { status: 200 }));

describe("the service worker", () => {
  it("never caches a page: navigations go to the network every time", async () => {
    const sw = loadWorker(ok);
    await sw.dispatch("install");
    const res = await sw.dispatch("fetch", { request: sw.request("/stories/case_1", "navigate") });
    expect(await res!.text()).toContain("signed in");
    const cached = [...sw.stores.values()].flatMap((s) => [...s.keys()]);
    expect(cached.some((u) => u.includes("/stories"))).toBe(false);
    expect(cached).not.toContain("https://cw.test/");
  });

  it("offline, shows a page with nothing of anyone's on it", async () => {
    const sw = loadWorker(() => Promise.reject(new Error("offline")));
    const res = await sw.dispatch("fetch", { request: sw.request("/", "navigate") });
    expect(res!.status).toBe(503);
    expect(await res!.text()).toContain("You're offline");
  });

  it("leaves server functions and everything dynamic alone", async () => {
    const sw = loadWorker(ok);
    expect(
      await sw.dispatch("fetch", { request: sw.request("/_serverFn/abc?x=1") }),
    ).toBeUndefined();
    expect(
      await sw.dispatch("fetch", { request: sw.request("/api/auth/get-session") }),
    ).toBeUndefined();
  });

  it("caches hashed build assets", async () => {
    const sw = loadWorker(() => Promise.resolve(new Response("js")));
    await sw.dispatch("fetch", { request: sw.request("/assets/main-abc123.js") });
    await new Promise((r) => setTimeout(r, 0));
    expect(sw.stores.get("crimeweb-static-v3")!.has("https://cw.test/assets/main-abc123.js")).toBe(
      true,
    );
  });

  it("drops the old worker's caches when it activates", async () => {
    const sw = loadWorker(ok);
    sw.stores.set("crimeweb-v2", new Map([["https://cw.test/stories/x", new Response("old")]]));
    await sw.dispatch("install");
    await sw.dispatch("activate");
    expect([...sw.stores.keys()]).toEqual(["crimeweb-static-v3"]);
  });

  it("purges every cache when sign-out asks", async () => {
    const sw = loadWorker(ok);
    await sw.dispatch("install");
    await sw.dispatch("message", { data: { type: "purge" }, ports: [] });
    expect(sw.stores.size).toBe(0);
  });
});

describe("privateNoStore", () => {
  const res = (headers: Record<string, string> = {}) => new Response("x", { headers });
  const req = (path: string) => new Request(`https://cw.test${path}`);

  it("marks pages and server functions private, no-store", () => {
    for (const path of ["/", "/stories/case_1", "/_serverFn/abc", "/api/auth/get-session"])
      expect(privateNoStore(req(path), res()).headers.get("Cache-Control")).toBe(
        "private, no-store",
      );
  });
  it("leaves static files and explicit caching alone", () => {
    expect(privateNoStore(req("/assets/a.js"), res()).headers.get("Cache-Control")).toBeNull();
    expect(privateNoStore(req("/favicon.svg"), res()).headers.get("Cache-Control")).toBeNull();
    expect(
      privateNoStore(req("/"), res({ "Cache-Control": "max-age=60" })).headers.get("Cache-Control"),
    ).toBe("max-age=60");
  });
});
