// SPDX-License-Identifier: Apache-2.0
import { Component, type Reply } from "../../framework/component.js";
import { awsCredentials, presignAwsUrl, signAwsRequest } from "../../interfaces/aws-sign.js";
import {
  storageBytesError,
  storageKeyError,
  storageMissing,
  storageRange,
  storageRangeError,
  type StorageBlobRequest,
  type StorageListRequest,
  type StorageReadBytesRequest,
  type StorageReadRequest,
  type StorageRemoveRequest,
  type StorageSpaceRequest,
  type StorageStatRequest,
  type StorageWriteBytesRequest,
  type StorageWriteRequest,
  utf8Decoder,
  utf8Encoder,
} from "../../interfaces/storage.js";

/**
 * Storage that keeps entries as objects in an Amazon S3 bucket. Implements storage. Requests are signed
 * with AWS Signature Version 4 and sent with fetch. append reads the object and writes it back.
 *
 * @platform node
 * @implements storage
 * @tags storage, aws, s3, node
 */
export class StorageS3 extends Component {
  bucket = "";
  region = "us-east-1";
  /** Prepended to every storage key inside the bucket. */
  prefix = "";
  /** Empty uses the regional S3 endpoint. Set this to a local mock in tests. */
  endpoint = "";
  /** Path-style URLs (`/bucket/key`). Needed by most local mocks. */
  forcePathStyle = true;
  accessKeyId = "";
  secretAccessKey = "";
  sessionToken = "";

