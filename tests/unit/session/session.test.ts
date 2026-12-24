import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { proxy } from "@/proxy";
import { isAllowedMutation, PRIVATE_NO_STORE } from "@/lib/session/http";
import { rateLimitKey, resolveRateSecret } from "@/lib/session/rate-limit";
import { generateToken, hashToken, sessionCookie } from "@/lib/session/token";

const APP = "https://vectorpath.example";
const h = (init: Record<string, string>) => new Headers(init);

describe("guest token", () => {
  it("is 32 random bytes in base64url and hashes to hex SHA-256", () => {
    const a = generateToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(a, "base64url")).toHaveLength(32);
    expect(generateToken()).not.toBe(a);
    const digest = hashToken(a);
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    expect(digest).not.toContain(a);
  });

  it("refuses malformed tokens instead of hashing them", () => {
    for (const bad of [undefined, "", "short", `${"a".repeat(43)}=`, `${"a".repeat(42)}!`, "a".repeat(44)]) expect(hashToken(bad)).toBeNull();
  });

  it("cookie is httpOnly/Lax/Path=/ and Secure with __Host- prefix except explicit local http", () => {
    const exp = new Date(0);
    expect(sessionCookie("https://x.example", "production", exp)).toEqual({ name: "__Host-vp_session", options: { httpOnly: true, sameSite: "lax", path: "/", secure: true, expires: exp } });
    expect(sessionCookie("http://localhost:3000", "production", exp).options.secure).toBe(true);
    expect(sessionCookie("http://localhost:3000", "development", exp)).toMatchObject({ name: "vp_session", options: { secure: false } });
  });
});

describe("same-origin mutation check", () => {
  it("allows safe methods regardless of origin", () => {
    expect(isAllowedMutation("GET", h({ origin: "https://evil.example" }), APP)).toBe(true);
    expect(isAllowedMutation("head", h({}), APP)).toBe(true);
  });

  it("accepts only the configured origin for unsafe methods", () => {
    for (const m of ["POST", "PUT", "PATCH", "DELETE"]) {
      expect(isAllowedMutation(m, h({ origin: APP }), APP)).toBe(true);
      expect(isAllowedMutation(m, h({ origin: "https://evil.example" }), APP)).toBe(false);
    }
    expect(isAllowedMutation("POST", h({ origin: "null" }), APP)).toBe(false);
    expect(isAllowedMutation("POST", h({ origin: "http://vectorpath.example" }), APP)).toBe(false); // scheme differs
    expect(isAllowedMutation("POST", h({ origin: "https://vectorpath.example:8443" }), APP)).toBe(false);
    expect(isAllowedMutation("POST", h({ origin: "https://vectorpath.example.evil.example" }), APP)).toBe(false);
  });

  it("never trusts Host and fails closed without Origin unless Sec-Fetch-Site is same-origin", () => {
    expect(isAllowedMutation("POST", h({ host: "evil.example", origin: "https://evil.example" }), APP)).toBe(false);
    expect(isAllowedMutation("POST", h({ host: "vectorpath.example" }), APP)).toBe(false);
    expect(isAllowedMutation("POST", h({ "sec-fetch-site": "cross-site" }), APP)).toBe(false);
    expect(isAllowedMutation("POST", h({ "sec-fetch-site": "same-site" }), APP)).toBe(false);
    expect(isAllowedMutation("POST", h({ "sec-fetch-site": "same-origin" }), APP)).toBe(true);
    expect(isAllowedMutation("POST", h({ origin: APP }), "not a url")).toBe(false);
  });
});

describe("proxy", () => {
  // Pin the configured origin so ambient NEXT_PUBLIC_APP_URL cannot change the outcome (review #4).
  beforeEach(() => vi.stubEnv("NEXT_PUBLIC_APP_URL", "http://localhost:3000"));
  afterEach(() => vi.unstubAllEnvs());

  const req = (method: string, path: string, headers: Record<string, string> = {}) =>
    new NextRequest(new URL(path, "http://localhost:3000"), { method, headers });

  it("rejects cross-origin mutations (including multipart) with a private 403 before any handler", async () => {
    const res = proxy(req("POST", "/api/profiles", { origin: "https://evil.example", "content-type": "multipart/form-data; boundary=x" }));
    expect(res.status).toBe(403);
    expect(res.headers.get("cache-control")).toBe(PRIVATE_NO_STORE["Cache-Control"]);
    expect(await res.json()).toEqual({ error: { code: "forbidden-origin", message: "Cross-origin request rejected." } });
    expect(proxy(req("DELETE", "/api/profiles/x", {})).status).toBe(403);
  });

  it("passes same-origin mutations and marks API responses no-store", () => {
    const ok = proxy(req("POST", "/api/profiles", { origin: "http://localhost:3000" }));
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toBe(PRIVATE_NO_STORE["Cache-Control"]);
    expect(proxy(req("GET", "/")).headers.get("cache-control")).toBeNull();
  });

  it("uses the configured origin, not the request host", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://vectorpath.example");
    expect(proxy(req("POST", "/api/profiles", { origin: "http://localhost:3000" })).status).toBe(403);
    expect(proxy(req("POST", "/api/profiles", { origin: "https://vectorpath.example" })).status).toBe(200);
  });
});

describe("rate-limit keys", () => {
  const SECRET = "s".repeat(32);

  it("are keyed HMACs that never contain the subject and separate actions/secrets", () => {
    const k = rateLimitKey(SECRET, "analysis:ip", "203.0.113.7");
    expect(k).toMatch(/^[0-9a-f]{64}$/);
    expect(k).not.toContain("203.0.113.7");
    expect(rateLimitKey(SECRET, "analysis:session", "203.0.113.7")).not.toBe(k);
    expect(rateLimitKey("t".repeat(32), "analysis:ip", "203.0.113.7")).not.toBe(k);
    expect(rateLimitKey(SECRET, "analysis:ip", "203.0.113.7")).toBe(k);
  });

  it("secret fails closed in live operation and never has a fixed default", () => {
    const local = { DATA_MODE: "fixtures", LLM_MODE: "mock" };
    expect(resolveRateSecret({ ...local, SESSION_SECRET: SECRET }, "development")).toBe(SECRET);
    expect(() => resolveRateSecret(local, "production")).toThrow(/SESSION_SECRET/);
    expect(() => resolveRateSecret({ ...local, LLM_MODE: "live" }, "development")).toThrow(/SESSION_SECRET/);
    expect(() => resolveRateSecret({ ...local, DATA_MODE: "live" }, "test")).toThrow(/SESSION_SECRET/);
    expect(() => resolveRateSecret({ ...local, SESSION_SECRET: "short" }, "production")).toThrow(/SESSION_SECRET/);
    const dev = resolveRateSecret(local, "development");
    expect(dev).toMatch(/^[0-9a-f]{64}$/);
    expect(resolveRateSecret(local, "development")).toBe(dev);
  });
});
