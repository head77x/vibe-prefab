// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestProgram, PROBE } from "../../framework/testing.js";
import { type InstallPromptLike, OfflineShell, type PageLike, type RegistrationLike, type ServiceWorkerContainerLike, type WorkerLike } from "./index.js";
import { serviceWorkerSource, webManifestSource } from "./worker.js";

// ---- the page side: offline-shell with a fake navigator.serviceWorker ----

type Listeners = Record<string, ((event?: never) => void)[]>;
const emitter = () => {
  const on: Listeners = {};
  return { on, add: (type: string, fn: (event?: never) => void) => void (on[type] ??= []).push(fn), emit: (type: string, event?: unknown) => on[type]?.forEach((fn) => fn(event as never)) };
};

function fakeWorker(state: string): WorkerLike & { emit(): void; messages: unknown[] } {
  const e = emitter();
  const w = { state, messages: [] as unknown[], postMessage: (m: unknown) => void w.messages.push(m), addEventListener: (_: string, fn: () => void) => e.add("statechange", fn), emit: () => e.emit("statechange") };
  return w;
}

function fakeBrowser(protocol = "https:") {
  const page = emitter();
  const container = emitter();
  const reg = emitter();
  let reloads = 0;
  const registration: RegistrationLike & { updates: number } = {
    installing: fakeWorker("installing"),
    waiting: null,
    active: null,
    updates: 0,
    update: async () => void registration.updates++,
    addEventListener: (_: string, fn: () => void) => reg.add("updatefound", fn),
  };
  const sw: ServiceWorkerContainerLike & { registered: string[] } = {
    controller: null,
    registered: [],
    register: async (url) => (sw.registered.push(url), registration),
    addEventListener: (_: string, fn: () => void) => container.add("controllerchange", fn),
  };
  const window: PageLike = { location: { protocol, reload: () => void reloads++ }, addEventListener: (type, fn) => page.add(type, fn as never) };
  return { sw, window, registration, page, container, reg, reloads: () => reloads };
}

const setup = (b: ReturnType<typeof fakeBrowser>) => {
  const t = createTestProgram([{ id: "app", components: [{ key: "shell", type: OfflineShell, props: { serviceWorker: b.sw, page: b.window, onStatus: PROBE } }] }]);
  const S = { thing: "app", component: "shell" };
  const status = async () => {
    await t.request(S, "getStatus", { reply: t.replyTo("status") });
    return t.payloads("status").at(-1);
  };
  return { t, S, status };
};

test("offline-shell: registers the worker and is offline ready once it activates", async () => {
  const b = fakeBrowser();
  const { t, status } = setup(b);
  await t.program.whenIdle();
  assert.deepEqual(b.sw.registered, ["sw.js"]);
  assert.deepEqual(await status(), { supported: true, offlineReady: false, updateReady: false, installable: false });
  const first = b.registration.installing as ReturnType<typeof fakeWorker>;
  Object.assign(b.registration, { installing: null, active: first });
  first.state = "activated";
  first.emit();
  await t.program.whenIdle();
  assert.equal((await status())?.offlineReady, true);
  assert.deepEqual(t.payloads("onStatus").at(-1), { sender: "app", supported: true, offlineReady: true, updateReady: false, installable: false });
});

test("offline-shell: a newer build waits; applyUpdate switches to it and reloads the page", async () => {
  const b = fakeBrowser();
  Object.assign(b.registration, { installing: null, active: fakeWorker("activated") });
  b.sw.controller = {};
  const { t, S, status } = setup(b);
  await t.program.whenIdle();
  const next = fakeWorker("installing");
  b.registration.installing = next;
  b.reg.emit("updatefound");
  Object.assign(b.registration, { installing: null, waiting: next });
  next.state = "installed";
  next.emit();
  await t.program.whenIdle();
  assert.equal((await status())?.updateReady, true);
  await t.request(S, "applyUpdate");
  assert.deepEqual(next.messages, [{ type: "skip-waiting" }]);
  b.container.emit("controllerchange");
  assert.equal(b.reloads(), 1);
  await t.request(S, "checkForUpdate");
  assert.equal(b.registration.updates, 1);
});

test("offline-shell: install shows the browser's prompt when it offers one", async () => {
  const b = fakeBrowser();
  const { t, S, status } = setup(b);
  await t.program.whenIdle();
  await t.request(S, "install", { reply: t.replyTo("none") });
  assert.match(String(t.payloads("none")[0]?.error), /no install prompt/);
  let prompted = 0;
  const prompt: InstallPromptLike & { preventDefault(): void } = { preventDefault: () => undefined, prompt: async () => void prompted++, userChoice: Promise.resolve({ outcome: "accepted" }) };
  b.page.emit("beforeinstallprompt", prompt);
  assert.equal((await status())?.installable, true);
  await t.request(S, "install", { reply: t.replyTo("installed") });
  assert.deepEqual([prompted, t.payloads("installed")[0]], [1, { outcome: "accepted" }]);
  assert.equal((await status())?.installable, false);
});

test("offline-shell: from file:// or without Service Workers it reports why and does nothing", async () => {
  const local = fakeBrowser("file:");
  const a = setup(local);
  assert.match(String((await a.status())?.reason), /http or https/);
  assert.deepEqual(local.sw.registered, []);
  const t = createTestProgram([{ id: "app", components: [{ key: "shell", type: OfflineShell, props: { page: fakeBrowser().window } }] }]);
  await t.request({ thing: "app", component: "shell" }, "getStatus", { reply: t.replyTo("s") });
  assert.deepEqual(t.payloads("s")[0], { supported: false, reason: "This browser has no Service Workers.", offlineReady: false, updateReady: false, installable: false });
});

