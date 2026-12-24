import { describe, expect, it, vi } from "vitest";
import type { Profile } from "@/lib/domain/match/engine";
import type { AccountGateway } from "@/lib/integrations/neon/account";
import { accountState, deleteAccount, endSession, saveAccount, startSession } from "@/lib/services/account";
import { privateJson } from "@/lib/session/route";

vi.mock("@/lib/config/env", () => ({ getEnv: () => ({ NEXT_PUBLIC_APP_URL: "http://app.test" }) }));

// The real library needs the Next.js runtime; these tests never reach it.
vi.mock("@neon/auth/next/server", () => ({ createNeonAuth: () => { throw new Error("not used"); } }));

const profile: Profile = {
  id: "me", name: "Sample", headline: "", kind: "browser", country: "BD", weeklyHours: 6, roles: [], removed: [], preferences: { minZone: null, fields: [], reuseSkills: false, greenOnly: false },
  skills: [{ id: "onet-sw:python", level: 2, source: "cv", quote: "Call 01700 000000 about Python" }],
};

const fake = (over: Partial<AccountGateway> = {}): AccountGateway => ({
  user: async () => ({ email: "a@example.com" }),
  signIn: async () => ({ ok: true }),
  signUp: async () => ({ ok: true }),
  signOut: async () => undefined,
  load: async () => null,
  save: async (_d, at) => at,
  remove: async () => "removed",
  ...over,
});

describe("account service", () => {
  it("reports unavailable everywhere when no sign-in service is configured", async () => {
    expect(await accountState(null)).toEqual({ status: "unavailable" });
    for (const r of [await startSession({}, null), await saveAccount({}, new Date(), null), await endSession(null), await deleteAccount(null)]) expect(r.status).toBe(503);
  });
  it("never sends a CV quote to the account", async () => {
    const save = vi.fn<AccountGateway["save"]>(async (_d, at) => at);
    const r = await saveAccount({ profile, completed: ["x"] }, new Date("2026-12-24T00:00:00Z"), fake({ save }));
    expect(r.status).toBe(200);
    expect(JSON.stringify(save.mock.calls[0])).not.toMatch(/quote|01700/);
    expect(JSON.stringify(save.mock.calls[0])).toContain("onet-sw:python");
  });
  it("rejects a malformed profile before it reaches the store", async () => {
    const save = vi.fn<AccountGateway["save"]>();
    expect((await saveAccount({ profile: { ...profile, country: "XX" }, completed: [] }, new Date(), fake({ save }))).status).toBe(400);
    expect(save).not.toHaveBeenCalled();
  });
  it("treats an expired session as signed out, not as saved", async () => {
    expect((await saveAccount({ profile, completed: [] }, new Date(), fake({ save: async () => "signed-out" }))).status).toBe(401);
    expect((await deleteAccount(fake({ remove: async () => "signed-out" }))).status).toBe(401);
    expect(await accountState(fake({ load: async () => "signed-out" }))).toEqual({ status: "signed-out" });
  });
  it("ignores a saved row it cannot read", async () => {
    expect(await accountState(fake({ load: async () => ({ data: { old: true }, updatedAt: "x" }) }))).toMatchObject({ status: "signed-in", saved: null });
  });
  it("gives the same answer for a wrong password and an unknown email", async () => {
    const attempt = (code: string) => startSession({ mode: "sign-in", email: "a@example.com", password: "password1" }, fake({ signIn: async () => ({ ok: false, code }) }));
    expect(await attempt("INVALID_EMAIL_OR_PASSWORD")).toEqual(await attempt("USER_NOT_FOUND"));
    expect((await attempt("TOO_MANY_REQUESTS")).status).toBe(429);
  });
  it("still reports deletion when only the cookie clean-up fails", async () => {
    expect((await deleteAccount(fake({ signOut: async () => { throw new Error("gone"); } }))).status).toBe(200);
  });
});

describe("private JSON routes", () => {
  const url = "http://app.test/api/account";
  const put = (origin: string, body: string) => new Request(url, { method: "PUT", headers: { origin }, body });
  const ok = async () => ({ status: 200, body: { data: 1 } });
  it("rejects another site, bad JSON and oversized bodies without running the handler", async () => {
    const run = vi.fn(ok);
    expect((await privateJson(put("https://evil.example", "{}"), run)).status).toBe(403);
    expect((await privateJson(put("http://app.test", "{"), run)).status).toBe(400);
    expect((await privateJson(put("http://app.test", `"${"x".repeat(200_001)}"`), run)).status).toBe(413);
    expect(run).not.toHaveBeenCalled();
  });
  it("never caches and never leaks an internal error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const res = await privateJson(new Request(url), async () => { throw new Error("secret detail"); });
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain("secret detail");
    expect(res.headers.get("cache-control")).toContain("no-store");
  });
});
