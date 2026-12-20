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

/** What a download keeps beside a copy: where it came from, and whether it finished and checked out. */
type CopyRecord = { url: string; size: number | null; hash: string | null; complete: boolean };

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
  /** Sent after every downloaded piece: { sender, id, loaded, total, done, need } (bytes; total is null when the manifest has no size). */
  onProgress: Handler | null = null;
  /** Sent when a download ends: { sender, downloaded, skipped, error? }. */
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
   * manifest entry, or of assets no longer listed). Their blob: URLs stop working.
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
          (failure: unknown) => ({ ...result, error: failure instanceof Error ? failure.message : String(failure) }),
        )
        .then((answer: Record<string, unknown>) => {
          this.#downloading = false;
          fire((to, a, p) => this.send(to, a, p), this.onDownloaded, "onDownloaded", { sender: this.thingId, ...answer });
          this.reply(reply, answer);
        }),
    );
  }

  /** Stop a running download before its next piece; it answers { error: "cancelled" }. What was saved stays. */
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
    await this.#ask(storage, "persist", {});
    const space = await this.#ask(storage, "space", {});
    if (typeof space.available === "number" && need > space.available) throw new Error(`not enough space: the download needs ${need} bytes and the storage has ${space.available}`);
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
      if (this.#cancel) throw new Error("cancelled");
      if (total !== null && have >= total) break;
      const res = await this.#ask(this.http, "request", { method: "GET", url, headers: { range: `bytes=${have}-${have + Math.max(1, this.chunkSize) - 1}` }, responseType: "bytes", timeout: 0 });
      if (typeof res.error === "string") throw new Error(`${entry.id}: ${res.error}`);
      const status = res.status as number;
      const bytes = res.bytes instanceof Uint8Array ? res.bytes : new Uint8Array();
      if (status === 416 && total === null) break;
      if (status === 206) {
        const range = /^bytes (\d+)-(\d+)\/(\d+|\*)$/.exec(((res.headers as Record<string, string>)?.["content-range"] ?? "").trim());
        if (!range || Number(range[1]) !== have) throw new Error(`${entry.id}: the server answered another range than asked`);
        if (range[3] !== "*") total = Number(range[3]);
        await this.#store(storage, "writeBytes", { key, bytes, append: true });
      } else if (status === 200) {
        // The server ignored the range and sent the whole file.
        await this.#store(storage, "writeBytes", { key, bytes });
        done = Math.max(0, done - (have - from));
        have = 0;
        total = bytes.length;
      } else throw new Error(`${entry.id}: HTTP ${status}`);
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
    throw new Error(problem);
  }

  /** What storage holds for an asset: its record and how many bytes. */
  async #copy(storage: Address, entry: AssetEntry): Promise<{ record: CopyRecord | undefined; stored: number }> {
    const key = this.#key(entry.id);
    const read = await this.#store(storage, "read", { keys: [`${key}.meta`] });
    let record: CopyRecord | undefined;
    try {
      record = JSON.parse(String((read.entries as { text: string }[])[0]?.text ?? "")) as CopyRecord;
    } catch {
      record = undefined;
    }
    const stat = await this.#store(storage, "stat", { keys: [key] });
    return { record, stored: (stat.entries as { size: number }[])[0]?.size ?? 0 };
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
    if (typeof answer.error === "string") throw new Error(answer.error);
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
