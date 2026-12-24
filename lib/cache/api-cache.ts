import "server-only";
import { createHash } from "node:crypto";
import type { z } from "zod";
import type { Db } from "@/lib/db/client";
import { getApiCache, putApiCache } from "@/lib/db/api-cache";
import type { Prisma } from "@/lib/db/generated/client";
import { callWithBudget } from "./budget";

// Dated public-cache orchestration (U05, architecture §4.2, I04/I09/I11):
// fresh lawful cache → budgeted live request → permissible stale cache → recorded fixture → unavailable.
// Every outcome carries its real original fetch date and mode; nothing is re-dated on read.

const DAY_MS = 86_400_000;

/**
 * Per-source freshness policy (architecture §4.2; policy settings, not license permissions). `ttlMs` = served
 * as fresh; `staleMaxMs` = oldest original fetch age a fallback may have (listing links >7 days and market
 * snapshots >30 days are unavailable). §4.2 sets no fetch-age limit for macro records: their observation-year
 * (≤5 years) check is a separate scoring rule in U11, so a cached macro record stays usable with its real date.
 */
export const CACHE_POLICY = {
  listings: { ttlMs: DAY_MS, staleMaxMs: 7 * DAY_MS },
  marketStats: { ttlMs: 7 * DAY_MS, staleMaxMs: 30 * DAY_MS },
  macro: { ttlMs: 30 * DAY_MS, staleMaxMs: Number.POSITIVE_INFINITY },
} as const;
export type CacheSource = keyof typeof CACHE_POLICY;

/** Public cache key: provider-namespaced digest of the public request parameters (no personal data allowed in). */
export function apiCacheKey(provider: string, params: Record<string, string | number | boolean>): string {
  const canonical = JSON.stringify([provider, Object.keys(params).sort().map((k) => [k, params[k]])]);
  return `${provider}:${createHash("sha256").update(canonical, "utf8").digest("hex")}`;
}

export type CacheOutcome<T> =
  | { status: "fresh-cache" | "stale-cache"; payload: T; mode: "live" | "fixture"; fetchedAt: Date }
  | { status: "live"; payload: T; mode: "live"; fetchedAt: Date }
  | { status: "fixture"; payload: T; mode: "fixture"; fetchedAt: Date }
  | { status: "unavailable"; reason: "live-disabled" | "budget-exhausted" | "upstream-failed" };

export type ReadThroughOptions<T> = {
  provider: string;
  key: string;
  schema: z.ZodType<T>;
  source: CacheSource;
  clock: () => Date;
  /** Budgeted live fetch; caps come from the provider id (lib/cache/budget), never from the caller. */
  live?: { maxAttempts: number; fetch: (attempt: number) => Promise<T> };
  /** A lawful recorded fixture with its original recording date. */
  fixture?: { payload: T; fetchedAt: Date };
};

export async function readThrough<T extends Prisma.InputJsonValue>(db: Db, o: ReadThroughOptions<T>): Promise<CacheOutcome<T>> {
  if (!o.key.startsWith(`${o.provider}:`)) throw new Error("cache key is not namespaced to its provider");
  const { ttlMs, staleMaxMs } = CACHE_POLICY[o.source];
  const now = o.clock();
  const row = await getApiCache(db, o.key);
  const parsed = row && row.provider === o.provider && (row.mode === "live" || row.mode === "fixture") ? o.schema.safeParse(row.payload) : null;
  const cached = row && parsed?.success ? { payload: parsed.data, mode: row.mode === "live" ? "live" as const : "fixture" as const, fetchedAt: row.fetchedAt, expiresAt: row.expiresAt } : null;

  if (cached && now < cached.expiresAt) return { status: "fresh-cache", payload: cached.payload, mode: cached.mode, fetchedAt: cached.fetchedAt };

  let failure: "live-disabled" | "budget-exhausted" | "upstream-failed" = "live-disabled"; // no live source configured
  if (o.live) {
    const result = await callWithBudget(db, { provider: o.provider, maxAttempts: o.live.maxAttempts, clock: o.clock, call: o.live.fetch });
    if (result.ok) {
      const valid = o.schema.safeParse(result.value);
      if (valid.success) {
        const fetchedAt = o.clock();
        await putApiCache(db, { key: o.key, provider: o.provider, payload: valid.data, mode: "live", fetchedAt, expiresAt: new Date(fetchedAt.getTime() + ttlMs) });
        return { status: "live", payload: valid.data, mode: "live", fetchedAt };
      }
      failure = "upstream-failed"; // invalid payload is a failure, never a plausible replacement
    } else {
      failure = result.reason;
    }
  }

  if (cached && now.getTime() - cached.fetchedAt.getTime() <= staleMaxMs) {
    return { status: "stale-cache", payload: cached.payload, mode: cached.mode, fetchedAt: cached.fetchedAt };
  }
  if (o.fixture) return { status: "fixture", payload: o.fixture.payload, mode: "fixture", fetchedAt: o.fixture.fetchedAt };
  return { status: "unavailable", reason: failure };
}
