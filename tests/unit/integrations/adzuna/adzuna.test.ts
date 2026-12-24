import { describe, expect, it, vi } from "vitest";
import { adsTitled, advertTitles } from "@/lib/domain/match/jobs";
import { parseAdzuna } from "@/lib/integrations/adzuna/client";

vi.mock("next/cache", () => ({ unstable_cache: (f: unknown) => f }));

// Synthetic response in the documented shape; not market data.
const item = (over: object = {}) => ({ id: "1", title: "<strong>Electrician</strong> &amp; Fitter", redirect_url: "https://www.adzuna.co.uk/jobs/land/ad/1", company: { display_name: "Example Co" }, location: { display_name: "Leeds" }, created: "2026-12-20T10:00:00Z", salary_min: 30000.4, salary_max: 35000, salary_is_predicted: "0", ...over });

describe("parseAdzuna", () => {
  it("keeps what the page shows, cleaned", () => {
    expect(parseAdzuna({ count: 99, mean: 1, results: [item()] })).toEqual([{ id: "1", url: "https://www.adzuna.co.uk/jobs/land/ad/1", title: "Electrician & Fitter", company: "Example Co", place: "Leeds", posted: "2026-12-20", pay: { min: 30000, max: 35000, estimated: false } }]);
  });
  it("marks Jobsworth estimates, and never invents pay", () => {
    expect(parseAdzuna({ results: [item({ salary_is_predicted: "1", salary_max: 30000.4 })] })[0]?.pay).toEqual({ min: 30000, max: null, estimated: true });
    expect(parseAdzuna({ results: [item({ salary_min: undefined, salary_max: undefined })] })[0]?.pay).toBeNull();
  });
  it("drops links that leave Adzuna and unreadable entries", () => {
    expect(parseAdzuna({ results: [item({ redirect_url: "https://adzuna.co.uk.evil.test/1" }), item({ redirect_url: "http://www.adzuna.co.uk/1" }), { id: 2 }] })).toEqual([]);
  });
});

describe("titles used to search", () => {
  it("prefers a singular official title, then other multi-word titles", () => {
    expect(advertTitles("Electricians", ["Chief Electrician", "Wireman"])).toEqual(["Electrician", "Chief Electrician"]);
    expect(advertTitles("Tool and Die Makers", [])).toEqual(["Tool and Die Maker"]);
    expect(advertTitles("Heating, Air Conditioning, and Refrigeration Mechanics and Installers", ["HVAC Technician (Heating)", "Boss"])).toEqual(["HVAC Technician"]);
  });
  it("matches whole words only", () => {
    const ads = parseAdzuna({ results: [item({ title: "Senior Electrician, Leeds" }), item({ id: "2", title: "Electricians' Mate" }), item({ id: "3", title: "Cook" })] });
    expect(adsTitled(ads, ["Electrician"]).map((a) => a.id)).toEqual(["1"]);
  });
});
