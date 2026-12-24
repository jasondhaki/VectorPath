import { describe, expect, it } from "vitest";
import { ChatRequestSchema, chatStatus, cleanAnswer, recentTurns, type ChatTurn } from "@/lib/domain/match/chat";
import { publicChatPrompt } from "@/lib/llm/prompts/public-chat";
import { readGemini } from "@/lib/llm/public-chat";

const reply = (text: string, finishReason = "STOP") => ({ candidates: [{ content: { parts: [{ text: "hidden", thought: true }, { text }] }, finishReason }] });

describe("who may use the chat", () => {
  const at = (country: string | null, over = {}) => chatStatus({ live: true, paid: false, country, local: false, ...over });
  it("keeps the free key away from the UK, EEA, Switzerland and unknown places", () => {
    for (const c of ["GB", "gb", "DE", "NO", "CH", null]) expect(at(c)).toBe("region");
    for (const c of ["BD", "IN", "US"]) expect(at(c)).toBe("ready");
  });
  it("opens everywhere on a paid key and nowhere without a live model", () => {
    expect(at("GB", { paid: true })).toBe("ready");
    expect(at("BD", { live: false })).toBe("off");
    expect(at(null, { local: true })).toBe("ready");
  });
});

describe("chat request", () => {
  const ok = { agreed: true, soc: null, turns: [{ from: "you", text: "What does a welder do?" }] };
  it("needs the age and privacy box, and has no room for a profile", () => {
    expect(ChatRequestSchema.safeParse(ok).success).toBe(true);
    expect(ChatRequestSchema.safeParse({ ...ok, agreed: false }).success).toBe(false);
    expect(ChatRequestSchema.safeParse({ ...ok, profile: {} }).success).toBe(false);
    expect(ChatRequestSchema.safeParse({ ...ok, turns: [{ from: "you", text: "x".repeat(501) }] }).success).toBe(false);
    expect(ChatRequestSchema.safeParse({ ...ok, turns: [{ from: "ai", text: "x" }] }).success).toBe(false);
  });
  it("keeps recent turns and starts with a question", () => {
    const turns = Array.from({ length: 13 }, (_, i): ChatTurn => ({ from: i % 2 ? "ai" : "you", text: String(i) }));
    const kept = recentTurns(turns);
    expect(kept).toHaveLength(9);
    expect(kept[0]?.from).toBe("you");
    expect(recentTurns(turns.slice(1))[0]?.from).toBe("you");
  });
});

describe("answers", () => {
  it("reads visible text only and removes Markdown and web addresses", () => {
    expect(readGemini(reply("## Plan\n* **Read** [this](https://made-up.test)\nSee https://x.test/a"))).toEqual({ kind: "answer", text: "Plan\n• Read this\nSee (link removed)" });
    expect(cleanAnswer("a\n\n\n\nb")).toBe("a\n\nb");
  });
  it("reports blocked, cut-off and empty answers honestly", () => {
    expect(readGemini(reply("x", "SAFETY"))).toEqual({ kind: "blocked" });
    expect(readGemini({ promptFeedback: { blockReason: "SAFETY" } })).toEqual({ kind: "blocked" });
    expect(readGemini(reply("Half", "MAX_TOKENS"))).toMatchObject({ text: expect.stringContaining("cut short") as string });
    expect(() => readGemini({ candidates: [] })).toThrow("no text");
  });
  it("gives the model public role facts only", () => {
    const p = publicChatPrompt({ title: "Welders", description: "Join metal.", tasks: ["Weld parts."], education: [] });
    expect(p).toContain("Weld parts.");
    expect(publicChatPrompt(null)).not.toContain("O*NET 31.0");
  });
});
