import "server-only";
import { createHmac, randomBytes } from "node:crypto";
import type { Db } from "@/lib/db/client";
import { incrementRateLimit } from "@/lib/db/rate-limits";

// Request-rate primitives (U04, architecture §6.2). Subjects (session id, client IP) are HMAC-SHA256'd with
// SESSION_SECRET before storage; rows expire with their window. A keyed hash is pseudonymous, not anonymous.

/** Initial defaults (architecture §6.2). The global analysis cap comes from CV_ANALYZE_DAILY_CAP. */
export const RATE_LIMITS = {
  analysisPerSession: { action: "analysis:session", limit: 5, windowMs: 3_600_000 },
  analysisPerIp: { action: "analysis:ip", limit: 40, windowMs: 86_400_000 },
} as const;

export type RateRule = { action: string; limit: number; windowMs: number };
export type RateDecision = { allowed: boolean; count: number; retryAfterSec: number };

const MIN_SECRET_LENGTH = 32;
let devSecret: string | undefined;

/**
 * The HMAC key. Live operation (production or any live mode) fails closed without a ≥32-character
 * SESSION_SECRET. Local fixture/mock development without one gets a random per-process key: counters reset
 * on restart, but no guessable or shared default ever exists.
 */
export function resolveRateSecret(env: { SESSION_SECRET?: string; DATA_MODE: string; LLM_MODE: string }, nodeEnv: string | undefined): string {
  if (env.SESSION_SECRET !== undefined && env.SESSION_SECRET.length >= MIN_SECRET_LENGTH) return env.SESSION_SECRET;
  const live = nodeEnv === "production" || env.DATA_MODE === "live" || env.LLM_MODE === "live";
  if (live) throw new Error(`SESSION_SECRET (≥${MIN_SECRET_LENGTH} characters) is required for live operation.`);
  devSecret ??= randomBytes(32).toString("hex");
  return devSecret;
}

export function rateLimitKey(secret: string, action: string, subject: string): string {
  return createHmac("sha256", secret).update(`${action}\u0000${subject}`, "utf8").digest("hex");
}

/** Counts this request in the current UTC-aligned fixed window; denied requests still count. */
export async function checkRateLimit(db: Db, secret: string, rule: RateRule, subject: string, now: Date): Promise<RateDecision> {
  const start = Math.floor(now.getTime() / rule.windowMs) * rule.windowMs;
  const end = start + rule.windowMs;
  const count = await incrementRateLimit(db, rateLimitKey(secret, rule.action, subject), new Date(start), new Date(end));
  return { allowed: count <= rule.limit, count, retryAfterSec: count <= rule.limit ? 0 : Math.ceil((end - now.getTime()) / 1000) };
}
