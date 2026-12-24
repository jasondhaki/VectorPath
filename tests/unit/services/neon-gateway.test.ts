import { beforeEach, describe, expect, it, vi } from "vitest";
import { neonAccounts } from "@/lib/integrations/neon/account";

type Result = { data: unknown; error: { status: number } | null };
const auth = { token: vi.fn<() => Promise<Result>>(), getSession: vi.fn<() => Promise<Result>>(), signOut: vi.fn<() => Promise<Result>>() };
vi.mock("@neon/auth/next/server", () => ({ createNeonAuth: () => auth }));
vi.mock("@/lib/config/env", () => ({ getEnv: () => ({ NEON_AUTH_BASE_URL: "https://auth.test", NEON_DATA_API_URL: "https://data.test", NEON_AUTH_COOKIE_SECRET: "x".repeat(32) }) }));

const gateway = () => {
  const g = neonAccounts();
  if (!g) throw new Error("not configured");
  return g;
};
const down: Result = { data: null, error: { status: 502 } };
const nobody: Result = { data: null, error: { status: 401 } };

describe("sign-in service failures", () => {
  beforeEach(() => vi.resetAllMocks());
  it("never reports an outage as signed out", async () => {
    auth.getSession.mockResolvedValue(down);
    auth.token.mockResolvedValue(down);
    auth.signOut.mockResolvedValue(down);
    await expect(gateway().user()).rejects.toThrow("502");
    await expect(gateway().load()).rejects.toThrow("502");
    await expect(gateway().remove()).rejects.toThrow("502");
    await expect(gateway().signOut()).rejects.toThrow("502");
  });
  it("reads a missing session as signed out", async () => {
    auth.getSession.mockResolvedValue({ data: null, error: null });
    auth.token.mockResolvedValue(nobody);
    expect(await gateway().user()).toBeNull();
    expect(await gateway().load()).toBe("signed-out");
    expect(await gateway().save({}, "x")).toBe("signed-out");
  });
});
