import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { apiCacheKey, CACHE_POLICY, readThrough } from "@/lib/cache/api-cache";
import { callWithBudget, NonRetryableError, reserveCall, windowStart } from "@/lib/cache/budget";
import { getGeneralModelCache, getPersonalModelCache, putGeneralModelCache, putPersonalModelCache, recordModelCall } from "@/lib/cache/model-cache";
import type { Db } from "@/lib/db/client";
import { getBudgetUsed } from "@/lib/db/api-cache";
import { createGuestProfile, revokeGuestSession, startGuestSession } from "@/lib/session/access";
import { SETUP_TIMEOUT_MS, setupTestDb } from "../setup/integration-db";

// U05 acceptance: concurrent reservations never exceed the effective caps (Adzuna 20/min, 200/day — D24;
// unpaid Gemini 10/min — D19), retries consume quota, stale fallback keeps its original fetched date, personal
// cache keys cannot collide across profiles, telemetry holds no content (I09, architecture §4.2/§10).
// Budgets are global per provider, so every test uses its own UTC month (own minute/day/week/month windows).
// Synthetic payloads only; no network.
let db: Db;
beforeAll(async () => {
  // Pin the owner caps so a developer's .env.local cannot change the expected counts.
  vi.stubEnv("ADZUNA_LIMIT_MINUTE", "20");
  vi.stubEnv("ADZUNA_LIMIT_DAY", "200");
  vi.stubEnv("ADZUNA_LIMIT_WEEK", "900");
  vi.stubEnv("ADZUNA_LIMIT_MONTH", "2300");
  db = await setupTestDb();
}, SETUP_TIMEOUT_MS);
afterAll(async () => {
  vi.unstubAllEnvs();
  await db?.$disconnect();
});

const fixed = (iso: string) => () => new Date(iso);
const fill = (provider: string, count: number, now: Date) => Promise.all(Array.from({ length: count }, () => reserveCall(db, provider, now)));
const used = (provider: string, kind: "minute" | "day" | "week" | "month", now: Date) => getBudgetUsed(db, provider, kind, windowStart(kind, now));

describe("atomic multi-window budgets (caps resolved from config by provider)", () => {
  it("60 concurrent Adzuna reservations allow exactly 20 in one minute, counted in every window", async () => {
    const now = new Date("2026-01-14T10:00:30.000Z");
    expect((await fill("adzuna", 60, now)).filter(Boolean)).toHaveLength(20);
    for (const kind of ["minute", "day", "week", "month"] as const) expect(await used("adzuna", kind, now)).toBe(20);
  });

  it("the 200/day cap holds across minutes; a denial in a fresh minute rolls back that minute's increment; next UTC day resets", async () => {
    let allowed = 0;
    for (let minute = 0; minute < 11; minute += 1) {
      allowed += (await fill("adzuna", 20, new Date(Date.UTC(2026, 1, 18, 23, 40 + minute, 0)))).filter(Boolean).length;
    }
    expect(allowed).toBe(200); // the 11th minute got 0 of 20: the day cap bound first
    const fresh = new Date("2026-02-18T23:58:00.000Z");
    expect(await reserveCall(db, "adzuna", fresh)).toBe(false);
    expect(await used("adzuna", "minute", fresh)).toBe(0); // no partial increment survived the denial
    expect(await used("adzuna", "minute", new Date("2026-02-18T23:50:00.000Z"))).toBe(0);
    const nextDay = new Date("2026-02-19T00:00:00.000Z");
    expect(await reserveCall(db, "adzuna", nextDay)).toBe(true);
    expect(await used("adzuna", "week", nextDay)).toBe(201);
  });

  it("unpaid Gemini is capped at 10 per minute; unknown providers are denied without writing", async () => {
    const now = new Date("2026-03-11T09:00:00.000Z");
    expect((await fill("gemini-unpaid", 25, now)).filter(Boolean)).toHaveLength(10);
    expect(await reserveCall(db, "made-up-provider", now)).toBe(false);
    expect(await db.apiBudget.count({ where: { provider: "made-up-provider" } })).toBe(0);
  });

  it("retries each consume a reservation; failed/429 calls are never released; a cap mid-retry stops", async () => {
    const now = "2026-04-15T11:00:00.000Z";
    let dispatched = 0;
    const failing = await callWithBudget(db, { provider: "adzuna", maxAttempts: 3, clock: fixed(now), call: async () => {
      dispatched += 1;
      throw new Error("HTTP 429");
    } });
    expect(failing).toEqual({ ok: false, reason: "upstream-failed", attempts: 3 });
    expect(dispatched).toBe(3);
    expect(await used("adzuna", "minute", new Date(now))).toBe(3);

    const ok = await callWithBudget(db, { provider: "adzuna", maxAttempts: 3, clock: fixed(now), call: async (a) => (a < 2 ? Promise.reject(new Error("timeout")) : "done") });
    expect(ok).toEqual({ ok: true, value: "done", attempts: 2 });
    expect(await used("adzuna", "minute", new Date(now))).toBe(5);

    await fill("adzuna", 14, new Date(now)); // 19 of 20 used
    const capped = await callWithBudget(db, { provider: "adzuna", maxAttempts: 3, clock: fixed(now), call: async () => Promise.reject(new Error("500")) });
    expect(capped).toEqual({ ok: false, reason: "budget-exhausted", attempts: 1 });
    expect(await used("adzuna", "minute", new Date(now))).toBe(20);
  });

  it("a NonRetryableError is rethrown after one dispatch, and attempts are bounded to 1–3", async () => {
    const now = "2026-05-13T08:00:00.000Z";
    let dispatched = 0;
    await expect(callWithBudget(db, { provider: "adzuna", maxAttempts: 3, clock: fixed(now), call: async () => {
      dispatched += 1;
      throw new NonRetryableError("invalid request");
    } })).rejects.toBeInstanceOf(NonRetryableError);
    expect(dispatched).toBe(1);
    expect(await used("adzuna", "minute", new Date(now))).toBe(1);
    for (const maxAttempts of [0, 4, 1.5]) {
      await expect(callWithBudget(db, { provider: "adzuna", maxAttempts, clock: fixed(now), call: async () => 1 })).rejects.toThrow(RangeError);
    }
    expect(await used("adzuna", "minute", new Date(now))).toBe(1);
  });
});

