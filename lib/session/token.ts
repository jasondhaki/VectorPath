import "server-only";
import { createHash, randomBytes } from "node:crypto";

// Guest token and cookie policy (architecture §6.1). The raw token lives only in the httpOnly cookie; the
// database stores its SHA-256 digest. A 256-bit random token needs no slow hash or secret pepper.

export const SESSION_TTL_MS = 30 * 86_400_000;
/** Guest profiles expire after 30 days of inactivity or with their session, whichever comes first. */
export const PROFILE_INACTIVITY_MS = 30 * 86_400_000;

const TOKEN_FORMAT = /^[A-Za-z0-9_-]{43}$/; // 32 bytes, base64url, unpadded

export function generateToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Hex SHA-256 of a well-formed token; null for anything that is not one (never queried). */
export function hashToken(token: string | undefined): string | null {
  if (token === undefined || !TOKEN_FORMAT.test(token)) return null;
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export type CookieSpec = {
  name: string;
  options: { httpOnly: true; sameSite: "lax"; path: "/"; secure: boolean; expires: Date };
};

/**
 * Secure everywhere except explicit local HTTP development. Secure cookies use the `__Host-` prefix, which
 * browsers only accept with Secure, Path=/ and no Domain.
 */
export function sessionCookie(appUrl: string, nodeEnv: string | undefined, expires: Date): CookieSpec {
  const secure = nodeEnv === "production" || new URL(appUrl).protocol === "https:";
  return { name: secure ? "__Host-vp_session" : "vp_session", options: { httpOnly: true, sameSite: "lax", path: "/", secure, expires } };
}
