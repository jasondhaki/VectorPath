import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { adviseRole } from "@/lib/domain/match/advice";
import { createContext, createMatches, MacroFileSchema, ProfileSchema, rankFor } from "@/lib/domain/match/engine";
import { adsForRole, isOpenTo } from "@/lib/domain/match/jobs";
import { CoreFileSchema, decodeReference } from "@/lib/domain/match/reference";
import { parseJobicy } from "@/lib/integrations/jobicy/client";

const json = (f: string): unknown => JSON.parse(readFileSync(f, "utf8"));
const now = new Date("2026-12-24T12:00:00Z");
// Synthetic entries in the feed's shape; no real advert is copied.
const entry = (over: Record<string, unknown> = {}) => ({ id: 1, url: "https://jobicy.com/jobs/1-synthetic", jobTitle: "Synthetic &amp; Test Engineer", companyName: "Example Co", jobGeo: "APAC,  Europe", pubDate: "2026-12-20T00:00:00+00:00", ...over });

describe("remote job ads", () => {
  it("decodes text, keeps the Jobicy link and reads pay only when complete", () => {
    const [ad] = parseJobicy({ jobs: [entry({ salaryMin: 100, salaryMax: 200, salaryCurrency: "USD", salaryPeriod: "yearly" })] }, now);
    expect(ad).toMatchObject({ id: "1", title: "Synthetic & Test Engineer", openTo: "APAC, Europe", posted: "2026-12-20", pay: { min: 100, max: 200, currency: "USD", period: "yearly" } });
    expect(parseJobicy({ jobs: [entry({ salaryMin: 100 })] }, now)[0]?.pay).toBeNull();
  });
  it("drops expired ads, other hosts and unsafe links", () => {
    const bad = [entry({ expiryDate: "2026-12-01T00:00:00+00:00" }), entry({ url: "https://evil.example/x" }), entry({ url: "javascript:alert(1)" }), entry({ jobTitle: "" }), null];
    expect(parseJobicy({ jobs: bad }, now)).toEqual([]);
  });
  it("keeps only ads the country can apply for", () => {
    expect(isOpenTo("Philippines", "BD")).toBe(false);
    expect(isOpenTo("Australia, Singapore", "IN")).toBe(false);
    expect(isOpenTo("Canada, APAC", "BD")).toBe(true);
    expect(isOpenTo("EMEA", "GB")).toBe(true);
    expect(isOpenTo("Anywhere", "US")).toBe(true);
  });
  it("matches a role by whole phrases, and one-word titles only exactly", () => {
    const ads = ["Senior Data Analyst (Remote)", "Metadata Analystics", "Product Manager", "Manager"].map((t, i) => parseJobicy({ jobs: [entry({ id: i, jobTitle: t })] }, now)[0]).filter((a) => a !== undefined);
    expect(adsForRole(ads, ["Data Analyst", "Manager"]).map((a) => a.title)).toEqual(["Senior Data Analyst (Remote)", "Manager"]);
  });
});

describe("role advice", () => {
  const ref = decodeReference(CoreFileSchema.parse(json("public/reference/core.json")));
  const macro = MacroFileSchema.parse(json("data/reference/macro.json"));
  const personas = ProfileSchema.array().parse((json("data/personas/demo.json") as { personas: unknown }).personas);
  it.each(personas.map((p) => [p.name, p] as const))("gives %s the same score as really making the change", (_n, p) => {
    const ctx = createContext(ref, macro, p);
    const set = createMatches(ctx);
    const soc = rankFor(ctx, set).ranked[0]?.candidate.result.soc ?? "";
    const match = set.matches.get(soc);
    if (!match) throw new Error("no match");
    const a = adviseRole(ctx, match);
    expect(a.now).toBe(match.result.opportunity);
    for (const s of a.steps) {
      expect(s.score).toBeGreaterThan(a.now);
      expect(s.score).toBeLessThanOrEqual(100);
    }
    expect(a.steps.map((s) => s.score)).toEqual(a.steps.map((s) => s.score).sort((x, y) => y - x));
    const more = a.moreHours;
    if (more) expect(createMatches(createContext(ref, macro, { ...p, weeklyHours: more.weeklyHours })).matches.get(soc)?.result.opportunity).toBeCloseTo(more.score, 10);
  });
  it("offers no longer week at the limit", () => {
    const p = personas[0];
    if (!p) throw new Error("no persona");
    const ctx = createContext(ref, macro, { ...p, weeklyHours: 40 });
    const set = createMatches(ctx);
    const match = set.matches.get(rankFor(ctx, set).ranked[0]?.candidate.result.soc ?? "");
    expect(match && adviseRole(ctx, match).moreHours).toBeNull();
  });
});
