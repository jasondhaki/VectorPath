import "server-only";
import type { Db } from "./client";

// Fixed-window request counters (U04, architecture §6.2). Keys are HMAC digests produced by lib/session;
// raw IPs, tokens or user ids never reach this table.

/** Atomically counts one hit in the window and returns the new count (one statement; concurrent-safe). */
export async function incrementRateLimit(db: Db, key: string, windowStart: Date, expiresAt: Date): Promise<number> {
  const rows = await db.$queryRaw<{ count: number }[]>`
    INSERT INTO "RateLimit" ("key", "windowStart", "count", "expiresAt") VALUES (${key}, ${windowStart}, 1, ${expiresAt})
    ON CONFLICT ("key", "windowStart") DO UPDATE SET "count" = "RateLimit"."count" + 1
    RETURNING "count"`;
  const count = rows[0]?.count;
  if (count === undefined) throw new Error("rate-limit increment returned no row");
  return count;
}
