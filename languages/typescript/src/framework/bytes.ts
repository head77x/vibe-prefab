// SPDX-License-Identifier: Apache-2.0
/** Bytes a message may carry: a view, a buffer, a list of byte values, or base64 (a data: URL is accepted). */
export type ByteSource = Uint8Array | ArrayBuffer | number[] | string;

/** Turn a message payload into a byte copy, or null when it is not bytes. */
export function decodeBytes(source: unknown): Uint8Array | null {
  if (source instanceof Uint8Array) return new Uint8Array(source);
  if (source instanceof ArrayBuffer) return new Uint8Array(source);
  if (ArrayBuffer.isView(source)) return new Uint8Array(source.buffer, source.byteOffset, source.byteLength);
  if (Array.isArray(source)) {
    if (!source.every((n) => typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 255)) return null;
    return Uint8Array.from(source);
  }
  if (typeof source !== "string") return null;
  const trimmed = source.trim();
  const body = trimmed.startsWith("data:") ? trimmed.slice(trimmed.indexOf(",") + 1) : trimmed;
  if (body === "") return new Uint8Array();
  try {
    const binary = atob(body.replace(/\s+/g, ""));
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}
