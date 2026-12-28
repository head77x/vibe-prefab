// SPDX-License-Identifier: Apache-2.0
import { type Address, Component, type Payload, type Reply } from "../../framework/component.js";
import { fire, type Handler } from "../../interfaces/ui.js";
import { Sha256 } from "./sha256.js";

/** One resource in an asset manifest. url is absolute, or relative to the manifest's baseURL (or the manifest file). */
export type AssetEntry = { id: string; url: string; size?: number; hash?: string; type?: string };

/**
 * The list of an app's resources, kept as a separate JSON file next to the app (the executable HTML holds
 * no resources). version changes whenever any resource changes; size and hash let a later download check
 * what it got and skip what has not changed.
 */
export type AssetManifest = { version: string; baseURL?: string; assets: AssetEntry[] };

/** A reference to an asset inside a URL property: "asset:<id>". */
export const ASSET_SCHEME = "asset:";

/** The id in an "asset:<id>" reference, or undefined when the text is an ordinary URL. */
export function assetId(ref: unknown): string | undefined {
  return typeof ref === "string" && ref.startsWith(ASSET_SCHEME) && ref.length > ASSET_SCHEME.length ? ref.slice(ASSET_SCHEME.length) : undefined;
}

/**
 * For a component with a URL property that may hold an "asset:<id>" reference (a texture, a clip, an image).
 * url(ref) answers the URL to use now: a plain URL is itself; an asset reference is asked of the asset
 * library once, and answers "" until the library's answer comes back to the component's action (onAsset by
 * default), which passes it to answer(). answer() is true when it learned something new, so the component
 * knows to redraw or re-register.
 */
export function assetUrls(send: (to: Address, action: string, payload: Payload) => void, assets: () => Address | null, replyTo: (action: string) => Reply, action = "onAsset") {
  const known = new Map<string, string>();
  const asked = new Set<string>();
  return {
    url(ref: string): string {
      if (assetId(ref) === undefined) return ref;
      const hit = known.get(ref);
      if (hit !== undefined) return hit;
      const to = assets();
      if (to && !asked.has(ref)) {
        asked.add(ref);
        send(to, "resolve", { refs: [ref], reply: replyTo(action) });
      }
      return "";
    },
    answer({ urls }: { urls?: Record<string, string> }): boolean {
      let learned = false;
      for (const [ref, url] of Object.entries(urls ?? {})) {
        if (assetId(ref) === undefined || known.get(ref) === url) continue;
        known.set(ref, url);
        learned = true;
      }
      return learned;
    },
  };
}

/** The form of a manifest hash: SHA-256 of the file as hex. */
const HASH = /^sha256-[0-9a-f]{64}$/i;

/**
 * The storage key that holds the downloaded copy of an asset ("asset." + the id with every character other
 * than A-Z, a-z, 0-9 and "-" written as _ and two hex digits per UTF-8 byte). Its record is that key + ".meta".
 */
export function assetStorageKey(id: string): string {
  let out = "asset.";
  for (const byte of new TextEncoder().encode(id)) {
    const c = String.fromCharCode(byte);
    out += byte < 128 && /[A-Za-z0-9-]/.test(c) ? c : `_${byte.toString(16).padStart(2, "0")}`;
  }
  return out;
}

/** The storage key of the manifest saved by the last download, for starting without a network. */
export const SAVED_MANIFEST_KEY = "asset-manifest";

/** The asset id a storage key was made from (assetStorageKey turned back). */
export function assetIdOfKey(key: string): string {
  const text = key.slice("asset.".length);
  const bytes: number[] = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "_") {
      bytes.push(Number.parseInt(text.slice(i + 1, i + 3), 16));
      i += 2;
    } else bytes.push(text.charCodeAt(i));
  }
  return new TextDecoder().decode(new Uint8Array(bytes));
}

/**
 * What is kept beside a copy: where it came from, and whether it finished and checked out. imported: the user's
 * own file that the manifest does not list; its hash is the one it had when it was imported.
 */
type CopyRecord = { url: string; size: number | null; hash: string | null; complete: boolean; imported?: boolean };

/** Why a download or an import stopped, for a program that tells its user what to do about it. */
export type AssetFailure = "cancelled" | "space" | "network" | "server" | "damaged" | "storage";

/** A file to import: the user's own copy of an asset. id says which one; without it the file's name does. */
export type AssetImport = { name: string; file: Blob; id?: string };
/** A saved copy. listed: the manifest has this asset; imported: it came from the user's own file and is not listed. */
export type SavedAsset = { id: string; size: number; hash: string | null; complete: boolean; listed: boolean; imported: boolean };

class AssetProblem extends Error {
  constructor(
    readonly reason: AssetFailure,
    message: string,
  ) {
    super(message);
  }
}

const failed = (failure: unknown): { error: string; reason: AssetFailure } => ({
  error: failure instanceof Error ? failure.message : String(failure),
  reason: failure instanceof AssetProblem ? failure.reason : "storage",
});

