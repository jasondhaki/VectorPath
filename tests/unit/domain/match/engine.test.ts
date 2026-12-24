import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compareJob, createContext, demandInput, MacroFileSchema, createMatches, ProfileSchema, rankFor, resolveSkills, type Profile } from "@/lib/domain/match/engine";
import { CoreFileSchema, decodeReference } from "@/lib/domain/match/reference";
import { matchText, matchTitles } from "@/lib/domain/match/text-match";
import { enumeratePaths, PATH_LIMITS, selectRoutes } from "@/lib/domain/paths/search";
import { STARTERS } from "@/lib/config/starters";

const json = (f: string): unknown => JSON.parse(readFileSync(f, "utf8"));
const ref = decodeReference(CoreFileSchema.parse(json("public/reference/core.json")));
const macro = MacroFileSchema.parse(json("data/reference/macro.json"));
const personas = ProfileSchema.array().parse((json("data/personas/demo.json") as { personas: unknown }).personas);
const kamal = personas.find((p) => p.id === "technician-chattogram") as Profile;
const run = (p: Profile) => {
  const ctx = createContext(ref, macro, p);
  const set = createMatches(ctx);
  return { ctx, set, ranking: rankFor(ctx, set) };
};

describe("committed reference and personas", () => {
  it("every persona, starter and related role points at real records", () => {
    for (const p of personas) {
      for (const s of p.skills) expect(ref.skills.has(s.id), s.id).toBe(true);
      for (const r of p.roles) expect(ref.roles.has(r.soc), r.soc).toBe(true);
      expect(run(p).ranking.ranked.length, p.id).toBeGreaterThanOrEqual(10);
    }
    for (const id of Object.keys(STARTERS)) expect(ref.skills.has(id), id).toBe(true);
    for (const r of ref.roles.values()) for (const e of r.related) expect(ref.roles.has(e.soc)).toBe(true);
  });
});

describe("skill resolution", () => {
  it("an explicit lower level beats inference, and a removed inference stays removed", () => {
    const id = "onet:2.C.4.b";
    const inferred = resolveSkills(ref, { ...kamal, skills: [] }).find((s) => s.id === id);
    expect(inferred?.source).toBe("role");
    const lower = resolveSkills(ref, { ...kamal, skills: [{ id, level: 1, source: "manual" }] }).find((s) => s.id === id);
    expect(lower).toMatchObject({ level: 0.25, source: "manual" });
    expect(resolveSkills(ref, { ...kamal, skills: [], removed: [id] }).some((s) => s.id === id)).toBe(false);
  });
});

describe("ranking filters", () => {
  it("hide roles without changing any score, and keep held roles", () => {
    const { ctx, set, ranking } = run(kamal);
    const open = rankFor({ ...ctx, profile: { ...kamal, preferences: { minZone: null, fields: [], reuseSkills: false, greenOnly: false } } }, set);
    expect(open.ranked.length).toBeGreaterThan(ranking.ranked.length);
    const scores = new Map(open.ranked.map((r) => [r.candidate.result.soc, r.candidate.result.opportunity]));
    for (const r of ranking.ranked) expect(scores.get(r.candidate.result.soc)).toBe(r.candidate.result.opportunity);
    expect(ranking.held.map((h) => h.result.soc)).toEqual(["49-9041.00"]);
  });
});

describe("demand input", () => {
  it("never invents postings, and leaves a missing forecast missing", () => {
    expect(demandInput(macro, "BD", "industry")).toMatchObject({ role: null, cohort: [] });
    expect(demandInput(macro, "BD", "industry").forecast).not.toBeNull();
    expect(demandInput(macro, "GB", "industry").forecast).toBeNull();
  });
});

describe("paths", () => {
  const { set, ranking } = run(kamal);
  const socs = ranking.ranked.map((r) => r.candidate.result.soc);
  const green = new Set([...ref.roles.values()].filter((r) => r.green).map((r) => r.soc));
  const paths = enumeratePaths(ref, kamal, set, socs, green);

  it("are simple, bounded, sorted and end at a target", () => {
    expect(paths.length).toBeGreaterThan(0);
    paths.forEach((p, i) => {
      const hops = p.hops.map((h) => h.soc);
      expect(new Set(hops).size).toBe(hops.length);
      expect(hops.length).toBeLessThanOrEqual(PATH_LIMITS.maxEdges);
      expect(p.weeks).toBeLessThanOrEqual(PATH_LIMITS.maxWeeks);
      expect(green.has(p.target)).toBe(true);
      expect(hops).not.toContain("49-9041.00");
      expect(p.cost).toBeGreaterThanOrEqual(paths[i - 1]?.cost ?? 0);
    });
  });

  it("offer three distinct green targets with a non-linear multi-hop route", () => {
    const routes = selectRoutes(paths);
    expect(new Set(routes.map((r) => r.target)).size).toBe(3);
    expect(routes.some((r) => r.nonLinear && r.hops.length > 1)).toBe(true);
  });
});

describe("text matching", () => {
  const names = (t: string) => matchText(ref, t).map((c) => c.name);
  it("finds names, aliases and exact quotes", () => {
    const text = "Built dashboards.\nUsed MS Excel, Python and SQL daily.";
    expect(names(text)).toEqual(["Microsoft Excel", "Python", "Structured query language SQL"]);
    for (const c of matchText(ref, text)) {
      expect(text.slice(c.start, c.end).length).toBeGreaterThan(0);
      expect(text).toContain(c.quote);
    }
  });
  it("ignores everyday words and single letters in prose, but reads them in a skill list", () => {
    expect(names("I had access to word of the project and can c the edge.")).toEqual([]);
    expect(names("Skills: Python, R, C++")).toEqual(["Python", "R", "C++"]);
    expect(names("JavaScript")).toEqual(["JavaScript"]);
  });
});

describe("job title suggestions", () => {
  const titles = json("public/reference/titles.json") as Record<string, string[]>;
  const found = (t: string) => matchTitles(ref, titles, t);
  it("finds a held title with an exact quote and ignores one-word titles", () => {
    const text = "Rafi\nWeb Developer, 2019 to 2023\nReported to the manager.";
    const hits = found(text);
    expect(hits.length).toBeGreaterThan(0);
    for (const h of hits) {
      expect(h.via.toLowerCase()).toBe("web developer");
      expect(text).toContain(h.quote);
      expect(ref.roles.has(h.soc)).toBe(true);
    }
    expect(found("Manager. Driver. Teacher.")).toEqual([]);
    expect(found("Cobweb developers")).toEqual([]);
  });
  it("suggests at most six", () => {
    expect(found([...ref.roles.values()].slice(0, 40).map((r) => r.title).join("\n"))).toHaveLength(6);
  });
});

describe("job comparison", () => {
  it("reports gaps for known skills only and nothing for an empty list", () => {
    const { ctx } = run(kamal);
    expect(compareJob(ctx, [])).toBeNull();
    const r = compareJob(ctx, ["onet-sw:python", "onet-sw:microsoft-excel", "onet-sw:not-real", "onet-sw:python"]);
    expect(r?.coverages.map((c) => c.state)).toEqual(["to-build", "have"]);
    expect(r?.workload.workload.totalHours).toBe(20);
  });
});
