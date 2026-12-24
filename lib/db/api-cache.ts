import "server-only";
import type { Db } from "./client";
import { Prisma } from "./generated/client";

// Public provider cache and atomic provider budgets (U05, architecture §4.2, I09). Public cache rows never
// hold personal data; keys are digests built in lib/cache. A cache read never changes fetchedAt.

export type ApiCacheRow = { key: string; provider: string; payload: unknown; mode: string; fetchedAt: Date; expiresAt: Date };

export async function getApiCache(db: Db, key: string): Promise<ApiCacheRow | null> {
  return db.apiCache.findUnique({ where: { key } });
}

/** Stores a fresh successful fetch; fetchedAt is the time of that fetch, never of a later read. */
export async function putApiCache(db: Db, row: { key: string; provider: string; payload: Prisma.InputJsonValue; mode: "live" | "fixture"; fetchedAt: Date; expiresAt: Date }): Promise<void> {
  const { key, ...rest } = row;
  await db.apiCache.upsert({ where: { key }, create: row, update: rest });
}

export type BudgetWindow = { window: string; windowStart: Date; limit: number };

/** SQLSTATE 22012: raised on purpose below when any window is full, aborting the whole statement. */
function isDenial(error: unknown): boolean {
  const text = error instanceof Error ? `${error.message} ${String(error.cause ?? "")}` : String(error);
  return /22012|division by zero/.test(text);
}

/**
 * Reserves one call in every window, all-or-nothing, in ONE statement (one round trip, implicit transaction).
 * Each window is a data-modifying CTE doing a conditional upsert (`used < limit`) that row-locks its counter, so
 * concurrent callers can never exceed a cap. The final SELECT divides by the product of the per-window row
 * counts: if any window was full its CTE returns no row, the division by zero aborts the statement and every
 * increment in it rolls back. Windows are always listed in the same order, so concurrent statements lock rows
 * in the same order. There is deliberately no release: a dispatched call (including a failed/429 one) keeps
 * its slot. Holding the lock for one round trip instead of a multi-statement transaction is what keeps bursts fast.
 */
export async function reserveBudget(db: Db, provider: string, windows: readonly BudgetWindow[]): Promise<boolean> {
  if (windows.length === 0 || windows.some((w) => !Number.isInteger(w.limit) || w.limit < 1)) return false;
  const ordered = [...windows].sort((a, b) => a.window.localeCompare(b.window));
  const ctes = ordered.map((w, i) => Prisma.sql`${Prisma.raw(`w${i}`)} AS (
      INSERT INTO "ApiBudget" ("provider", "window", "windowStart", "used") VALUES (${provider}, ${w.window}, ${w.windowStart}, 1)
      ON CONFLICT ("provider", "window", "windowStart") DO UPDATE SET "used" = "ApiBudget"."used" + 1
        WHERE "ApiBudget"."used" < ${w.limit}
      RETURNING 1)`);
  const product = Prisma.join(ordered.map((_, i) => Prisma.raw(`(SELECT count(*) FROM w${i})`)), " * ");
  try {
    await db.$queryRaw(Prisma.sql`WITH ${Prisma.join(ctes, ", ")} SELECT (1 / (${product}))::int AS ok`);
    return true;
  } catch (error) {
    if (isDenial(error)) return false;
    throw error;
  }
}

export async function getBudgetUsed(db: Db, provider: string, window: string, windowStart: Date): Promise<number> {
  const row = await db.apiBudget.findUnique({ where: { provider_window_windowStart: { provider, window, windowStart } } });
  return row?.used ?? 0;
}