// ---- the worker side: sw.js run against a fake Service Worker scope ----

function fakeScope(online: { value: boolean }, served: Record<string, string>) {
  const listeners: Record<string, (event: never) => void> = {};
  const stores = new Map<string, Map<string, Response>>();
  const cacheOf = (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const m = stores.get(name) as Map<string, Response>;
    return {
      addAll: async (urls: string[]) => {
        for (const u of urls) m.set(u, new Response(served[u] ?? "", { status: 200 }));
      },
      put: async (u: string, r: Response) => void m.set(u, r),
      match: async (u: string) => m.get(u)?.clone(),
    };
  };
  let skipped = 0;
  let claimed = 0;
  const self = {
    addEventListener: (type: string, fn: (event: never) => void) => void (listeners[type] = fn),
    skipWaiting: async () => void skipped++,
    clients: { claim: async () => void claimed++ },
    registration: { scope: "https://game.test/app/" },
    location: { origin: "https://game.test" },
    caches: { open: async (n: string) => cacheOf(n), keys: async () => [...stores.keys()], delete: async (n: string) => stores.delete(n) },
    fetch: async (r: Request) => {
      if (!online.value) throw new TypeError("offline");
      return new Response(served[new URL(r.url).href.split("?")[0] as string] ?? "missing", { status: served[r.url.split("?")[0] as string] ? 200 : 404 });
    },
  };
  const wait = async (type: string, data?: unknown) => {
    let done: Promise<unknown> = Promise.resolve();
    listeners[type]?.({ waitUntil: (p: Promise<unknown>) => void (done = p), data } as never);
    await done;
  };
  const request = async (url: string, mode = "cors") => {
    let answer: Promise<Response> | undefined;
    listeners.fetch?.({ request: { url, method: "GET", mode } as Request, respondWith: (r: Promise<Response>) => void (answer = r) } as never);
    return answer ? await answer : undefined;
  };
  return { self, stores, wait, request, counts: () => ({ skipped, claimed }) };
}

const run = (source: string, self: unknown) => new Function("self", "Response", "URL", source)(self, Response, URL);

test("sw.js: caches the app's files, answers them offline, and leaves everything else alone", async () => {
  const online = { value: true };
  const served = { "https://game.test/app/game.html": "<html>v1</html>", "https://game.test/app/game.webmanifest": "{}" };
  const scope = fakeScope(online, served);
  run(serviceWorkerSource({ version: "v1", files: ["game.html", "game.webmanifest"] }), scope.self);
  await scope.wait("install");
  await scope.stores.set("prefab-shell-v0 https://game.test/app/", new Map());
  await scope.wait("activate");
  assert.deepEqual([...scope.stores.keys()], ["prefab-shell-v1 https://game.test/app/"], "the old build's cache is deleted");
  assert.equal(scope.counts().claimed, 1);
  assert.equal(await (await scope.request("https://game.test/app/game.html?x=1"))?.text(), "<html>v1</html>");
  online.value = false;
  assert.equal(await (await scope.request("https://game.test/app/game.html"))?.text(), "<html>v1</html>", "offline from the cache");
  assert.equal(await (await scope.request("https://game.test/app/", "navigate"))?.text(), "<html>v1</html>", "a navigation offline gets the app");
  assert.equal(await scope.request("https://game.test/app/assets/pak1.bin"), undefined, "asset downloads pass through");
  assert.equal(await scope.request("https://cdn.test/game.html"), undefined, "other sites pass through");
  await scope.wait("message", { type: "skip-waiting" });
  assert.equal(scope.counts().skipped, 1);
});

test("sw.js: apps in other folders of the same site keep their caches; an unscoped old cache goes only if it is ours", async () => {
  const online = { value: true };
  const served = { "https://game.test/app/game.html": "<html>v2</html>" };
  const scope = fakeScope(online, served);
  const keep = (name: string, url: string) => scope.stores.set(name, new Map([[url, new Response("other")]]));
  keep("prefab-shell-a1 https://game.test/notes/", "https://game.test/notes/notes.html");
  keep("prefab-shell-a2 https://game.test/app/sub/", "https://game.test/app/sub/x.html");
  keep("prefab-shell-0123456789abcdef", "https://game.test/notes/notes.html");
  keep("prefab-shell-fedcba9876543210", "https://game.test/app/game.html");
  keep("someone-else", "https://game.test/app/game.html");
  run(serviceWorkerSource({ version: "v2", files: ["game.html"] }), scope.self);
  await scope.wait("install");
  await scope.wait("activate");
  assert.deepEqual([...scope.stores.keys()].sort(), [
    "prefab-shell-0123456789abcdef",
    "prefab-shell-a1 https://game.test/notes/",
    "prefab-shell-a2 https://game.test/app/sub/",
    "prefab-shell-v2 https://game.test/app/",
    "someone-else",
  ]);
  online.value = false;
  assert.equal(await (await scope.request("https://game.test/app/game.html"))?.text(), "<html>v2</html>");
});

test("sw.js and the web app manifest: options are checked and written out", () => {
  assert.throws(() => serviceWorkerSource({ version: "", files: ["a.html"] }), /version/);
  assert.throws(() => serviceWorkerSource({ version: "1 2", files: ["a.html"] }), /spaces/);
  assert.throws(() => serviceWorkerSource({ version: "1", files: [] }), /HTML/);
  assert.deepEqual(JSON.parse(webManifestSource({ name: "Space Game", startURL: "game.html", themeColor: "#000000" })), {
    name: "Space Game",
    short_name: "Space Game",
    start_url: "game.html",
    scope: "./",
    display: "standalone",
    theme_color: "#000000",
    icons: [],
  });
});
