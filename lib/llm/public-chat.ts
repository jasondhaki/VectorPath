import "server-only";
import { z } from "zod";
import { cleanAnswer, type ChatTurn } from "@/lib/domain/match/chat";
import { publicChatPrompt, type PublicRole } from "./prompts/public-chat";

// One Gemini call for the public chat (https://ai.google.dev/api/generate-content, checked 2026-12-25). Content is never logged.

const SAFETY = ["HARASSMENT", "HATE_SPEECH", "SEXUALLY_EXPLICIT", "DANGEROUS_CONTENT"].map((c) => ({ category: `HARM_CATEGORY_${c}`, threshold: "BLOCK_MEDIUM_AND_ABOVE" }));
const Response_ = z.object({
  candidates: z.array(z.object({ content: z.object({ parts: z.array(z.object({ text: z.string().optional(), thought: z.boolean().optional() })).optional() }).optional(), finishReason: z.string().optional() })).optional(),
  promptFeedback: z.object({ blockReason: z.string().optional() }).optional(),
});
export type ChatResult = { kind: "answer"; text: string } | { kind: "blocked" } | { kind: "busy" };

export function readGemini(json: unknown): ChatResult {
  const { candidates, promptFeedback } = Response_.parse(json);
  const first = candidates?.[0];
  const reason = first?.finishReason ?? "STOP";
  if (promptFeedback?.blockReason || !["STOP", "MAX_TOKENS"].includes(reason)) return { kind: "blocked" };
  const text = cleanAnswer((first?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? "").join(""));
  if (!text) throw new Error("the model returned no text");
  return { kind: "answer", text: reason === "MAX_TOKENS" ? `${text}\n\n(The answer was cut short. Ask for a smaller part of it.)` : text };
}

export async function askGemini(o: { key: string; model: string; role: PublicRole | null; turns: readonly ChatTurn[] }): Promise<ChatResult> {
  let res: Response;
  try {
    res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(o.model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": o.key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: publicChatPrompt(o.role) }] },
        contents: o.turns.map((t) => ({ role: t.from === "you" ? "user" : "model", parts: [{ text: t.text }] })),
        generationConfig: { maxOutputTokens: 2048, thinkingConfig: { thinkingLevel: "low" } },
        safetySettings: SAFETY,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw new Error("Gemini did not answer");
  }
  if (res.status === 429 || res.status === 503) return { kind: "busy" };
  if (!res.ok) throw new Error(`Gemini returned ${res.status}`);
  return readGemini(await res.json());
}