  list({ prefix = "", reply }: StorageListRequest): void {
    this.#run(reply, async () => {
      const keys: string[] = [];
      let token = "";
      do {
        const url = this.#bucketUrl();
        url.searchParams.set("list-type", "2");
        if (this.prefix || prefix) url.searchParams.set("prefix", `${this.prefix}${prefix}`);
        if (token) url.searchParams.set("continuation-token", token);
        const response = await this.#fetch("GET", url);
        if (!response.ok) throw new Error(await response.text());
        const xml = await response.text();
        for (const match of xml.matchAll(/<Key>([^<]*)<\/Key>/g)) {
          const key = decodeXml(match[1] ?? "");
          if (key.startsWith(this.prefix)) keys.push(key.slice(this.prefix.length));
        }
        token = /<IsTruncated>true<\/IsTruncated>/.test(xml) ? decodeXml(/<NextContinuationToken>([^<]*)<\/NextContinuationToken>/.exec(xml)?.[1] ?? "") : "";
      } while (token);
      return { keys: keys.sort() };
    });
  }

  read({ keys, reply }: StorageReadRequest): void {
    const error = keys.map(storageKeyError).find(Boolean);
    if (error) return this.reply(reply, { error });
    this.#run(reply, async () => {
      const entries = [];
      for (const key of keys) {
        const response = await this.#fetch("GET", this.#objectUrl(key));
        if (response.status === 404) continue;
        if (!response.ok) throw new Error(await response.text());
        entries.push({ key, text: await response.text() });
      }
      return { entries };
    });
  }

  write({ key, text, reply }: StorageWriteRequest): void {
    const error = storageKeyError(key);
    if (error) return this.reply(reply, { error });
    this.#run(reply, async () => {
      await this.#put(key, utf8Encoder.encode(text), "text/plain; charset=utf-8");
      return { key };
    });
  }

  remove({ key, reply }: StorageRemoveRequest): void {
    const error = storageKeyError(key);
    if (error) return this.reply(reply, { error });
    this.#run(reply, async () => {
      const head = await this.#fetch("HEAD", this.#objectUrl(key));
      const existed = head.ok;
      const response = await this.#fetch("DELETE", this.#objectUrl(key));
      if (!response.ok && response.status !== 404) throw new Error(await response.text());
      return { removed: existed };
    });
  }

  /**
   * Write bytes: replace the object, or with append add them to its end.
   * @replies key: string - The written key.
   * @replies size: number - The entry's size in bytes after the write.
   */
  writeBytes({ key, bytes, append = false, reply }: StorageWriteBytesRequest): void {
    const error = storageBytesError(key, bytes);
    if (error) return this.reply(reply, { error });
    this.#run(reply, async () => {
      let next = bytes;
      if (append) {
        const current = await this.#bytes(key);
        if (current) {
          const joined = new Uint8Array(current.length + bytes.length);
          joined.set(current);
          joined.set(bytes, current.length);
          next = joined;
        }
      }
      await this.#put(key, next, "application/octet-stream");
      return { key, size: next.length };
    });
  }

  /**
   * Read a range of an object's bytes.
   * @replies bytes: Uint8Array - The bytes read.
   * @replies size: number - The whole entry's size in bytes.
   */
  readBytes({ key, offset = 0, length, reply }: StorageReadBytesRequest): void {
    const error = storageKeyError(key) ?? storageRangeError(offset, length);
    if (error) return this.reply(reply, { error });
    this.#run(reply, async () => {
      const head = await this.#fetch("HEAD", this.#objectUrl(key));
      if (head.status === 404) return { error: storageMissing(key) };
      if (!head.ok) throw new Error(`S3 HEAD failed with ${head.status}.`);
      const size = Number(head.headers.get("content-length") ?? 0);
      const [start, end] = storageRange(size, offset, length);
      if (start >= end) return { bytes: new Uint8Array(), size };
      const response = await this.#fetch("GET", this.#objectUrl(key), { range: `bytes=${start}-${end - 1}` });
      if (!response.ok && response.status !== 206) throw new Error(await response.text());
      return { bytes: new Uint8Array(await response.arrayBuffer()), size };
    });
  }

  /**
   * The size in bytes of several entries; missing keys are left out.
   * @replies entries: StorageStat[] - Found { key, size } entries, in the requested order.
   */
  stat({ keys, reply }: StorageStatRequest): void {
    const error = keys.map(storageKeyError).find(Boolean);
    if (error) return this.reply(reply, { error });
    this.#run(reply, async () => {
      const entries = [];
      for (const key of keys) {
        const head = await this.#fetch("HEAD", this.#objectUrl(key));
        if (head.status === 404) continue;
        if (!head.ok) throw new Error(`S3 HEAD failed with ${head.status}.`);
        entries.push({ key, size: Number(head.headers.get("content-length") ?? 0) });
      }
      return { entries };
    });
  }

  /**
   * The whole object as a Blob.
   * @replies blob: Blob - The entry's bytes.
   */
  blob({ key, type = "", reply }: StorageBlobRequest): void {
    const error = storageKeyError(key);
    if (error) return this.reply(reply, { error });
    this.#run(reply, async () => {
      const response = await this.#fetch("GET", this.#objectUrl(key));
      if (response.status === 404) return { error: storageMissing(key) };
      if (!response.ok) throw new Error(await response.text());
      return { blob: new Blob([await response.arrayBuffer()], { type }) };
    });
  }

  /**
   * S3 has no fixed client quota and keeps objects until they are removed.
   * @replies available: number | null - Always null.
   * @replies persisted: boolean - Always true.
   */
  space({ reply }: StorageSpaceRequest): void {
    this.reply(reply, { available: null, persisted: true });
  }

  /**
   * S3 already keeps objects.
   * @replies persisted: boolean - Always true.
   */
  persist({ reply }: StorageSpaceRequest): void {
    this.reply(reply, { persisted: true });
  }

  /**
   * A time-limited URL that reads or writes one object without AWS credentials in the caller.
   * @replies url: string - The presigned URL.
   */
  presign({ key, method = "GET", expiresIn = 900, reply }: { key: string; method?: string; expiresIn?: number; reply?: Reply }): void {
    const error = storageKeyError(key);
    if (error) return this.reply(reply, { error });
    const credentials = awsCredentials(this);
    if (!credentials) return this.reply(reply, { error: "AWS credentials are missing. Set accessKeyId and secretAccessKey, or AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY." });
    if (!this.bucket) return this.reply(reply, { error: "bucket is empty." });
    this.reply(reply, { url: presignAwsUrl({ method, url: this.#objectUrl(key), region: this.region, service: "s3", credentials, expiresIn }) });
  }

  #run(reply: StorageListRequest["reply"], work: () => Promise<Record<string, unknown>>): void {
    this.defer(
      work().then(
        (answer) => this.reply(reply, answer),
        (failure: unknown) => this.reply(reply, { error: failure instanceof Error ? failure.message : String(failure) }),
      ),
    );
  }

  #bucketUrl(): URL {
    if (this.endpoint) {
      const base = new URL(this.endpoint);
      if (this.forcePathStyle) base.pathname = `/${this.bucket}`;
      else base.hostname = `${this.bucket}.${base.hostname}`;
      return base;
    }
    return this.forcePathStyle ? new URL(`https://s3.${this.region}.amazonaws.com/${this.bucket}`) : new URL(`https://${this.bucket}.s3.${this.region}.amazonaws.com/`);
  }

  #objectUrl(key: string): URL {
    const url = this.#bucketUrl();
    const path = `${this.prefix}${key}`.split("/").map(encodeURIComponent).join("/");
    url.pathname = `${url.pathname.replace(/\/$/, "")}/${path}`;
    return url;
  }

  async #put(key: string, bytes: Uint8Array, type: string): Promise<void> {
    const response = await this.#fetch("PUT", this.#objectUrl(key), { "content-type": type }, bytes);
    if (!response.ok) throw new Error(await response.text());
  }

  async #bytes(key: string): Promise<Uint8Array | undefined> {
    const response = await this.#fetch("GET", this.#objectUrl(key));
    if (response.status === 404) return undefined;
    if (!response.ok) throw new Error(await response.text());
    return new Uint8Array(await response.arrayBuffer());
  }

  async #fetch(method: string, url: URL, extra: Record<string, string> = {}, body?: Uint8Array): Promise<Response> {
    const credentials = awsCredentials(this);
    if (!credentials) throw new Error("AWS credentials are missing. Set accessKeyId and secretAccessKey, or AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY.");
    if (!this.bucket) throw new Error("bucket is empty.");
    const headers = signAwsRequest({ method, url, headers: extra, body: body ?? "", region: this.region, service: "s3", credentials });
    return fetch(url, { method, headers, body: body ? Buffer.from(body) : undefined });
  }
}

function decodeXml(text: string): string {
  return text.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
}

export default StorageS3;
