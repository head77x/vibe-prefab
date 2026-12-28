// SPDX-License-Identifier: Apache-2.0
import { createHash, createHmac } from "node:crypto";

/** AWS credentials used to sign a request. sessionToken is sent as x-amz-security-token when set. */
export type AwsCredentials = { accessKeyId: string; secretAccessKey: string; sessionToken?: string };

/** SHA-256 of `data`, as lowercase hex. */
export function sha256Hex(data: string | Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

function hmac(key: Buffer | string, data: string): Buffer {
  return createHmac("sha256", key).update(data, "utf8").digest();
}

/** The SigV4 signing key for one day, region, and service. */
export function signingKey(secret: string, date: string, region: string, service: string): Buffer {
  return hmac(hmac(hmac(hmac(`AWS4${secret}`, date), region), service), "aws4_request");
}

/** UTC timestamps SigV4 uses: `20150830T123600Z` and `20150830`. */
export function amzTimestamps(now = new Date()): { amzDate: string; date: string } {
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  return { amzDate, date: amzDate.slice(0, 8) };
}

/** RFC 3986 encoding, including the characters encodeURIComponent leaves alone. */
export function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

/** Canonical query string: encoded names and values, sorted. */
export function canonicalQuery(url: URL): string {
  return [...url.searchParams.entries()]
    .map(([name, value]) => [encodeRfc3986(name), encodeRfc3986(value)] as const)
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0))
    .map(([name, value]) => `${name}=${value}`)
    .join("&");
}

function canonicalPath(url: URL): string {
  if (!url.pathname || url.pathname === "/") return "/";
  return url.pathname
    .split("/")
    .map((part) => encodeRfc3986(decodeURIComponent(part)))
    .join("/");
}

function hostHeader(url: URL): string {
  return url.port ? `${url.hostname}:${url.port}` : url.hostname;
}

/**
 * Sign an HTTP request with AWS Signature Version 4 and return the headers to send, including
 * Authorization, X-Amz-Date, Host, and X-Amz-Content-Sha256.
 */
export function signAwsRequest(options: {
  method: string;
  url: URL;
  headers?: Record<string, string>;
  body?: string | Uint8Array;
  region: string;
  service: string;
  credentials: AwsCredentials;
  now?: Date;
}): Record<string, string> {
  const body = options.body ?? "";
  const payloadHash = sha256Hex(body);
  const { amzDate, date } = amzTimestamps(options.now);
  const headers: Record<string, string> = {};
  for (const [name, value] of Object.entries(options.headers ?? {})) headers[name.toLowerCase()] = value.trim();
  headers.host = hostHeader(options.url);
  headers["x-amz-date"] = amzDate;
  headers["x-amz-content-sha256"] = payloadHash;
  if (options.credentials.sessionToken) headers["x-amz-security-token"] = options.credentials.sessionToken;
  const signed = Object.keys(headers).sort();
  const canonicalHeaders = signed.map((name) => `${name}:${headers[name]}\n`).join("");
  const canonical = [options.method.toUpperCase(), canonicalPath(options.url), canonicalQuery(options.url), canonicalHeaders, signed.join(";"), payloadHash].join("\n");
  const scope = `${date}/${options.region}/${options.service}/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256Hex(canonical)].join("\n");
  const signature = createHmac("sha256", signingKey(options.credentials.secretAccessKey, date, options.region, options.service)).update(stringToSign, "utf8").digest("hex");
  headers.authorization = `AWS4-HMAC-SHA256 Credential=${options.credentials.accessKeyId}/${scope}, SignedHeaders=${signed.join(";")}, Signature=${signature}`;
  return headers;
}

/**
 * A presigned URL (query-string SigV4) for one request. The payload is unsigned, so the URL can be
 * handed to a browser that uploads or downloads the object itself.
 */
export function presignAwsUrl(options: {
  method: string;
  url: URL;
  region: string;
  service: string;
  credentials: AwsCredentials;
  expiresIn?: number;
  now?: Date;
}): string {
  const url = new URL(options.url.href);
  const { amzDate, date } = amzTimestamps(options.now);
  const scope = `${date}/${options.region}/${options.service}/aws4_request`;
  const expires = Math.max(1, Math.min(options.expiresIn ?? 900, 604800));
  url.searchParams.set("X-Amz-Algorithm", "AWS4-HMAC-SHA256");
  url.searchParams.set("X-Amz-Credential", `${options.credentials.accessKeyId}/${scope}`);
  url.searchParams.set("X-Amz-Date", amzDate);
  url.searchParams.set("X-Amz-Expires", String(expires));
  url.searchParams.set("X-Amz-SignedHeaders", "host");
  if (options.credentials.sessionToken) url.searchParams.set("X-Amz-Security-Token", options.credentials.sessionToken);
  const headers = { host: hostHeader(url) };
  const canonical = [options.method.toUpperCase(), canonicalPath(url), canonicalQuery(url), `host:${headers.host}\n`, "host", "UNSIGNED-PAYLOAD"].join("\n");
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256Hex(canonical)].join("\n");
  const signature = createHmac("sha256", signingKey(options.credentials.secretAccessKey, date, options.region, options.service)).update(stringToSign, "utf8").digest("hex");
  url.searchParams.set("X-Amz-Signature", signature);
  return url.href;
}

/** Credentials from the component properties, or from the usual AWS environment variables. */
export function awsCredentials(props: { accessKeyId?: string; secretAccessKey?: string; sessionToken?: string }): AwsCredentials | undefined {
  const accessKeyId = props.accessKeyId || process.env.AWS_ACCESS_KEY_ID || "";
  const secretAccessKey = props.secretAccessKey || process.env.AWS_SECRET_ACCESS_KEY || "";
  const sessionToken = props.sessionToken || process.env.AWS_SESSION_TOKEN || "";
  if (!accessKeyId || !secretAccessKey) return undefined;
  return sessionToken ? { accessKeyId, secretAccessKey, sessionToken } : { accessKeyId, secretAccessKey };
}
