import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { loadReleaseDir } from "@/lib/integrations/onet/files";
import { OnetFormatError, buildRelease, normalizeTitle, parseTsv, type OnetFileKey, type OnetFiles } from "@/lib/integrations/onet/release";

// Recorded-source tests over unaltered O*NET 31.0 row excerpts (data/fixtures/onet/31.0/PROVENANCE.json, CC BY 4.0).
const DIR = fileURLToPath(new URL("../../../../data/fixtures/onet/31.0/", import.meta.url));
const { files, inventory } = loadReleaseDir(DIR);
const release = buildRelease(files);

/** The fixture with one file's text replaced. */
const withFile = (key: OnetFileKey, edit: (text: string) => string): OnetFiles => (k) => (k === key ? edit(files(k)) : files(k));

describe("O*NET 31.0 recorded excerpt", () => {
  it("reads version, scales and job zones from the release itself", () => {
    expect(release.version).toBe("31.0");
    expect(release.releaseLabel).toBe("August 2026");
    expect(release.scales.find((s) => s.id === "IM")).toMatchObject({ min: 1, max: 5 });
    expect(release.scales.find((s) => s.id === "LV")).toMatchObject({ min: 0, max: 7 });
    expect(release.jobZones.map((z) => z.zone)).toEqual([2, 3, 4, 5]); // 31.0 merges zones 1-2
  });

  it("maps occupations with namespaced codes, SOC groups and source zones", () => {
    expect(release.occupations.find((o) => o.code === "onet:47-2111.00")).toEqual({
      code: "onet:47-2111.00", title: "Electricians", description: expect.stringMatching(/^Install, maintain, and repair/),
      majorGroup: "47-0000", minorGroup: "47-2000", zone: 3, zoneScale: "onet-31.0:job-zone",
    });
  });

  it("pairs IM and LV rows into one requirement normalized on the release's scales", () => {
    const r = release.requirements.find((q) => q.occupationCode === "onet:11-1011.00" && q.elementId === "onet:2.C.1.a");
    expect(r).toMatchObject({ rawImportance: 4.78, rawLevel: 6.5, importanceScale: "IM", levelScale: "LV", sourceRecordId: "knowledge:2.C.1.a", suppressed: false });
    expect(r?.normalizedWeight).toBeCloseTo((4.78 - 1) / 4, 10);
    expect(r?.requiredLevel).toBeCloseTo(6.5 / 7, 10);
    expect(release.elements.find((e) => e.id === "onet:2.C.1.a")).toMatchObject({ kind: "knowledge", name: "Administration and Management" });
  });

  it("keeps suppressed / not-relevant rows flagged instead of dropping them", () => {
    const r = release.requirements.find((q) => q.occupationCode === "onet:47-2111.00" && q.elementId === "onet:2.C.2.b");
    expect(r).toMatchObject({ suppressed: true, notRelevant: true, rawLevel: 0.14 });
    expect(release.accounts.knowledge?.suppressed).toBeGreaterThan(0);
  });

  it("accounts for every data row of every imported file", () => {
    for (const [key, acc] of Object.entries(release.accounts)) {
      expect(acc.imported + acc.unknownOccupation + acc.duplicate + (key.endsWith("Titles") ? acc.missingValue : 0), key).toBe(acc.rows);
    }
    // Related rows pointing outside the excerpt are counted, not silently dropped.
    expect(release.accounts.related?.unknownOccupation).toBeGreaterThan(0);
    // Titles dedupe on (occupation, normalized title) with primary > alternate > reported precedence.
    const keys = release.titles.map((t) => `${t.occupationCode}|${t.normalized}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(release.titles.filter((t) => t.kind === "primary")).toHaveLength(release.occupations.length);
  });

  it("records an inventory checksum for each file", () => {
    expect(inventory["Knowledge.txt"]).toMatchObject({ rows: 20, imported: true, sha256: expect.stringMatching(/^[0-9a-f]{64}$/) });
    expect(inventory["PROVENANCE.json"]?.imported).toBe(false);
  });

  it("builds supporting facts with labelled education categories and source periods", () => {
    const edu = release.facts.find((f) => f.kind === "education" && f.occupationCode === "onet:11-1011.00");
    expect(JSON.stringify(edu?.payload)).toContain("High School Diploma or the equivalent");
    expect(edu?.observedPeriod).toMatch(/^\d{4}-\d{2}/);
    expect(release.facts.some((f) => f.kind === "related-occupations")).toBe(true);
  });

  it("is deterministic", () => {
    expect(buildRelease(files)).toEqual(release);
  });

  it("does not assume zone values: a zone missing from Job Zone Reference stays unknown", () => {
    const r = buildRelease(withFile("jobZoneReference", (t) => t.split(/\r?\n/).filter((l) => !l.startsWith("5\t")).join("\n")));
    expect(r.occupations.find((o) => o.code === "onet:11-1011.00")?.zone).toBeNull();
    expect(r.accounts.jobZones?.missingValue).toBe(1);
  });
});

describe("format checks", () => {
  it("fails clearly on unexpected columns", () => {
    expect(() => buildRelease(withFile("knowledge", (t) => t.replace("Recommend Suppress", "Suppress")))).toThrow(OnetFormatError);
  });

  it("rejects ragged rows and non-numeric values", () => {
    expect(() => parseTsv("A\tB\n1\n", "x.txt", ["A", "B"])).toThrow(/line 2/);
    expect(() => buildRelease(withFile("knowledge", (t) => t.replace("\t4.78\t", "\tfour\t")))).toThrow(/non-numeric/);
  });

  it("treats n/a as missing, never zero", () => {
    const r = buildRelease(withFile("knowledge", (t) => t.replace("\t4.78\t", "\tn/a\t")));
    const q = r.requirements.find((x) => x.occupationCode === "onet:11-1011.00" && x.elementId === "onet:2.C.1.a");
    expect(q).toMatchObject({ rawImportance: null, normalizedWeight: null });
    expect(r.accounts.knowledge?.missingValue).toBe(1);
  });

  it("rejects an unreadable Read Me version", () => {
    expect(() => buildRelease(withFile("readMe", () => "Something else\n"))).toThrow(/release version/);
  });
});

describe("normalizeTitle", () => {
  it("applies NFKC, lowercase and whitespace collapse", () => {
    expect(normalizeTitle("  Chief  Executive  OFFICER ")).toBe("chief executive officer");
    expect(normalizeTitle("ＣＥＯ")).toBe("ceo");
  });
});
