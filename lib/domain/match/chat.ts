import { z } from "zod";

// AI chat contract. On the free Gemini tier Google may use and review what is sent, so a request can hold only the typed
// question, earlier turns and a public role code. There is no field for a profile, a CV or a score.

export const QUESTION_MAX = 500;
const ANSWER_MAX = 6000;
const TURNS_MAX = 9;

export const ChatTurnSchema = z.discriminatedUnion("from", [
  z.strictObject({ from: z.literal("you"), text: z.string().trim().min(1).max(QUESTION_MAX) }),
  z.strictObject({ from: z.literal("ai"), text: z.string().min(1).max(ANSWER_MAX) }),
]);
export type ChatTurn = z.infer<typeof ChatTurnSchema>;
export const ChatRequestSchema = z.strictObject({
  /** The visitor ticked "I am 18 or older and will not include personal details". */
  agreed: z.literal(true),
  soc: z.string().nullable(),
  turns: z.array(ChatTurnSchema).min(1).max(TURNS_MAX).refine((t) => t.at(-1)?.from === "you", "the last turn is a question"),
});
export type ChatRequest = z.infer<typeof ChatRequestSchema>;
export const ChatReplySchema = z.object({ text: z.string(), removed: z.number() });
export const ChatStatusSchema = z.enum(["ready", "region", "off"]);
export type ChatStatus = z.infer<typeof ChatStatusSchema>;

/** The newest turns that fit, starting with a question. */
export function recentTurns(turns: readonly ChatTurn[]): ChatTurn[] {
  const recent = turns.slice(-TURNS_MAX);
  return recent.slice(Math.max(0, recent.findIndex((t) => t.from === "you")));
}

/** The model is told to write plain text. This removes stray Markdown marks and any web address, which could be made up. */
export const cleanAnswer = (s: string) => s
  .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/\b(?:https?:\/\/|www\.)\S+/gi, "(link removed)")
  .replace(/^#{1,6}\s+/gm, "").replace(/\*\*|__|`/g, "").replace(/^[*-]\s+/gm, "• ").replace(/\n{3,}/g, "\n\n").trim().slice(0, ANSWER_MAX);

/** EEA (with its outermost regions), Switzerland and the UK: Gemini's terms allow only paid keys for visitors there. */
const PAID_ONLY = new Set("AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS LI NO CH GB AX GF GP MQ RE YT MF".split(" "));

export function chatStatus(o: { live: boolean; paid: boolean; country: string | null; local: boolean }): ChatStatus {
  if (!o.live) return "off";
  if (o.paid || (o.local && o.country === null)) return "ready";
  return o.country === null || PAID_ONLY.has(o.country.toUpperCase()) ? "region" : "ready"; // unknown place: do not send
}
