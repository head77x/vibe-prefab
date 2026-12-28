// SPDX-License-Identifier: Apache-2.0
import { Component, type Reply } from "../../framework/component.js";

const encoder = new TextEncoder();

/**
 * Password hashing, HMAC-SHA256 JWTs, and session checks for tenant and role permissions.
 * Uses Web Crypto, so the same component runs in the browser and in Node.
 *
 * @tags auth, session, security
 */
export class AuthSession extends Component {
  /** HMAC secret for signing tokens. */
  secret = "";
  issuer = "";
  audience = "";
  /** Token lifetime in seconds when sign is not given expiresIn. */
  expiresIn = 3600;
  /** PBKDF2 iterations. */
  iterations = 100000;
  tenantClaim = "tenant";
  rolesClaim = "roles";
  permissionsClaim = "permissions";
  /** Role name -> permissions that role grants. */
  rolePermissions: Record<string, string[]> = {};

  /**
   * Hash a password with PBKDF2-SHA256.
   * @replies hash: string - The stored hash, including salt and iteration count.
   */
  hashPassword({ password, reply }: { password: string; reply?: Reply }): void {
    this.#run(reply, async () => ({ hash: await hashPassword(password, this.iterations) }));
  }

  /**
   * Check a password against a hash from hashPassword.
   * @replies ok: boolean - True when the password matches.
   */
  verifyPassword({ password, hash, reply }: { password: string; hash: string; reply?: Reply }): void {
    this.#run(reply, async () => ({ ok: await verifyPassword(password, hash) }));
  }

  /**
   * Sign claims as an HMAC-SHA256 JWT.
   * @replies token: string - The signed token.
   */
  sign({ claims, expiresIn = this.expiresIn, reply }: { claims: Record<string, unknown>; expiresIn?: number; reply?: Reply }): void {
    this.#run(reply, async () => {
      if (!this.secret) throw new Error("secret is empty.");
      const now = Math.floor(Date.now() / 1000);
      const payload = { ...claims, iat: now, exp: now + expiresIn, ...(this.issuer ? { iss: this.issuer } : {}), ...(this.audience ? { aud: this.audience } : {}) };
      return { token: await signJwt(payload, this.secret) };
    });
  }

  /**
   * Verify a token and answer its claims.
   * @replies claims: Record<string, unknown> - The verified claims.
   */
  verify({ token, reply }: { token: string; reply?: Reply }): void {
    this.#run(reply, async () => ({ claims: await this.#claims(token) }));
  }

  /**
   * Check a token and, when asked, its tenant, role, and permission.
   * @replies allowed: boolean - True when the token is valid and every requested check passes.
   * @replies claims: Record<string, unknown> - The verified claims, when the token is valid.
   */
  check({ token, tenant, role, permission, reply }: { token: string; tenant?: string; role?: string; permission?: string; reply?: Reply }): void {
    this.#run(reply, async () => {
      const claims = await this.#claims(token);
      const roles = stringList(claims[this.rolesClaim]);
      const permissions = new Set([...stringList(claims[this.permissionsClaim]), ...roles.flatMap((name) => this.rolePermissions[name] ?? [])]);
      const allowed =
        (tenant === undefined || claims[this.tenantClaim] === tenant) &&
        (role === undefined || roles.includes(role)) &&
        (permission === undefined || permissions.has(permission));
      return { allowed, claims };
    });
  }

  async #claims(token: string): Promise<Record<string, unknown>> {
    if (!this.secret) throw new Error("secret is empty.");
    const claims = await verifyJwt(token, this.secret);
    const now = Math.floor(Date.now() / 1000);
    if (typeof claims.exp === "number" && claims.exp <= now) throw new Error("Token expired.");
    if (typeof claims.nbf === "number" && claims.nbf > now) throw new Error("Token is not yet valid.");
    if (this.issuer && claims.iss !== this.issuer) throw new Error("Token issuer does not match.");
    if (this.audience && claims.aud !== this.audience) throw new Error("Token audience does not match.");
    return claims;
  }

  #run(reply: Reply | undefined, work: () => Promise<Record<string, unknown>>): void {
    this.defer(
      work().then(
        (answer) => this.reply(reply, answer),
        (failure: unknown) => this.reply(reply, { error: failure instanceof Error ? failure.message : String(failure) }),
      ),
    );
  }
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : typeof value === "string" ? [value] : [];
}

function b64url(bytes: Uint8Array): string {
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromB64url(text: string): Uint8Array {
  const padded = text.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((text.length + 3) % 4);
  const raw = atob(padded);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function hashPassword(password: string, iterations: number): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const bits = await pbkdf2(password, salt, iterations);
  return `pbkdf2$sha256$${iterations}$${b64url(salt)}$${b64url(bits)}`;
}

async function verifyPassword(password: string, hash: string): Promise<boolean> {
  const parts = hash.split("$");
  if (parts.length !== 5 || parts[0] !== "pbkdf2" || parts[1] !== "sha256") return false;
  const iterations = Number(parts[2]);
  const salt = fromB64url(parts[3] ?? "");
  const expected = fromB64url(parts[4] ?? "");
  const actual = await pbkdf2(password, salt, iterations);
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) diff |= (actual[i] ?? 0) ^ (expected[i] ?? 0);
  return diff === 0;
}

async function pbkdf2(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations }, key, 256);
  return new Uint8Array(bits);
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

async function signJwt(claims: Record<string, unknown>, secret: string): Promise<string> {
  const header = b64url(encoder.encode(JSON.stringify({ alg: "HS256", typ: "JWT" })));
  const payload = b64url(encoder.encode(JSON.stringify(claims)));
  const data = `${header}.${payload}`;
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(secret), encoder.encode(data)));
  return `${data}.${b64url(signature)}`;
}

async function verifyJwt(token: string, secret: string): Promise<Record<string, unknown>> {
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("Token is not a JWT.");
  const [header, payload, signature] = parts as [string, string, string];
  const parsed = JSON.parse(new TextDecoder().decode(fromB64url(header))) as { alg?: string };
  if (parsed.alg !== "HS256") throw new Error("Token algorithm is not HS256.");
  const ok = await crypto.subtle.verify("HMAC", await hmacKey(secret), fromB64url(signature) as BufferSource, encoder.encode(`${header}.${payload}`));
  if (!ok) throw new Error("Token signature is not valid.");
  return JSON.parse(new TextDecoder().decode(fromB64url(payload))) as Record<string, unknown>;
}

export default AuthSession;
