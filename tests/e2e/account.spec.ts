import type { Page } from "@playwright/test";
import { expect, expectNoHorizontalOverflow, PERSONA, test } from "./fixtures";

// The sign-in service is external, so these tests stand in for this app's own /api routes. The real service is
// checked separately (docs/verification/providers.md).

interface Server { signedIn: boolean; saved: { profile: { name: string; skills: unknown[] }; completed: string[]; updatedAt: string } | null; puts: string[]; fail: boolean }
const STAMP = "2026-12-24T10:00:00.000Z";

async function serve(page: Page, over: Partial<Server> = {}): Promise<Server> {
  const s: Server = { signedIn: false, saved: null, puts: [], fail: false, ...over };
  await page.route("**/api/account/session", (r) => {
    s.signedIn = r.request().method() === "POST";
    return r.fulfill({ json: { data: { ok: true } } });
  });
  await page.route("**/api/account", (r) => {
    const method = r.request().method();
    if (s.fail) return r.fulfill({ status: 502, json: { error: { message: "The account service did not answer. Try again shortly." } } });
    if (method === "PUT") {
      const body = r.request().postData() ?? "";
      s.puts.push(body);
      s.saved = { ...(JSON.parse(body) as { profile: { name: string; skills: unknown[] }; completed: string[] }), updatedAt: STAMP };
      return r.fulfill({ json: { data: { updatedAt: STAMP } } });
    }
    if (method === "DELETE") {
      s.signedIn = false;
      s.saved = null;
      return r.fulfill({ json: { data: { ok: true } } });
    }
    return r.fulfill({ json: { data: s.signedIn ? { status: "signed-in", email: "sample@example.com", saved: s.saved } : { status: "signed-out" } } });
  });
  return s;
}
const profile = (name: string) => ({
  id: "me", kind: "browser", name, headline: "", country: "GB", weeklyHours: 6, roles: [], removed: [],
  skills: [{ id: "onet-sw:python", level: 2, source: "cv", quote: "Private quote about Python" }],
  preferences: { minZone: null, fields: [], reuseSkills: false, greenOnly: false },
});
const local = (page: Page, name: string) => page.addInitScript((p) => {
  if (!sessionStorage.getItem("seeded")) localStorage.setItem("vectorpath.profile.v1", p);
  sessionStorage.setItem("seeded", "1");
}, JSON.stringify(profile(name)));
const signIn = async (page: Page) => {
  await page.getByRole("button", { name: "I already have an account" }).click();
  await page.getByLabel("Email").fill("sample@example.com");
  await page.getByLabel("Password").fill("a-long-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Signed in" })).toBeVisible();
};

test("without a sign-in service the page says so and nothing else depends on it", async ({ page, blockedRequests }) => {
  await page.goto("/account");
  await expect(page.getByRole("heading", { name: "Accounts are not available here" })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  expect(blockedRequests).toEqual([]);
});

test("signing in saves this browser's profile without CV quotes, then keeps edits in step", async ({ page }) => {
  await local(page, "Local One");
  const s = await serve(page);
  await page.goto("/account");
  await signIn(page);
  await expect(page.getByRole("link", { name: "Open Local One" })).toBeVisible();
  expect(s.puts).toHaveLength(1);
  expect(s.puts[0]).not.toContain("Private quote");
  await page.getByRole("link", { name: "Open Local One" }).click();
  await page.getByRole("combobox", { name: /hours|study/i }).first().selectOption("12");
  await expect.poll(() => s.puts.length).toBe(2);
  expect(s.puts[1]).toContain('"weeklyHours":12');
  s.fail = true;
  await page.getByRole("combobox", { name: /hours|study/i }).first().selectOption("8");
  await expect(page.getByText("Not saved to your account.")).toBeVisible();
});

test("a second device gets the saved profile, and signing out removes it from the browser", async ({ page }) => {
  await serve(page, { saved: { ...{ profile: profile("From Account"), completed: [] }, updatedAt: STAMP } });
  await page.goto("/account");
  await signIn(page);
  await expect(page.getByRole("link", { name: "Open From Account" })).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByText("your profile was removed from this browser")).toBeVisible();
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("vectorpath.")).filter((k) => /profile|progress|account/.test(k)))).toEqual([]);
});

test("two different profiles are never merged or overwritten without asking", async ({ page }) => {
  await local(page, "Local One");
  const s = await serve(page, { saved: { profile: profile("From Account"), completed: [], updatedAt: STAMP } });
  await page.goto("/account");
  await signIn(page);
  await expect(page.getByRole("heading", { name: "Which profile do you want to keep?" })).toBeVisible();
  expect(s.puts).toEqual([]);
  await page.getByRole("button", { name: /^Keep the account’s: From Account/ }).click();
  await expect(page.getByRole("link", { name: "Open From Account" })).toBeVisible();
  expect(s.puts).toEqual([]);
});