/** The last part of a URL's path, or of a file path, in lower case. */
const baseName = (path: string): string => {
  const name = (path.split(/[?#]/)[0] ?? "").split(/[\\/]/).pop() ?? "";
  try {
    return decodeURIComponent(name).toLowerCase();
  } catch {
    return name.toLowerCase();
  }
};

/** What is wrong with a manifest, or undefined when it is valid. */
export function manifestError(value: unknown): string | undefined {
  const m = value as Partial<AssetManifest> | null;
  if (!m || typeof m !== "object") return "manifest must be an object";
  if (typeof m.version !== "string" || !m.version) return "manifest version must be a non-empty string";
  if (m.baseURL !== undefined && typeof m.baseURL !== "string") return "manifest baseURL must be a string";
  if (!Array.isArray(m.assets)) return "manifest assets must be an array";
  const seen = new Set<string>();
  for (const [i, a] of m.assets.entries()) {
    if (!a || typeof a !== "object" || typeof a.id !== "string" || !a.id) return `asset ${i} needs a non-empty id`;
    if (seen.has(a.id)) return `asset id "${a.id}" appears twice`;
    seen.add(a.id);
    if (typeof a.url !== "string" || !a.url) return `asset "${a.id}" needs a non-empty url`;
    if (a.size !== undefined && (typeof a.size !== "number" || a.size < 0)) return `asset "${a.id}" size must be a number of bytes`;
    if (a.hash !== undefined && (typeof a.hash !== "string" || !HASH.test(a.hash))) return `asset "${a.id}" hash must be "sha256-" and 64 hex digits`;
  }
  return undefined;
}

/** The URL to fetch an entry from: its url resolved against the manifest's baseURL, then the manifest's own URL. */
function absolute(url: string, manifest: AssetManifest, manifestURL: string): string {
  try {
    const base = manifest.baseURL ? new URL(manifest.baseURL, manifestURL || undefined).href : manifestURL || undefined;
    return new URL(url, base).href;
  } catch {
    return url;
  }
}

/**
 * An app's resources by id. It reads an asset manifest (a separate JSON file, or given inline) and answers
 * the URL to use for each id, so the rest of the program names resources as "asset:<id>" and never needs to
 * know where they live. Requests that arrive before the manifest has loaded wait for it.
 *
 * An asset resolves to its remote URL, or, when storage holds a finished copy made from the same manifest
 * entry (same url, size, and hash), to a blob: URL that reads that copy from local storage. So an app works
 * from the network as it is, and once the user has downloaded its assets it reads them from disk; a file whose
 * entry changed in a newer manifest goes back to its remote URL until it is downloaded again. A download also
 * saves the manifest, so a page that opens without a network still finds its assets.
 *
 * download saves copies of the assets into a storage component (storage-opfs over https, storage-indexeddb
 * from file://): it asks the storage to keep its data, checks there is room, fetches each file in ranges of
 * chunkSize bytes, appends them, reports progress, picks up an interrupted file where it stopped, and checks
 * each finished file's size and SHA-256 against the manifest. Files already saved and unchanged are skipped.
 * importFiles saves the user's own copies of assets the same way instead of fetching them, saved lists every
 * copy there is, and blobs answers copies as Blobs that read from disk, for code that reads files itself.
 *
 * @tags assets, resources
 */
export class AssetLibrary extends Component {
  /** Where the manifest JSON is; loaded at start through the http component. "" means use manifest. */
  manifestURL = "";
  /** The manifest itself, when it is not loaded from manifestURL. */
  manifest: AssetManifest | null = null;
  /** The http component that loads manifestURL (http-fetch for the network, http-memory offline). */
  http: Address = { component: "http" };
  /** Sent when a manifest is ready: { sender, version, count, stored? } (stored: the saved one, because the URL could not be loaded). */
  onReady: Handler | null = null;
  /** Sent when a manifest cannot be loaded or is invalid: { sender, url, error }. */
  onError: Handler | null = null;
  /** The storage component that holds downloaded copies; null means download is not available. */
  storage: Address | null = null;
  /** Bytes fetched per range request while downloading. */
  chunkSize = 4 * 1024 * 1024;
  /** How often a range that failed on the network, or with a server error (5xx), is asked for again before the download stops. */
  retries = 0;
  /** Milliseconds before the first retry; each further one waits twice as long. */
  retryDelay = 1000;
  /** Sent after every downloaded piece: { sender, id, loaded, total, done, need } (bytes; total is null when the manifest has no size). */
  onProgress: Handler | null = null;
  /** Sent when a download ends: { sender, downloaded, skipped, error?, reason? }. */
  onDownloaded: Handler | null = null;
  /** Use finished local copies (as blob: URLs) when storage has them; false always answers remote URLs. */
  useLocalCopies = true;

  #ready: AssetManifest | null = null;
  #error = "";
  #loading = false;
  #waiting: (() => void)[] = [];
  #asks = new Map<number, (answer: Payload) => void>();
  #nextAsk = 1;
  #downloading = false;
  #cancel = false;
  /** blob: URLs made for local copies, by asset id, with the entry they were made from. */
  #local = new Map<string, Promise<{ url: string; sign: string } | undefined>>();

  start(): void {
    if (this.manifest) this.#accept(this.manifest, this.manifestURL);
    else if (this.manifestURL) this.load({ url: this.manifestURL });
  }

  destroy(): void {
    for (const made of this.#local.values()) void made.then((m) => m && URL.revokeObjectURL(m.url));
    this.#local.clear();
  }

  /**
   * Load a manifest from a URL, or use one given inline; it replaces the current one. When the URL cannot be
   * loaded and storage holds the manifest saved by an earlier download, that one is used (stored: true).
   * @replies version: string - The manifest version.
   * @replies count: number - How many assets it lists.
   * @replies stored: boolean - True when it is the saved manifest because the URL could not be loaded.
   * @replies error: string - Set instead when it could not be loaded or is invalid.
   */
  load({ url, manifest, reply }: { url?: string; manifest?: AssetManifest; reply?: Reply }): void {
    if (manifest !== undefined) {
      if (url !== undefined) this.manifestURL = url;
      this.#loading = false;
      const answer = this.#accept(manifest, this.manifestURL);
      return this.reply(reply, answer);
    }
    if (!url) return this.reply(reply, { error: "load needs a url or a manifest" });
    this.manifestURL = url;
    this.#loading = true;
    this.send(this.http, "request", { method: "GET", url, headers: { accept: "application/json" }, reply: this.replyTo("onManifestResponse", { url, ...(reply ? { reply } : {}) }) });
  }

  /** The http component's answer to a manifest request. */
  onManifestResponse({ status, ok, body, error, context }: { status?: number; ok?: boolean; body?: string; error?: string; context: { url: string; reply?: Reply } }): void {
    if (context.url !== this.manifestURL) return;
    let parsed: unknown;
    let problem = error ?? (ok ? "" : `HTTP ${status}`);
    if (!problem) {
      try {
        parsed = JSON.parse(body ?? "");
      } catch {
        problem = "manifest is not JSON";
      }
    }
    if (!problem) problem = manifestError(parsed) ?? "";
    if (!problem) {
      this.#loading = false;
      return this.reply(context.reply, this.#accept(parsed as AssetManifest, context.url));
    }
    const storage = this.storage;
    if (!storage) {
      this.#loading = false;
      return this.reply(context.reply, this.#fail(context.url, problem));
    }
    // Offline, or the server is down: fall back to the manifest the last download saved.
    this.defer(
      this.#savedManifest(storage).then((saved) => {
        if (context.url !== this.manifestURL) return;
        this.#loading = false;
        this.reply(context.reply, saved ? { ...this.#accept(saved, context.url, true), stored: true } : this.#fail(context.url, problem));
      }),
    );
  }

  /**
   * The URLs to use for some references. An "asset:<id>" reference becomes a blob: URL of its finished local
   * copy when there is one, otherwise its remote URL; anything else is an ordinary URL and passes through
   * unchanged, so a URL property may hold either. Unknown ids are listed in missing. While the manifest is
   * loading, the answer waits for it.
   * @replies urls: Record<string, string> - The URL to use, by the reference that was asked for.
   * @replies missing: string[] - Ids the manifest does not list.
   * @replies error: string - Set instead when an asset was asked for and there is no manifest.
   */
  resolve({ refs, reply }: { refs: string[]; reply?: Reply }): void {
    if (this.#loading) return void this.#waiting.push(() => this.resolve({ refs, ...(reply ? { reply } : {}) }));
    const answer = this.#resolve(refs);
    const m = this.#ready;
    const storage = this.storage;
    if (answer.error || !m || !storage || !this.useLocalCopies) return this.reply(reply, answer);
    const urls = answer.urls as Record<string, string>;
    this.defer(
      Promise.all(
        refs.map(async (ref) => {
          const entry = m.assets.find((a) => a.id === assetId(ref));
          const local = entry ? await this.#localUrl(storage, entry, m) : undefined;
          if (local) urls[ref] = local;
        }),
      ).then(() => this.reply(reply, answer)),
    );
  }

  /**
   * Remove local copies: those of some ids, every copy (all), or by default the stale ones (made from another
   * manifest entry, or of assets no longer listed, but not files the user imported). Their blob: URLs stop working.
   * @replies removed: number - How many copies were removed.
   * @replies error: string - Set instead when there is no storage.
   */
  removeDownloads({ ids, all = false, reply }: { ids?: string[]; all?: boolean; reply?: Reply }): void {
    if (this.#loading) return void this.#waiting.push(() => this.removeDownloads({ ...(ids ? { ids } : {}), all, ...(reply ? { reply } : {}) }));
    const storage = this.storage;
    if (!storage) return this.reply(reply, { error: "no storage component (set storage)" });
    if (this.#downloading) return this.reply(reply, { error: "a download is running" });
    const m = this.#ready;
    if (!m && !all && !ids) return this.reply(reply, { error: this.#error || "no asset manifest loaded" });
    this.defer(
      (async () => {
        const listed = ((await this.#store(storage, "list", { prefix: "asset." })).keys as string[]).filter((k) => !k.endsWith(".meta"));
        const byKey = new Map((m?.assets ?? []).map((a) => [assetStorageKey(a.id), a]));
        const wanted = ids ? new Set(ids.map(assetStorageKey)) : undefined;
        let removed = 0;
        for (const key of listed) {
          const entry = byKey.get(key);
          let drop = all || (wanted ? wanted.has(key) : !entry);
          if (drop && !all && !wanted) drop = !(await this.#record(storage, key))?.imported;
          if (!drop && !wanted && entry && m) {
            const { record } = await this.#copy(storage, entry);
            drop = !record || !this.#matches(record, entry, m);
          }
          if (!drop) continue;
          if (entry) this.#forget(entry.id);
          await this.#store(storage, "remove", { key });
          await this.#store(storage, "remove", { key: `${key}.meta` });
          removed++;
        }
        return { removed };
      })().then(
        (answer) => this.reply(reply, answer),
        (failure: unknown) => this.reply(reply, { error: failure instanceof Error ? failure.message : String(failure) }),
      ),
    );
  }

  /**
   * Save the user's own copies of assets instead of downloading them. A file belongs to the manifest entry with
   * the given id, or whose id or URL ends in the file's name, and must have that entry's size and SHA-256. A file
   * the manifest does not list is left out, or with keepUnlisted saved under its name. Progress is reported as in
   * a download, and cancel stops it. Files that fail are listed in rejected and the rest go on, except when there
   * is no room left.
   * @replies imported: string[] - Ids saved from the files.
   * @replies skipped: string[] - Ids whose copy was already saved.
   * @replies unlisted: string[] - Names of files the manifest does not list, when they were not kept.
   * @replies rejected: { name: string; id: string; error: string; reason: AssetFailure }[] - Files that were not saved.
   * @replies error: string - Set when the import stopped early (the lists say what was done before it).
   * @replies reason: AssetFailure - Why, beside error.
   */
  importFiles({ files, keepUnlisted = false, reply }: { files: AssetImport[]; keepUnlisted?: boolean; reply?: Reply }): void {
    if (this.#loading) return void this.#waiting.push(() => this.importFiles({ files, keepUnlisted, ...(reply ? { reply } : {}) }));
    const storage = this.storage;
    const result = { imported: [] as string[], skipped: [] as string[], unlisted: [] as string[], rejected: [] as ({ name: string; id: string } & ReturnType<typeof failed>)[] };
    if (!storage) return this.reply(reply, { ...result, error: "no storage component (set storage)", reason: "storage" });
    if (this.#downloading) return this.reply(reply, { ...result, error: "a download is already running", reason: "storage" });
    this.#downloading = true;
    this.#cancel = false;
    this.defer(
      this.#import(files, keepUnlisted, storage, result)
        .then(
          () => result as Record<string, unknown>,
          (failure: unknown) => ({ ...result, ...failed(failure) }),
        )
        .then((answer) => {
          this.#downloading = false;
          this.reply(reply, answer);
        }),
    );
  }

  /**
   * Every copy in storage, listed in the manifest or not, finished or not.
   * @replies assets: SavedAsset[] - { id, size (bytes saved), hash, complete, listed, imported }, by id.
   * @replies error: string - Set instead when there is no storage or it fails.
   */
  saved({ reply }: { reply?: Reply }): void {
    if (this.#loading) return void this.#waiting.push(() => this.saved({ ...(reply ? { reply } : {}) }));
    const storage = this.storage;
    if (!storage) return this.reply(reply, { error: "no storage component (set storage)" });
    this.defer(
      this.#saved(storage).then(
        (assets) => this.reply(reply, { assets }),
        (failure: unknown) => this.reply(reply, { error: failed(failure).error }),
      ),
    );
  }

  /**
   * Read finished copies again and compare them with the hash they were saved with. A damaged one is removed, so
   * the next download or import puts it back.
   * @replies intact: string[] - Ids whose copy is as it was saved (or was saved without a hash and has its size).
   * @replies damaged: string[] - Ids whose copy was removed.
   * @replies error: string - Set instead when there is no storage, it fails, or a download is running.
   */
  verify({ ids, reply }: { ids?: string[]; reply?: Reply }): void {
    if (this.#loading) return void this.#waiting.push(() => this.verify({ ...(ids ? { ids } : {}), ...(reply ? { reply } : {}) }));
    const storage = this.storage;
    if (!storage) return this.reply(reply, { error: "no storage component (set storage)" });
    if (this.#downloading) return this.reply(reply, { error: "a download is running" });
    this.#downloading = true;
    this.defer(
      (async () => {
        const intact: string[] = [];
        const damaged: string[] = [];
        for (const id of ids ?? (await this.#saved(storage)).map((a) => a.id)) {
          const key = this.#key(id);
          const record = await this.#record(storage, key);
          if (!record?.complete) continue;
          const size = ((await this.#store(storage, "stat", { keys: [key] })).entries as { size: number }[])[0]?.size ?? 0;
          try {
            await this.#check(storage, { id, url: record.url, ...(record.size !== null ? { size: record.size } : {}), ...(record.hash ? { hash: record.hash } : {}) }, key, size);
            intact.push(id);
          } catch (failure) {
            if (failed(failure).reason !== "damaged") throw failure;
            this.#forget(id);
            damaged.push(id);
          }
        }
        return { intact, damaged };
      })()
        .catch((failure: unknown) => ({ error: failed(failure).error }))
        .then((answer) => {
          this.#downloading = false;
          this.reply(reply, answer);
        }),
    );
  }

  /**
   * Finished copies as Blobs that read from the store itself, for code that reads the files (a decoder, a Worker).
   * @replies blobs: Record<string, Blob> - The copies, by id.
   * @replies missing: string[] - Asked ids with no finished copy.
   * @replies error: string - Set instead when there is no storage or it fails.
   */
  blobs({ ids, reply }: { ids?: string[]; reply?: Reply }): void {
    if (this.#loading) return void this.#waiting.push(() => this.blobs({ ...(ids ? { ids } : {}), ...(reply ? { reply } : {}) }));
    const storage = this.storage;
    if (!storage) return this.reply(reply, { error: "no storage component (set storage)" });
    this.defer(
      (async () => {
        const ready = new Set((await this.#saved(storage)).filter((a) => a.complete).map((a) => a.id));
        const blobs: Record<string, Blob> = {};
        for (const id of ids ?? ready) if (ready.has(id)) blobs[id] = (await this.#store(storage, "blob", { key: this.#key(id) })).blob as Blob;
        return { blobs, missing: (ids ?? []).filter((id) => !ready.has(id)) };
      })().then(
        (answer) => this.reply(reply, answer),
        (failure: unknown) => this.reply(reply, { error: failed(failure).error }),
      ),
    );
  }

  /**
   * The manifest's version and entries, with each URL made absolute. While the manifest is loading, the answer waits for it.
   * @replies version: string - The manifest version.
   * @replies assets: AssetEntry[] - Every asset, in manifest order.
   * @replies error: string - Set instead when there is no manifest.
   */
  list({ reply }: { reply?: Reply }): void {
    if (this.#loading) return void this.#waiting.push(() => this.list({ ...(reply ? { reply } : {}) }));
    const m = this.#ready;
    if (!m) return this.reply(reply, { error: this.#error || "no asset manifest loaded" });
    this.reply(reply, { version: m.version, assets: m.assets.map((a) => ({ ...a, url: absolute(a.url, m, this.manifestURL) })) });
  }

  /**
   * Save copies of assets (all of them, or those ids) into storage, resuming files that were cut off and
   * skipping those already saved. It answers when every file is done, or at the first failure; what was saved
   * stays, and the next download goes on from there.
   * @replies downloaded: string[] - Ids saved by this download.
   * @replies skipped: string[] - Ids that were already saved and unchanged.
   * @replies error: string - Set when a file could not be saved (the lists say what was done before it).
   * @replies reason: AssetFailure - Why, beside error: cancelled, space (no room), network, server, damaged (wrong size or hash), or storage.
   */
  download({ ids, reply }: { ids?: string[]; reply?: Reply }): void {
    if (this.#loading) return void this.#waiting.push(() => this.download({ ...(ids ? { ids } : {}), ...(reply ? { reply } : {}) }));
    const m = this.#ready;
    if (!m) return this.reply(reply, { error: this.#error || "no asset manifest loaded", downloaded: [], skipped: [] });
    if (!this.storage) return this.reply(reply, { error: "download needs a storage component (set storage)", downloaded: [], skipped: [] });
    if (this.#downloading) return this.reply(reply, { error: "a download is already running", downloaded: [], skipped: [] });
    const entries = ids ? ids.map((id) => m.assets.find((a) => a.id === id)) : m.assets;
    const unknown = ids?.filter((_, i) => !entries[i]) ?? [];
    if (unknown.length) return this.reply(reply, { error: `not in the manifest: ${unknown.join(", ")}`, downloaded: [], skipped: [] });
    this.#downloading = true;
    this.#cancel = false;
    const result = { downloaded: [] as string[], skipped: [] as string[] };
    this.defer(
      this.#download(entries as AssetEntry[], m, this.storage, result)
        .then(async () => {
          await this.#store(this.storage as Address, "write", { key: SAVED_MANIFEST_KEY, text: JSON.stringify({ url: this.manifestURL, manifest: m }) });
          return result;
        })
        .then(
          (done) => done,
          (failure: unknown) => ({ ...result, ...failed(failure) }),
        )
        .then((answer: Record<string, unknown>) => {
          this.#downloading = false;
          fire((to, a, p) => this.send(to, a, p), this.onDownloaded, "onDownloaded", { sender: this.thingId, ...answer });
          this.reply(reply, answer);
        }),
    );
  }

  /** Stop a running download or import before its next piece; it answers { error: "cancelled" }. What was saved stays. */
  cancel(): void {
    if (this.#downloading) this.#cancel = true;
  }

  /**
   * What is saved locally for each asset (all of them, or those ids).
   * @replies assets: { id: string; size: number | null; stored: number; complete: boolean }[] - Per asset: the manifest size, bytes saved, and whether the copy is finished and checked.
   * @replies error: string - Set instead when there is no manifest or no storage.
   */
  downloads({ ids, reply }: { ids?: string[]; reply?: Reply }): void {
    if (this.#loading) return void this.#waiting.push(() => this.downloads({ ...(ids ? { ids } : {}), ...(reply ? { reply } : {}) }));
    const m = this.#ready;
    const storage = this.storage;
    if (!m) return this.reply(reply, { error: this.#error || "no asset manifest loaded" });
    if (!storage) return this.reply(reply, { error: "no storage component (set storage)" });
    const entries = m.assets.filter((a) => !ids || ids.includes(a.id));
    this.defer(
      Promise.all(entries.map(async (entry) => {
        const { record, stored } = await this.#copy(storage, entry);
        return { id: entry.id, size: entry.size ?? null, stored, complete: record?.complete === true && this.#matches(record, entry, m) };
      })).then(
        (assets) => this.reply(reply, { assets }),
        (failure: unknown) => this.reply(reply, { error: failure instanceof Error ? failure.message : String(failure) }),
      ),
    );
  }

  /** Answers to this component's own requests (storage, http) made while downloading. */
  onAnswer(answer: Payload): void {
    const id = answer.context as number;
    const done = this.#asks.get(id);
    if (!done) return;
    this.#asks.delete(id);
    const { context: _, ...rest } = answer;
    done(rest);
  }

  async #download(entries: AssetEntry[], m: AssetManifest, storage: Address, result: { downloaded: string[]; skipped: string[] }): Promise<void> {
    // Plan: what is already saved, and how many bytes are still to come.
    const plans = [];
    let need = 0;
    for (const entry of entries) {
      const { record, stored } = await this.#copy(storage, entry);
      const same = record !== undefined && this.#matches(record, entry, m);
      if (same && record.complete && (entry.size === undefined || stored === entry.size)) {
        result.skipped.push(entry.id);
        continue;
      }
      const from = same ? stored : 0;
      plans.push({ entry, from });
      if (entry.size !== undefined) need += Math.max(0, entry.size - from);
    }
    if (plans.length === 0) return;
    await this.#makeRoom(storage, need, "download");
    let done = 0;
    for (const { entry, from } of plans) {
      done = await this.#fetchFile(storage, entry, m, from, done, need);
      result.downloaded.push(entry.id);
    }
  }

  /** Download one file from byte `from`, check it, and mark it complete. Returns the running byte count. */
  async #fetchFile(storage: Address, entry: AssetEntry, m: AssetManifest, from: number, done: number, need: number): Promise<number> {
    const key = this.#key(entry.id);
    const url = absolute(entry.url, m, this.manifestURL);
    const record: CopyRecord = { url, size: entry.size ?? null, hash: entry.hash?.toLowerCase() ?? null, complete: false };
    this.#forget(entry.id);
    await this.#store(storage, "write", { key: `${key}.meta`, text: JSON.stringify(record) });
    let have = from;
    let total: number | null = entry.size ?? null;
    if (have === 0) await this.#store(storage, "writeBytes", { key, bytes: new Uint8Array() });
    for (;;) {
      if (this.#cancel) throw new AssetProblem("cancelled", "cancelled");
      if (total !== null && have >= total) break;
      const res = await this.#range(url, have);
      if (typeof res.error === "string") throw new AssetProblem("network", `${entry.id}: ${res.error}`);
      const status = res.status as number;
      const bytes = res.bytes instanceof Uint8Array ? res.bytes : new Uint8Array();
      if (status === 416 && total === null) break;
      if (status === 206) {
        const range = /^bytes (\d+)-(\d+)\/(\d+|\*)$/.exec(((res.headers as Record<string, string>)?.["content-range"] ?? "").trim());
        if (!range || Number(range[1]) !== have) throw new AssetProblem("server", `${entry.id}: the server answered another range than asked`);
        if (range[3] !== "*") total = Number(range[3]);
        await this.#store(storage, "writeBytes", { key, bytes, append: true });
      } else if (status === 200) {
        // The server ignored the range and sent the whole file.
        await this.#store(storage, "writeBytes", { key, bytes });
        done = Math.max(0, done - (have - from));
        have = 0;
        total = bytes.length;
      } else throw new AssetProblem("server", `${entry.id}: HTTP ${status}`);
      have += bytes.length;
      done += bytes.length;
      fire((to, a, p) => this.send(to, a, p), this.onProgress, "onProgress", { sender: this.thingId, id: entry.id, loaded: have, total, done, need });
      if (bytes.length === 0) break;
    }
    await this.#check(storage, entry, key, have);
    await this.#store(storage, "write", { key: `${key}.meta`, text: JSON.stringify({ ...record, complete: true }) });
    return done;
  }

  /** Check a finished copy's size and SHA-256 against the manifest; a bad copy is removed. */
  async #check(storage: Address, entry: AssetEntry, key: string, have: number): Promise<void> {
    let problem = "";
    if (entry.size !== undefined && have !== entry.size) problem = `${entry.id}: got ${have} bytes, the manifest says ${entry.size}`;
    else if (entry.hash) {
      const hash = new Sha256();
      for (let at = 0; at < have; ) {
        const piece = await this.#store(storage, "readBytes", { key, offset: at, length: Math.max(1, this.chunkSize) });
        const bytes = piece.bytes as Uint8Array;
        if (bytes.length === 0) break;
        hash.update(bytes);
        at += bytes.length;
      }
      if (`sha256-${hash.hex()}` !== entry.hash.toLowerCase()) problem = `${entry.id}: the SHA-256 does not match the manifest`;
    }
    if (!problem) return;
    await this.#store(storage, "remove", { key });
    await this.#store(storage, "remove", { key: `${key}.meta` });
    throw new AssetProblem("damaged", problem);
  }

  /** Ask for one range of a file, again after a network failure or a server error, as retries allows. */
  async #range(url: string, from: number): Promise<Payload> {
    for (let left = this.retries, wait = this.retryDelay; ; left--, wait *= 2) {
      const res = await this.#ask(this.http, "request", { method: "GET", url, headers: { range: `bytes=${from}-${from + Math.max(1, this.chunkSize) - 1}` }, responseType: "bytes", timeout: 0 });
      if (left <= 0 || this.#cancel || (typeof res.error !== "string" && (res.status as number) < 500)) return res;
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }

  /** Ask the storage to keep its data, and fail when it has less room than `need` bytes. */
  async #makeRoom(storage: Address, need: number, what: string): Promise<void> {
    // Not waited for: Firefox asks the user, who may leave the question open.
    void this.#ask(storage, "persist", {});
    const space = await this.#ask(storage, "space", {});
    if (typeof space.available === "number" && need > space.available) throw new AssetProblem("space", `not enough space: the ${what} needs ${need} bytes and the storage has ${space.available}`);
  }

  async #import(files: AssetImport[], keepUnlisted: boolean, storage: Address, result: { imported: string[]; skipped: string[]; unlisted: string[]; rejected: ({ name: string; id: string } & ReturnType<typeof failed>)[] }): Promise<void> {
    const m = this.#ready;
    const plans: { name: string; file: Blob; id: string; entry?: AssetEntry }[] = [];
    for (const { name, file, id } of files) {
      const base = baseName(name);
      const entry = m?.assets.find((a) => (id !== undefined ? a.id === id : baseName(a.id) === base || baseName(a.url) === base));
      if (!entry && !keepUnlisted) result.unlisted.push(name);
      else if (entry?.size !== undefined && file.size !== entry.size) {
        result.rejected.push({ name, id: entry.id, error: `${name}: it has ${file.size} bytes, the manifest says ${entry.size}`, reason: "damaged" });
      } else plans.push({ name, file, id: entry?.id ?? id ?? (name.split(/[\\/]/).pop() as string), ...(entry ? { entry } : {}) });
    }
    if (plans.length === 0) return;
    const need = plans.reduce((n, p) => n + p.file.size, 0);
    await this.#makeRoom(storage, need, "import");
    let done = 0;
    for (const plan of plans) {
      try {
        (await this.#importFile(plan, m, storage, done, need)) ? result.imported.push(plan.id) : result.skipped.push(plan.id);
      } catch (failure) {
        const why = failed(failure);
        if (why.reason === "cancelled" || why.reason === "space") throw failure;
        result.rejected.push({ name: plan.name, id: plan.id, ...why });
      }
      done += plan.file.size;
    }
  }

  /** Copy one file into storage and check it. False when the same copy was already there. */
  async #importFile({ name, file, id, entry }: { name: string; file: Blob; id: string; entry?: AssetEntry }, m: AssetManifest | null, storage: Address, before: number, need: number): Promise<boolean> {
    const key = this.#key(id);
    const old = await this.#record(storage, key);
    const step = Math.max(1, this.chunkSize);
    const pieces = async (each: (bytes: Uint8Array, at: number) => Promise<void> | void) => {
      for (let at = 0; at < file.size; at += step) {
        if (this.#cancel) throw new AssetProblem("cancelled", "cancelled");
        let bytes: Uint8Array;
        try {
          bytes = new Uint8Array(await file.slice(at, at + step).arrayBuffer());
        } catch (failure) {
          throw new AssetProblem("damaged", `${name}: cannot be read (${failed(failure).error})`);
        }
        await each(bytes, at + bytes.length);
      }
    };
    // Know what the file is before touching a copy that may be good.
    const hash = new Sha256();
    await pieces((bytes) => void hash.update(bytes));
    const found = `sha256-${hash.hex()}`;
    if (entry?.hash && found !== entry.hash.toLowerCase()) throw new AssetProblem("damaged", `${name}: the SHA-256 does not match the manifest`);
    const record: CopyRecord = entry && m ? { url: absolute(entry.url, m, this.manifestURL), size: entry.size ?? null, hash: entry.hash?.toLowerCase() ?? null, complete: true } : { url: "", size: file.size, hash: found, complete: true, imported: true };
    if (old?.complete && old.hash === found && JSON.stringify(old) === JSON.stringify(record)) return false;
    this.#forget(id);
    try {
      await this.#store(storage, "write", { key: `${key}.meta`, text: JSON.stringify({ ...record, complete: false }) });
      await this.#store(storage, "writeBytes", { key, bytes: new Uint8Array() });
      await pieces(async (bytes, loaded) => {
        await this.#store(storage, "writeBytes", { key, bytes, append: true });
        fire((to, a, p) => this.send(to, a, p), this.onProgress, "onProgress", { sender: this.thingId, id, loaded, total: file.size, done: before + loaded, need });
      });
    } catch (failure) {
      // Unlike a cut-off download, half an import cannot be continued: the file may not be there next time.
      await this.#ask(storage, "remove", { key });
      await this.#ask(storage, "remove", { key: `${key}.meta` });
      throw failure;
    }
    await this.#check(storage, { id, url: record.url, size: file.size, hash: found }, key, file.size);
    await this.#store(storage, "write", { key: `${key}.meta`, text: JSON.stringify(record) });
    return true;
  }

  async #saved(storage: Address): Promise<SavedAsset[]> {
    const m = this.#ready;
    const keys = ((await this.#store(storage, "list", { prefix: "asset." })).keys as string[]).filter((k) => !k.endsWith(".meta"));
    const sizes = new Map(((await this.#store(storage, "stat", { keys })).entries as { key: string; size: number }[]).map((s) => [s.key, s.size]));
    return Promise.all(
      keys.map(async (key) => {
        const id = assetIdOfKey(key);
        const entry = m?.assets.find((a) => a.id === id);
        const record = await this.#record(storage, key);
        const size = sizes.get(key) ?? 0;
        const whole = record?.complete === true && (record.size === null || record.size === size);
        return { id, size, hash: record?.hash ?? null, complete: whole && (entry && m && !record.imported ? this.#matches(record, entry, m) : true), listed: entry !== undefined, imported: record?.imported === true };
      }),
    );
  }

  /** What storage holds for an asset: its record and how many bytes. */
  async #copy(storage: Address, entry: AssetEntry): Promise<{ record: CopyRecord | undefined; stored: number }> {
    const key = this.#key(entry.id);
    const record = await this.#record(storage, key);
    const stat = await this.#store(storage, "stat", { keys: [key] });
    return { record, stored: (stat.entries as { size: number }[])[0]?.size ?? 0 };
  }

  /** The record kept beside a copy, or undefined. */
  async #record(storage: Address, key: string): Promise<CopyRecord | undefined> {
    const read = await this.#store(storage, "read", { keys: [`${key}.meta`] });
    try {
      return JSON.parse(String((read.entries as { text: string }[])[0]?.text ?? "")) as CopyRecord;
    } catch {
      return undefined;
    }
  }

  /** The saved copy was made from this manifest entry. */
  #matches(record: CopyRecord, entry: AssetEntry, m: AssetManifest): boolean {
    return record.url === absolute(entry.url, m, this.manifestURL) && record.size === (entry.size ?? null) && record.hash === (entry.hash?.toLowerCase() ?? null);
  }

  #key(id: string): string {
    const key = assetStorageKey(id);
    if (key.length + ".meta".length > 200) throw new Error(`asset id "${id}" is too long to save`);
    return key;
  }

  /** A storage request that fails with its { error }. */
  async #store(storage: Address, action: string, payload: Payload): Promise<Payload> {
    const answer = await this.#ask(storage, action, payload);
    if (typeof answer.error === "string") throw new AssetProblem(answer.full === true ? "space" : "storage", answer.error);
    return answer;
  }

  /** Send a request and wait for its answer (it comes back to onAnswer). */
  #ask(to: Address, action: string, payload: Payload): Promise<Payload> {
    const id = this.#nextAsk++;
    return new Promise((resolve) => {
      this.#asks.set(id, resolve);
      this.send(to, action, { ...payload, reply: this.replyTo("onAnswer", id) });
    });
  }

  /** A blob: URL for the asset's finished local copy, or undefined when there is none (or storage fails). */
  #localUrl(storage: Address, entry: AssetEntry, m: AssetManifest): Promise<string | undefined> {
    const sign = JSON.stringify([absolute(entry.url, m, this.manifestURL), entry.size ?? null, entry.hash?.toLowerCase() ?? null]);
    const known = this.#local.get(entry.id);
    const made = (known ?? Promise.resolve(undefined)).then(async (prior) => {
      if (prior?.sign === sign) return prior;
      if (prior) URL.revokeObjectURL(prior.url);
      try {
        const { record, stored } = await this.#copy(storage, entry);
        if (!record?.complete || !this.#matches(record, entry, m) || (entry.size !== undefined && stored !== entry.size)) return undefined;
        const blob = (await this.#store(storage, "blob", { key: this.#key(entry.id), type: entry.type ?? "" })).blob as Blob;
        return { url: URL.createObjectURL(blob), sign };
      } catch {
        return undefined;
      }
    });
    this.#local.set(entry.id, made);
    return made.then((m) => m?.url);
  }

  /** Drop the blob: URL made for an asset's copy (the copy is being replaced or removed). */
  #forget(id: string): void {
    const made = this.#local.get(id);
    if (!made) return;
    this.#local.delete(id);
    void made.then((m) => m && URL.revokeObjectURL(m.url));
  }

  /** The manifest the last download saved, or undefined. */
  async #savedManifest(storage: Address): Promise<AssetManifest | undefined> {
    try {
      const read = await this.#store(storage, "read", { keys: [SAVED_MANIFEST_KEY] });
      const saved = JSON.parse(String((read.entries as { text: string }[])[0]?.text ?? "")) as { manifest?: unknown };
      return manifestError(saved.manifest) ? undefined : (saved.manifest as AssetManifest);
    } catch {
      return undefined;
    }
  }

  #resolve(refs: string[]): Record<string, unknown> {
    const m = this.#ready;
    const urls: Record<string, string> = {};
    const missing: string[] = [];
    for (const ref of refs) {
      const id = assetId(ref);
      if (id === undefined) {
        urls[ref] = ref;
        continue;
      }
      if (!m) return { error: this.#error || "no asset manifest loaded" };
      const entry = m.assets.find((a) => a.id === id);
      if (entry) urls[ref] = absolute(entry.url, m, this.manifestURL);
      else missing.push(id);
    }
    return { urls, missing };
  }

  #accept(manifest: AssetManifest, url: string, stored = false): Record<string, unknown> {
    const error = manifestError(manifest);
    if (error) return this.#fail(url, error);
    this.#ready = { version: manifest.version, ...(manifest.baseURL !== undefined ? { baseURL: manifest.baseURL } : {}), assets: manifest.assets.map((a) => ({ ...a })) };
    this.#error = "";
    fire((to, a, p) => this.send(to, a, p), this.onReady, "onReady", { sender: this.thingId, version: manifest.version, count: manifest.assets.length, ...(stored ? { stored: true } : {}) });
    this.#flush();
    return { version: manifest.version, count: manifest.assets.length };
  }

  #fail(url: string, error: string): Record<string, unknown> {
    this.#error = `asset manifest ${url || "(inline)"}: ${error}`;
    fire((to, a, p) => this.send(to, a, p), this.onError, "onError", { sender: this.thingId, url, error });
    this.#flush();
    return { error: this.#error };
  }

  #flush(): void {
    const waiting = this.#waiting;
    this.#waiting = [];
    for (const answer of waiting) answer();
  }
}

export default AssetLibrary;
