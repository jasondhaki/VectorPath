import { describe, expect, it } from "vitest";
import { apiCacheKey } from "@/lib/cache/api-cache";
import { budgetWindows, providerCaps, windowStart } from "@/lib/cache/budget";
import { modelCacheKey, modelCallSchema } from "@/lib/cache/model-cache";
import { parseEnv } from "@/lib/config/env";

const d = (iso: string) => new Date(iso);

describe("UTC budget windows", () => {
  it("align minute/day/ISO-week/month to UTC regardless of time zone", () => {
    const now = d("2026-10-21T23:59:59.999Z"); // a Wednesday
    expect(windowStart("minute", now)).toEqual(d("2026-10-21T23:59:00.000Z"));
    expect(windowStart("day", now)).toEqual(d("2026-10-21T00:00:00.000Z"));
    expect(windowStart("week", now)).toEqual(d("2026-10-19T00:00:00.000Z"));
    expect(windowStart("month", now)).toEqual(d("2026-10-01T00:00:00.000Z"));
  });

  it("roll over at exact UTC boundaries (Sunday→Monday, month and year ends)", () => {
    expect(windowStart("week", d("2026-10-25T23:59:59.999Z"))).toEqual(d("2026-10-19T00:00:00.000Z")); // Sunday
    expect(windowStart("week", d("2026-10-26T00:00:00.000Z"))).toEqual(d("2026-10-26T00:00:00.000Z")); // Monday
    expect(windowStart("week", d("2027-01-01T10:00:00.000Z"))).toEqual(d("2026-12-28T00:00:00.000Z")); // across a year
    expect(windowStart("month", d("2026-12-31T23:59:59.999Z"))).toEqual(d("2026-12-01T00:00:00.000Z"));
    expect(windowStart("month", d("2027-01-01T00:00:00.000Z"))).toEqual(d("2027-01-01T00:00:00.000Z"));
    expect(windowStart("day", d("2028-02-29T12:00:00.000Z"))).toEqual(d("2028-02-29T00:00:00.000Z"));
  });

  it("caps are resolved per provider: Adzuna owner caps (env may only lower), unpaid Gemini 10/min, unknown → none (D19/D24)", () => {
    expect(providerCaps("adzuna", parseEnv({}))).toEqual({ minute: 20, day: 200, week: 900, month: 2300 });
    expect(providerCaps("adzuna", parseEnv({ ADZUNA_LIMIT_MINUTE: "5", ADZUNA_LIMIT_DAY: "50" }))).toEqual({ minute: 5, day: 50, week: 900, month: 2300 });
    expect(providerCaps("gemini-unpaid", parseEnv({}))).toEqual({ minute: 10 });
    expect(providerCaps("gemini", parseEnv({}))).toBeNull();
    expect(providerCaps("", parseEnv({}))).toBeNull();
    expect(() => parseEnv({ ADZUNA_LIMIT_MINUTE: "21" })).toThrow(/ADZUNA_LIMIT_MINUTE/);
    expect(() => parseEnv({ ADZUNA_LIMIT_DAY: "201" })).toThrow(/ADZUNA_LIMIT_DAY/);
    expect(budgetWindows({ day: 3 }, d("2026-10-21T10:00:00Z"))).toEqual([{ window: "day", windowStart: d("2026-10-21T00:00:00Z"), limit: 3 }]);
  });
});

describe("cache keys", () => {
  it("public keys are provider-namespaced digests, order-independent, without raw parameters", () => {
    const k = apiCacheKey("adzuna", { country: "gb", what: "electrician", page: 1 });
    expect(k).toMatch(/^adzuna:[0-9a-f]{64}$/);
    expect(k).not.toContain("electrician");
    expect(apiCacheKey("adzuna", { page: 1, what: "electrician", country: "gb" })).toBe(k);
    expect(apiCacheKey("adzuna", { country: "in", what: "electrician", page: 1 })).not.toBe(k);
    expect(apiCacheKey("worldbank", { country: "gb", what: "electrician", page: 1 })).not.toBe(`worldbank:${k.slice(7)}`);
  });

  it("model keys bind the owner profile, task, model, prompt version and input; raw input never appears", () => {
    const parts = { task: "cv-extract", model: "gemini-2.5-flash", promptVersion: "v1", input: "Synthetic minimized CV text" };
    const a = modelCacheKey(parts, "11111111-1111-4111-8111-111111111111");
    const b = modelCacheKey(parts, "22222222-2222-4222-8222-222222222222");
    const g = modelCacheKey(parts, null);
    expect(new Set([a, b, g]).size).toBe(3);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).not.toContain("Synthetic");
    expect(modelCacheKey({ ...parts, promptVersion: "v2" }, null)).not.toBe(g);
    expect(modelCacheKey({ ...parts, model: "other" }, null)).not.toBe(g);
    expect(modelCacheKey({ ...parts, input: "Synthetic minimized CV text." }, null)).not.toBe(g);
    expect(() => modelCacheKey({ ...parts, task: "free text with spaces" }, null)).toThrow();
  });
});

describe("model call telemetry schema", () => {
  const base = { task: "cv-extract", provider: "google", model: "gemini-2.5-flash", promptVersion: "v1", status: "ok" as const, latencyMs: 120 };

  it("accepts counts/timing/status and defaults absent counts to null", () => {
    expect(modelCallSchema.parse(base)).toEqual({ ...base, inputTokens: null, outputTokens: null, fallbackReason: null });
  });

  it("rejects content-bearing fields and free-text reasons", () => {
    for (const extra of [{ prompt: "x" }, { completion: "x" }, { profileId: "p" }, { error: "upstream said x" }]) {
      expect(modelCallSchema.safeParse({ ...base, ...extra }).success).toBe(false);
    }
    expect(modelCallSchema.safeParse({ ...base, fallbackReason: "Quote not found: 'Jane Doe'" }).success).toBe(false);
    expect(modelCallSchema.safeParse({ ...base, model: "a model name with spaces" }).success).toBe(false);
    expect(modelCallSchema.safeParse({ ...base, latencyMs: -1 }).success).toBe(false);
  });
});
