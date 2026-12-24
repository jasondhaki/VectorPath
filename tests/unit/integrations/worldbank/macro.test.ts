import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { mapGep, mapWdi, SECTOR_SERIES } from "@/lib/integrations/worldbank/macro";

const json = (f: string): unknown => JSON.parse(readFileSync(`data/fixtures/worldbank/${f}.json`, "utf8"));
const committed = JSON.parse(readFileSync("data/reference/macro.json", "utf8")) as { sectors: Record<string, unknown>; forecast: unknown };

describe("World Bank adapter on recorded responses", () => {
  it("reproduces the committed snapshot", () => {
    for (const [sector, series] of Object.entries(SECTOR_SERIES)) expect(mapWdi(json(sector), series).values).toEqual(committed.sectors[sector]);
    expect(mapGep(json("gep")).values).toEqual(committed.forecast);
  });
  it("keeps an unpublished year null instead of zero", () => {
    expect(mapWdi(json("services"), SECTOR_SERIES.services).values.US.find((y) => y.year === 2025)).toEqual({ year: 2025, growthPercent: null });
  });
  it("rejects a response for another series", () => {
    expect(() => mapWdi(json("services"), SECTOR_SERIES.industry)).toThrow();
  });
});