describe("dated read-through cache", () => {
  const schema = z.object({ count: z.number().int().nonnegative() });
  const T0 = "2026-06-01T08:00:00.000Z";
  const base = (key: string, source: "listings" | "marketStats" = "marketStats") => ({ provider: "adzuna", key, schema, source });
  const DAY = 86_400_000;

  it("live fetch stores its fetch time; fresh reads return it unchanged without a call", async () => {
    const key = apiCacheKey("adzuna", { q: "electrician" });
    const live = await readThrough(db, { ...base(key), clock: fixed(T0), live: { maxAttempts: 1, fetch: async () => ({ count: 7 }) } });
    expect(live).toEqual({ status: "live", payload: { count: 7 }, mode: "live", fetchedAt: new Date(T0) });
    let calls = 0;
    const fresh = await readThrough(db, { ...base(key), clock: fixed("2026-06-01T20:00:00.000Z"), live: { maxAttempts: 1, fetch: async () => ({ count: (calls += 1) }) } });
    expect(fresh).toEqual({ status: "fresh-cache", payload: { count: 7 }, mode: "live", fetchedAt: new Date(T0) });
    expect(calls).toBe(0);
  });

  it("stale fallback after upstream failure or an exhausted budget keeps the original date; the row is not re-dated", async () => {
    const key = apiCacheKey("adzuna", { q: "teacher" });
    await readThrough(db, { ...base(key), clock: fixed(T0), live: { maxAttempts: 1, fetch: async () => ({ count: 3 }) } });
    const later = "2026-06-10T08:00:00.000Z";
    const stale = await readThrough(db, { ...base(key), clock: fixed(later), live: { maxAttempts: 2, fetch: async () => Promise.reject(new Error("503")) } });
    expect(stale).toEqual({ status: "stale-cache", payload: { count: 3 }, mode: "live", fetchedAt: new Date(T0) });
    expect((await db.apiCache.findUnique({ where: { key } }))?.fetchedAt).toEqual(new Date(T0));
    expect(await used("adzuna", "minute", new Date(later))).toBe(2);
    await fill("adzuna", 18, new Date(later)); // minute now full
    let calls = 0;
    const exhausted = await readThrough(db, { ...base(key), clock: fixed(later), live: { maxAttempts: 1, fetch: async () => ({ count: (calls += 99) }) } });
    expect(exhausted).toEqual({ status: "stale-cache", payload: { count: 3 }, mode: "live", fetchedAt: new Date(T0) });
    expect(calls).toBe(0);
  });

  it("serves stale at exactly the source's stale limit and not 1 ms later (listings 7 d, market 30 d)", async () => {
    expect(CACHE_POLICY.listings.staleMaxMs).toBe(7 * DAY);
    expect(CACHE_POLICY.marketStats.staleMaxMs).toBe(30 * DAY);
    for (const source of ["listings", "marketStats"] as const) {
      const key = apiCacheKey("adzuna", { q: `boundary-${source}` });
      const t0 = new Date("2026-06-02T00:00:00.000Z");
      await readThrough(db, { ...base(key, source), clock: () => t0, live: { maxAttempts: 1, fetch: async () => ({ count: 1 }) } });
      const edge = new Date(t0.getTime() + CACHE_POLICY[source].staleMaxMs);
      expect(await readThrough(db, { ...base(key, source), clock: () => edge })).toEqual({ status: "stale-cache", payload: { count: 1 }, mode: "live", fetchedAt: t0 });
      expect(await readThrough(db, { ...base(key, source), clock: () => new Date(edge.getTime() + 1) })).toEqual({ status: "unavailable", reason: "live-disabled" });
    }
  });

  it("too-old cache is not served; a recorded fixture keeps its own date; otherwise unavailable with the real reason", async () => {
    const key = apiCacheKey("adzuna", { q: "nurse" });
    await readThrough(db, { ...base(key), clock: fixed(T0), live: { maxAttempts: 1, fetch: async () => ({ count: 1 }) } });
    const muchLater = fixed("2026-08-01T00:00:00.000Z");
    const fixture = { payload: { count: 5 }, fetchedAt: new Date("2026-05-15T00:00:00.000Z") };
    expect(await readThrough(db, { ...base(key), clock: muchLater, fixture })).toEqual({ status: "fixture", payload: { count: 5 }, mode: "fixture", fetchedAt: fixture.fetchedAt });
    expect(await readThrough(db, { ...base(key), clock: muchLater })).toEqual({ status: "unavailable", reason: "live-disabled" });
    expect(await readThrough(db, { ...base(key), clock: muchLater, live: { maxAttempts: 1, fetch: async () => Promise.reject(new Error("x")) } })).toEqual({ status: "unavailable", reason: "upstream-failed" });
  });

  it("invalid live payloads are failures, not replacements; foreign-provider keys are refused", async () => {
    const key = apiCacheKey("adzuna", { q: "x" });
    const bad = await readThrough(db, { ...base(key), clock: fixed(T0), live: { maxAttempts: 1, fetch: async () => ({ count: -1 }) } });
    expect(bad).toEqual({ status: "unavailable", reason: "upstream-failed" });
    expect(await db.apiCache.count({ where: { key } })).toBe(0);
    await expect(readThrough(db, { ...base(apiCacheKey("other", { q: "x" })), clock: fixed(T0) })).rejects.toThrow(/namespaced/);
  });
});