test("a profile made after signing in to an empty account is saved", async ({ page }) => {
  const s = await serve(page);
  await page.goto("/account");
  await signIn(page);
  await page.getByRole("link", { name: "Enter your skills" }).last().click();
  await page.getByRole("textbox", { name: "Or paste your CV text" }).fill("Used Python every day");
  await page.getByRole("button", { name: "Find skills" }).click();
  await page.getByRole("button", { name: "Add 1 skill" }).click();
  await page.getByRole("button", { name: "Show my opportunities" }).click();
  await expect.poll(() => s.puts.length).toBeGreaterThan(0);
});

test("deleting the account keeps the browser copy", async ({ page }) => {
  await local(page, "Local One");
  const s = await serve(page);
  await page.goto("/account");
  await signIn(page);
  await page.getByRole("button", { name: "Delete account" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete account" }).click();
  await expect(page.getByText("Your account and everything saved in it were deleted.")).toBeVisible();
  expect(s.saved).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem("vectorpath.profile.v1"))).toContain("Local One");
});

test("deleted browser data never comes back from the account by itself", async ({ page }) => {
  await local(page, "Local One");
  const s = await serve(page);
  await page.goto("/account");
  await signIn(page);
  await expect(page.getByRole("link", { name: "Open Local One" })).toBeVisible();
  await page.goto("/privacy");
  await page.getByRole("button", { name: "Delete my data" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete my data" }).click();
  await page.goto("/account");
  await expect(page.getByRole("button", { name: "Open it on this device" })).toBeVisible();
  const stored = () => page.evaluate(() => localStorage.getItem("vectorpath.profile.v1"));
  expect(await stored()).toBeNull();
  await page.getByRole("button", { name: "Delete account" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete account" }).click();
  await expect(page.getByText("were deleted.")).toBeVisible();
  expect(s.saved).toBeNull();
  expect(await stored()).toBeNull();
});

test("a failed sign-out is reported and keeps the profile", async ({ page }) => {
  await local(page, "Local One");
  await serve(page);
  await page.goto("/account");
  await signIn(page);
  await page.route("**/api/account/session", (r) => r.fulfill({ status: 502, json: { error: { message: "The account service did not answer. Try again shortly." } } }));
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "did not answer" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Signed in" })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("vectorpath.profile.v1"))).toContain("Local One");
});

test("role advice answers from the score, and job ads link to their source", async ({ page }) => {
  const ad = (id: string, title: string) => ({ id, title, url: `https://jobicy.com/jobs/${id}`, company: "Example Co", openTo: "Anywhere", posted: "2026-12-20", pay: { min: 30000, max: 40000, currency: "GBP", period: "yearly" } });
  await page.route("**/api/jobs?*", (r) => r.fulfill({ json: { data: { status: "ready", ads: [ad("1", "Synthetic Tester"), ...Array.from({ length: 9 }, (_, i) => ad(`${i + 2}`, `Synthetic Role ${i}`))] } } }));
  await page.goto("/market/GB");
  const first = page.getByRole("link", { name: "Synthetic Tester" });
  await expect(first).toHaveAttribute("href", "https://jobicy.com/jobs/1");
  await expect(page.getByText("£30,000 to £40,000, yearly").first()).toBeVisible();
  await page.getByRole("button", { name: "Show more ads" }).click();
  await expect(page.getByRole("link", { name: "Synthetic Role 8" })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await page.goto(`${PERSONA}/roles`);
  await page.locator("ol > li").first().getByRole("link").first().click();
  await page.getByText("What should I learn first?").click();
  await expect(page.getByText(/These single gaps would raise the score most|Closing any single gap/)).toBeVisible();
  await page.getByRole("button", { name: "Look for current remote ads" }).click();
  await expect(page.getByText(/None of the 10 current remote ads/)).toBeVisible();
});

test("features without a source are shown, say so, and invent nothing", async ({ page, blockedRequests }) => {
  await page.goto(`${PERSONA}/advisor`);
  const log = page.getByRole("log");
  const requests: string[] = [];
  page.on("request", (r) => { if (r.method() !== "GET") requests.push(r.url()); });
  await page.getByLabel("Your question").fill("Will I be hired?");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(log.getByText("Will I be hired?")).toBeVisible();
  await expect(log.getByText(/AI chat is not switched on, so this question was not sent anywhere/)).toBeVisible();
  await page.getByRole("button", { name: "How sure is this score?" }).click();
  await expect(log.getByText(/^Worked out from the score for .*, not by AI$/)).toBeVisible();
  await expect(log.getByText(/It rests on/)).toBeVisible();
  await expectNoHorizontalOverflow(page);
  expect(requests).toEqual([]);
  expect(blockedRequests).toEqual([]);

  await page.goto(`${PERSONA}/roles/51-8021.00`);
  await expect(page.getByRole("heading", { name: "Future outlook" })).toBeVisible();
  await expect(page.getByText("Not available yet", { exact: true })).toHaveCount(3);
  await page.goto("/market/GB");
  await expect(page.getByText("Not connected", { exact: true })).toHaveCount(3);
  await page.goto("/methodology");
  await expect(page.getByText("Not evaluated yet", { exact: true })).toHaveCount(3);
});
