// SPDX-License-Identifier: Apache-2.0
/**
 * The Service Worker an offline build ships beside its HTML (sw.js), and the web app manifest that lets the
 * page be installed. The build tool (tools/single-html.mjs with offline) writes both; offline-shell registers
 * the worker from the page.
 *
 * The worker keeps the app's own files (the HTML, the web app manifest, and any others listed) in a cache named
 * for the build and for the worker's scope ("<prefix>-<version> <scope>"), so the page opens without a network.
 * Several apps can be served from one site (each folder with its own sw.js): each worker only deletes its own
 * older caches, never another app's. It answers them network first, so an online visit always
 * gets the newest build and refreshes the cache, and falls back to the cache offline. A navigation it cannot
 * fetch gets the app's HTML. Every other request (asset downloads, APIs, other sites) passes through untouched.
 * A new build installs beside the old one and waits; the page activates it with a "skip-waiting" message
 * (offline-shell applyUpdate), and then the old build's cache is deleted.
 */

export type ShellWorkerOptions = {
  /** Changes with every build (the build tool uses a hash of the files), so each build gets its own cache. */
  version: string;
  /** The files to keep, relative to the worker; the first is the app's HTML. */
  files: string[];
  /**
   * Cache names are "<prefix>-<version> <scope>"; on activation, caches with this prefix, this scope, and another
   * version are deleted. Caches of builds before the scope was in the name ("<prefix>-<version>") are deleted only
   * when they hold this app's HTML.
   */
  cachePrefix?: string;
};

type Ev = { waitUntil(p: Promise<unknown>): void };
type FetchEv = { request: Request; respondWith(r: Promise<Response>): void };
type Scope = {
  addEventListener(type: string, listener: (event: never) => void): void;
  skipWaiting(): Promise<void>;
  clients: { claim(): Promise<void> };
  registration: { scope: string };
  location: { origin: string };
  caches: CacheStorage;
  fetch: typeof fetch;
};

/** The worker itself. It runs in the Service Worker global scope; it is turned into source text, so it uses only its arguments. */
function shellWorker(self: Scope, version: string, prefix: string, files: string[]): void {
  const scope = self.registration.scope;
  const cacheName = `${prefix}-${version} ${scope}`;
  const urls = () => files.map((f) => new URL(f, scope).href);
  /** An older build of this app: same prefix and scope, or an unscoped name from before scopes that holds our HTML. */
  const older = async (key: string): Promise<boolean> => {
    if (key === cacheName || !key.startsWith(`${prefix}-`)) return false;
    if (key.endsWith(` ${scope}`)) return !key.slice(prefix.length + 1, -scope.length - 1).includes(" ");
    if (key.includes(" ")) return false;
    return (await (await self.caches.open(key)).match(urls()[0] as string)) !== undefined;
  };
  self.addEventListener("install", (event: Ev) => {
    event.waitUntil(self.caches.open(cacheName).then((cache) => cache.addAll(urls())));
  });
  self.addEventListener("activate", (event: Ev) => {
    event.waitUntil(
      self.caches
        .keys()
        .then((keys) => Promise.all(keys.map(async (k) => (await older(k)) && self.caches.delete(k))))
        .then(() => self.clients.claim()),
    );
  });
  self.addEventListener("message", (event: { data?: { type?: string } }) => {
    if (event.data?.type === "skip-waiting") void self.skipWaiting();
  });
  self.addEventListener("fetch", (event: FetchEv) => {
    const request = event.request;
    if (request.method !== "GET") return;
    const url = new URL(request.url);
    url.hash = "";
    url.search = "";
    const navigate = request.mode === "navigate";
    const ours = urls().includes(url.href);
    if (url.origin !== self.location.origin || (!navigate && !ours)) return;
    event.respondWith(
      self
        .fetch(request)
        .then((response) => {
          if (response.ok && ours) {
            const copy = response.clone();
            void self.caches.open(cacheName).then((cache) => cache.put(url.href, copy));
          }
          return response;
        })
        .catch(() =>
          self.caches
            .open(cacheName)
            .then((cache) => cache.match(ours ? url.href : (urls()[0] as string)))
            .then((hit) => hit ?? Response.error()),
        ),
    );
  });
}

/** The source text of sw.js for these options. */
export function serviceWorkerSource({ version, files, cachePrefix = "prefab-shell" }: ShellWorkerOptions): string {
  if (!version) throw new Error("serviceWorkerSource needs a version");
  if (files.length === 0) throw new Error("serviceWorkerSource needs at least the app's HTML in files");
  if (/\s/.test(version) || /\s/.test(cachePrefix)) throw new Error("serviceWorkerSource: version and cachePrefix cannot contain spaces");
  return `"use strict";\n(${shellWorker.toString()})(self, ${JSON.stringify(version)}, ${JSON.stringify(cachePrefix)}, ${JSON.stringify(files)});\n`;
}

export type WebManifestOptions = {
  name: string;
  shortName?: string;
  /** The page that opens; relative to the manifest. */
  startURL: string;
  display?: "standalone" | "fullscreen" | "minimal-ui" | "browser";
  themeColor?: string;
  backgroundColor?: string;
  icons?: { src: string; sizes: string; type?: string }[];
};

/** The web app manifest (JSON text) that lets the page be installed as an app. */
export function webManifestSource({ name, shortName, startURL, display = "standalone", themeColor, backgroundColor, icons = [] }: WebManifestOptions): string {
  return `${JSON.stringify(
    {
      name,
      short_name: shortName ?? name,
      start_url: startURL,
      scope: "./",
      display,
      ...(themeColor ? { theme_color: themeColor } : {}),
      ...(backgroundColor ? { background_color: backgroundColor } : {}),
      icons,
    },
    null,
    2,
  )}\n`;
}