describe("private model cache", () => {
  const now = new Date("2026-10-21T12:00:00.000Z");
  const HOUR = 3_600_000;
  const parts = { task: "cv-extract", model: "gemini-2.5-flash", promptVersion: "v1", input: "Identical synthetic input" };

  async function owner(at = now) {
    const { token, session } = await startGuestSession(db, at);
    const cap = await createGuestProfile(db, session, at, { country: "IN", preferences: {} });
    if (!cap) throw new Error("no profile");
    return { token, cap };
  }

  it("identical inputs for two profiles never collide or cross over", async () => {
    const a = await owner();
    const b = await owner();
    expect(await putPersonalModelCache(db, a.cap, parts, { owner: "A" }, HOUR, now)).toBe(true);
    expect(await putPersonalModelCache(db, b.cap, parts, { owner: "B" }, HOUR, now)).toBe(true);
    expect(await getPersonalModelCache(db, a.cap, parts, now)).toEqual({ owner: "A" });
    expect(await getPersonalModelCache(db, b.cap, parts, now)).toEqual({ owner: "B" });
    const rows = await db.llmCache.findMany({ where: { profileId: { in: [a.cap.profileId, b.cap.profileId] } } });
    expect(new Set(rows.map((r) => r.key)).size).toBe(2);
    expect(rows.some((r) => JSON.stringify(r).includes("Identical synthetic input"))).toBe(false);
    await putPersonalModelCache(db, a.cap, parts, { owner: "A2" }, HOUR, now);
    expect(await getPersonalModelCache(db, b.cap, parts, now)).toEqual({ owner: "B" });
    expect(await db.llmCache.count({ where: { profileId: a.cap.profileId } })).toBe(1);
  });

  it("expired entries miss; revoked or inactive owners can neither read nor write", async () => {
    const a = await owner();
    await putPersonalModelCache(db, a.cap, parts, { v: 1 }, 1000, now);
    expect(await getPersonalModelCache(db, a.cap, parts, new Date(now.getTime() + 1000))).toBeNull();
    await putPersonalModelCache(db, a.cap, parts, { v: 2 }, HOUR, now);
    await revokeGuestSession(db, a.token, now);
    expect(await getPersonalModelCache(db, a.cap, parts, now)).toBeNull();
    expect(await putPersonalModelCache(db, a.cap, { ...parts, input: "other" }, { v: 3 }, HOUR, now)).toBe(false);

    const idle = await owner();
    await putPersonalModelCache(db, idle.cap, parts, { v: 4 }, 400 * 86_400_000, now);
    await db.guestSession.updateMany({ where: { id: idle.cap.sessionId }, data: { expiresAt: new Date(now.getTime() + 365 * 86_400_000) } });
    const inactive = new Date(now.getTime() + idle.cap.inactivityMs);
    expect(await getPersonalModelCache(db, idle.cap, parts, new Date(inactive.getTime() - 1))).toEqual({ v: 4 });
    expect(await getPersonalModelCache(db, idle.cap, parts, inactive)).toBeNull();
    expect(await putPersonalModelCache(db, idle.cap, { ...parts, input: "later" }, { v: 5 }, HOUR, inactive)).toBe(false);
    expect(await db.llmCache.count({ where: { profileId: idle.cap.profileId } })).toBe(1);
  });

  it("personal cache rows cascade when the profile is deleted (I07)", async () => {
    const a = await owner();
    const b = await owner();
    await putPersonalModelCache(db, a.cap, parts, { v: 1 }, HOUR, now);
    await putPersonalModelCache(db, b.cap, parts, { v: 2 }, HOUR, now);
    await db.profile.delete({ where: { id: a.cap.profileId } });
    expect(await db.llmCache.count({ where: { profileId: a.cap.profileId } })).toBe(0);
    expect(await getPersonalModelCache(db, b.cap, parts, now)).toEqual({ v: 2 });
  });

  it("the general cache accepts only public tasks, is profile-free and expires", async () => {
    await expect(putGeneralModelCache(db, parts, { leaked: true }, HOUR, now)).rejects.toThrow(/not a public general-cache task/);
    await expect(getGeneralModelCache(db, parts, now)).rejects.toThrow(/not a public general-cache task/);
    expect(await db.llmCache.count({ where: { task: "cv-extract", profileId: null } })).toBe(0);
    const gp = { ...parts, task: "public-outlook-draft", input: "public role: electrician" };
    await putGeneralModelCache(db, gp, { text: "public" }, HOUR, now);
    await putGeneralModelCache(db, gp, { text: "public v2" }, HOUR, now);
    expect(await getGeneralModelCache(db, gp, now)).toEqual({ text: "public v2" });
    expect(await getGeneralModelCache(db, gp, new Date(now.getTime() + HOUR))).toBeNull();
    expect(await db.llmCache.count({ where: { task: "public-outlook-draft", profileId: null } })).toBe(1);
  });

  it("telemetry rows hold counts/timing/status only", async () => {
    await recordModelCall(db, { task: "cv-extract", provider: "google", model: "gemini-2.5-flash", promptVersion: "v1", status: "fallback", latencyMs: 40, fallbackReason: "quota-exhausted" });
    await expect(recordModelCall(db, { task: "cv-extract", provider: "google", model: "m", promptVersion: "v1", status: "ok", latencyMs: 1, ...{ prompt: "secret" } })).rejects.toThrow();
    const rows = await db.llmCall.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toEqual({
      id: rows[0]?.id, createdAt: rows[0]?.createdAt, task: "cv-extract", provider: "google", model: "gemini-2.5-flash", promptVersion: "v1",
      status: "fallback", latencyMs: 40, inputTokens: null, outputTokens: null, fallbackReason: "quota-exhausted",
    });
  });
});
