import { test, expect } from "./fixtures";

test("landing renders with no third-party requests", async ({ page, blockedRequests }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your next job may be in a different line of work");
  expect(blockedRequests).toEqual([]);
});
