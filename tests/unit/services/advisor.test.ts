import { beforeEach, describe, expect, it, vi } from "vitest";
import { ROLE_TITLES } from "@/lib/services/demo";
import { advise } from "@/lib/services/advisor";
import { RecentUse } from "@/lib/session/window";

const { askGemini, env } = vi.hoisted(() => ({
  askGemini: vi.fn(),
  env: { LLM_MODE: "live", GEMINI_TIER: "unpaid", GEMINI_API_KEY: "test-key", LLM_GENERAL_MODEL: "test-model" },
}));
vi.mock("@/lib/llm/public-chat", () => ({ askGemini }));
vi.mock("@/lib/config/env", async (original) => ({ ...(await original<object>()), getEnv: () => env }));

const ask = (text: string, soc: string | null = null) => ({ agreed: true as const, soc, turns: [{ from: "you" as const, text }] });

describe("advise", () => {
  beforeEach(() => { askGemini.mockReset(); askGemini.mockResolvedValue({ kind: "answer", text: "Fine." }); });
  it("strips contact details before anything is sent", async () => {
    const r = await advise(ask("Mail me at sample@example.com about welding"), "v1", "BD", 0);
    expect(r).toEqual({ kind: "answer", text: "Fine.", removed: 1 });
    expect(JSON.stringify(askGemini.mock.calls)).not.toContain("sample@example.com");
  });
  it("sends nothing from a region the free key cannot serve, or for an unknown role", async () => {
    expect(await advise(ask("Hi"), "v2", "GB", 0)).toEqual({ kind: "unavailable" });
    expect(await advise(ask("Hi", "../secret"), "v2", "BD", 0)).toEqual({ kind: "unknown-role" });
    expect(askGemini).not.toHaveBeenCalled();
  });
  it("adds public facts for a chosen role", async () => {
    await advise(ask("What is it like?", "51-8021.00"), "v3", "IN", 0);
    expect(askGemini.mock.calls[0]?.[0]).toMatchObject({ role: { title: ROLE_TITLES["51-8021.00"] } });
  });
  it("slows one visitor down without blocking others", async () => {
    for (let i = 0; i < 4; i++) expect((await advise(ask("Hi"), "fast", "BD", 1_000_000)).kind).toBe("answer");
    expect((await advise(ask("Hi"), "fast", "BD", 1_000_000)).kind).toBe("slow-down");
    expect((await advise(ask("Hi"), "other", "BD", 1_000_000)).kind).toBe("answer");
  });
});

describe("RecentUse", () => {
  it("allows up to the limit in each period, then again once it has passed", () => {
    const w = new RecentUse([{ max: 2, ms: 10 }, { max: 3, ms: 100 }]);
    expect([w.take("a", 0), w.take("a", 1), w.take("a", 2), w.take("a", 20), w.take("a", 40), w.take("a", 101)]).toEqual([true, true, false, true, false, true]);
  });
});
