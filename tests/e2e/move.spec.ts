import { expect, must, runAxe, test } from "./fixtures";

const OLD = "http://127.0.0.1:3100";
const NEW = "http://localhost:3100";
const KEY = "vectorpath.profile.v1";
const profile = (name: string) => JSON.stringify({
  id: "me", kind: "browser", name, headline: "", country: "GB", weeklyHours: 6, roles: [], removed: [],
  skills: [{ id: "onet-sw:python", level: 2, source: "cv", quote: "Built reports in Python" }],
  preferences: { minZone: null, fields: [], reuseSkills: false, greenOnly: false },
});

test("the old address opens the same page here and brings the profile along once", async ({ page }) => {
  // /api is not redirected, so storage can be set there without starting the move.
  await page.goto(`${OLD}/api/health`);
  await page.evaluate(([k, p]) => { localStorage.setItem(k ?? "", p ?? ""); localStorage.setItem("vectorpath.progress.v1", '["a|b"]'); }, [KEY, profile("Mover")]);
  await page.goto(`${OLD}/privacy?x=1`);
  await page.waitForURL(`${NEW}/privacy?x=1`);
  const moved = must(await page.evaluate((k) => localStorage.getItem(k), KEY), "moved profile");
  expect(moved).toContain("Mover");
  expect(moved).toContain("Built reports in Python");
  expect(await page.evaluate(() => localStorage.getItem("vectorpath.progress.v1"))).toBe('["a|b"]');
  await page.goto(`${OLD}/api/health`);
  expect(await page.evaluate((k) => localStorage.getItem(k), KEY)).toBeNull();
  // Deleting it here is final: the old address has nothing left to bring back.
  await page.goto(`${NEW}/privacy`);
  await page.evaluate(() => localStorage.clear());
  await page.goto(`${OLD}/market/GB`);
  await page.waitForURL(`${NEW}/market/GB`);
  expect(await page.evaluate((k) => localStorage.getItem(k), KEY)).toBeNull();
});

test("a profile already here is never replaced without asking, and links cannot leave the site", async ({ page }) => {
  await page.goto(`${NEW}/privacy`);
  await page.evaluate(([k, p]) => localStorage.setItem(k ?? "", p ?? ""), [KEY, profile("Resident")]);
  await page.goto(`${NEW}/moved?to=${encodeURIComponent("https://evil.example/")}#${encodeURIComponent(JSON.stringify({ profile: JSON.parse(profile("Stranger")), completed: [] }))}`);
  await expect(page.getByRole("heading", { name: /Stranger/ })).toBeVisible();
  expect(await runAxe(page)).toEqual([]);
  expect(await page.evaluate((k) => localStorage.getItem(k), KEY)).toContain("Resident");
  await page.getByRole("link", { name: "Keep the one here" }).click();
  await page.waitForURL(`${NEW}/`);
  expect(await page.evaluate((k) => localStorage.getItem(k), KEY)).toContain("Resident");
});
