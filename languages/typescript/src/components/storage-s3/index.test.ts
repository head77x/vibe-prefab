// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type Server } from "node:http";
import { test } from "node:test";
import { createTestProgram } from "../../framework/testing.js";
import { runStorageConformance } from "../../interfaces/storage.testkit.js";
import { StorageS3 } from "./index.js";

function readBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

/** A tiny path-style S3 server: PUT, GET, HEAD, DELETE, Range, and ListObjectsV2. */
async function startS3Mock(): Promise<{ endpoint: string }> {
  const objects = new Map<string, Buffer>();
  const server: Server = createServer((req, res) => {
    void (async () => {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      const parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
      const key = parts.slice(1).join("/");
      const method = (req.method ?? "GET").toUpperCase();
      if (parts.length === 1 && method === "GET" && url.searchParams.get("list-type") === "2") {
        const prefix = url.searchParams.get("prefix") ?? "";
        const keys = [...objects.keys()].filter((name) => name.startsWith(prefix)).sort();
        const body = `<?xml version="1.0"?><ListBucketResult>${keys.map((name) => `<Contents><Key>${name}</Key></Contents>`).join("")}<IsTruncated>false</IsTruncated></ListBucketResult>`;
        res.writeHead(200, { "content-type": "application/xml" });
        res.end(body);
        return;
      }
      if (!key) {
        res.writeHead(404);
        res.end();
        return;
      }
      if (method === "PUT") {
        objects.set(key, await readBody(req));
        res.writeHead(200);
        res.end();
        return;
      }
      const stored = objects.get(key);
      if (method === "HEAD") {
        if (!stored) {
          res.writeHead(404);
          res.end();
          return;
        }
        res.writeHead(200, { "content-length": String(stored.length) });
        res.end();
        return;
      }
      if (method === "DELETE") {
        objects.delete(key);
        res.writeHead(204);
        res.end();
        return;
      }
      if (method === "GET") {
        if (!stored) {
          res.writeHead(404);
          res.end("missing");
          return;
        }
        const range = /^bytes=(\d+)-(\d+)$/.exec(req.headers.range ?? "");
        if (range) {
          const start = Number(range[1]);
          const end = Math.min(Number(range[2]), stored.length - 1);
          const slice = stored.subarray(start, end + 1);
          res.writeHead(206, { "content-length": String(slice.length), "content-range": `bytes ${start}-${end}/${stored.length}` });
          res.end(slice);
          return;
        }
        res.writeHead(200, { "content-length": String(stored.length) });
        res.end(stored);
        return;
      }
      res.writeHead(405);
      res.end();
    })();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  server.unref();
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  return { endpoint: `http://127.0.0.1:${port}` };
}

runStorageConformance("storage-s3", StorageS3, async () => {
  const mock = await startS3Mock();
  return { bucket: "prefab", endpoint: mock.endpoint, region: "us-east-1", accessKeyId: "AKIDEXAMPLE", secretAccessKey: "secret", forcePathStyle: true };
});

test("storage-s3: presign answers a URL for one key", async () => {
  const mock = await startS3Mock();
  const t = createTestProgram([{ id: "store", components: [{ key: "storage", type: StorageS3, props: { bucket: "prefab", endpoint: mock.endpoint, accessKeyId: "AKIDEXAMPLE", secretAccessKey: "secret" } }] }]);
  await t.request({ thing: "store", component: "storage" }, "presign", { key: "notes", expiresIn: 60, reply: t.replyTo("signed") });
  const url = String(t.payloads("signed")[0]?.url);
  assert.match(url, /X-Amz-Signature=/);
  assert.match(url, /\/prefab\/notes/);
});
