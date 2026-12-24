import "server-only";
import { getEnv } from "@/lib/config/env";
import type { Db } from "@/lib/db/client";
import { reserveBudget, type BudgetWindow } from "@/lib/db/api-cache";

// Provider budget policy (U05, architecture §4.1/§4.2/§12.1, D19/D24). Caps are resolved HERE from validated
// configuration by provider id — callers cannot supply their own — and unknown providers are denied.
// UTC calendar windows; each dispatched attempt (first try or retry, success or failure/429) consumes one
// reservation, and nothing is ever released.

export type WindowKind = "minute" | "day" | "week" | "month";
export type Caps = Partial<Record<WindowKind, number>>;

/** Budgeted providers. `gemini-unpaid` = offline public tasks only, 10 requests/minute (§12.1, D19). */
export const BUDGETED_PROVIDERS = ["adzuna", "gemini-unpaid"] as const;
export type BudgetedProvider = (typeof BUDGETED_PROVIDERS)[number];

export const MAX_ATTEMPTS = 3;

/** UTC start of the window containing `now`. Weeks start Monday 00:00 UTC (ISO). */
export function windowStart(kind: WindowKind, now: Date): Date {
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  const d = now.getUTCDate();
  switch (kind) {
    case "minute":
      return new Date(Math.floor(now.getTime() / 60_000) * 60_000);
    case "day":
      return new Date(Date.UTC(y, m, d));
    case "week":
      return new Date(Date.UTC(y, m, d - ((now.getUTCDay() + 6) % 7)));
    case "month":
      return new Date(Date.UTC(y, m, 1));
  }
}

type CapEnv = { ADZUNA_LIMIT_MINUTE: number; ADZUNA_LIMIT_DAY: number; ADZUNA_LIMIT_WEEK: number; ADZUNA_LIMIT_MONTH: number };

/** Effective caps per provider; the env schema already bounds Adzuna values by the owner caps (20/200/900/2300). */
export function providerCaps(provider: string, env: CapEnv): Caps | null {
  switch (provider) {
    case "adzuna":
      return { minute: env.ADZUNA_LIMIT_MINUTE, day: env.ADZUNA_LIMIT_DAY, week: env.ADZUNA_LIMIT_WEEK, month: env.ADZUNA_LIMIT_MONTH };
    case "gemini-unpaid":
      return { minute: 10 };
    default:
      return null;
  }
}

export function budgetWindows(caps: Caps, now: Date): BudgetWindow[] {
  const kinds: readonly WindowKind[] = ["minute", "day", "week", "month"];
  return kinds.flatMap((kind) => {
    const limit = caps[kind];
    return limit === undefined ? [] : [{ window: kind, windowStart: windowStart(kind, now), limit }];
  });
}

/** Atomically reserves one call in every window of the provider's caps; false = a cap is reached or the provider is unknown. */
export async function reserveCall(db: Db, provider: string, now: Date): Promise<boolean> {
  const caps = providerCaps(provider, getEnv());
  return caps === null ? false : reserveBudget(db, provider, budgetWindows(caps, now));
}

/** Thrown by an integration's call for failures a retry cannot fix (validation, abort): no further attempt is made. */
export class NonRetryableError extends Error {}

export type BudgetedResult<T> = { ok: true; value: T; attempts: number } | { ok: false; reason: "budget-exhausted" | "upstream-failed"; attempts: number };

/**
 * Runs `call` up to `maxAttempts` (1–3) times. A reservation is taken before every dispatch, so retries consume
 * quota; a denied reservation stops immediately. A NonRetryableError is rethrown at once (its dispatched slot
 * stays used; no retry slot is taken). Backoff/timeouts belong to the integration's `call`.
 */
export async function callWithBudget<T>(
  db: Db,
  opts: { provider: string; maxAttempts: number; clock: () => Date; call: (attempt: number) => Promise<T> },
): Promise<BudgetedResult<T>> {
  if (!Number.isInteger(opts.maxAttempts) || opts.maxAttempts < 1 || opts.maxAttempts > MAX_ATTEMPTS) {
    throw new RangeError(`maxAttempts must be an integer from 1 to ${MAX_ATTEMPTS}`);
  }
  let attempts = 0;
  while (attempts < opts.maxAttempts) {
    if (!(await reserveCall(db, opts.provider, opts.clock()))) return { ok: false, reason: "budget-exhausted", attempts };
    attempts += 1;
    try {
      return { ok: true, value: await opts.call(attempts), attempts };
    } catch (error) {
      if (error instanceof NonRetryableError) throw error;
      // Upstream failure: the slot stays used; try again only if attempts remain.
    }
  }
  return { ok: false, reason: "upstream-failed", attempts };
}
