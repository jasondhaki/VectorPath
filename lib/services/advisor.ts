import "server-only";
import { getEnv, resolveModelMode } from "@/lib/config/env";
import { chatStatus, recentTurns, type ChatRequest, type ChatStatus } from "@/lib/domain/match/chat";
import { redactContacts } from "@/lib/domain/redaction/redact";
import { askGemini } from "@/lib/llm/public-chat";
import { DAY, MINUTE, RecentUse } from "@/lib/session/window";
import { ROLE_TITLES } from "./demo";
import { roleFacts } from "./reference";

// Everyone together, then each visitor. Visitor addresses are held in memory only, to count requests.
const everyone = new RecentUse([{ max: 8, ms: MINUTE }, { max: 200, ms: DAY }]);
const visitors = new RecentUse([{ max: 4, ms: MINUTE }, { max: 30, ms: DAY }]);

/** `country` is where the visitor connects from, as reported by the host; null when unknown. */
export function advisorStatus(country: string | null): ChatStatus {
  const env = getEnv();
  return chatStatus({ live: resolveModelMode(env).general === "gemini", paid: env.GEMINI_TIER === "paid", country, local: process.env.NODE_ENV !== "production" });
}

export type AdvisorReply = { kind: "answer"; text: string; removed: number } | { kind: "blocked" | "busy" | "slow-down" | "unavailable" | "unknown-role" };

/** Answers a general careers question. Contact details are stripped from what the visitor typed before it is sent. */
export async function advise(request: ChatRequest, visitor: string, country: string | null, now: number): Promise<AdvisorReply> {
  const env = getEnv();
  if (advisorStatus(country) !== "ready" || !env.GEMINI_API_KEY) return { kind: "unavailable" };
  const { soc } = request;
  if (soc !== null && !Object.hasOwn(ROLE_TITLES, soc)) return { kind: "unknown-role" };
  if (!visitors.take(visitor, now)) return { kind: "slow-down" };
  if (!everyone.take("all", now)) return { kind: "busy" };
  let removed = 0;
  const turns = recentTurns(request.turns).map((t, i, all) => {
    if (t.from === "ai") return t;
    const r = redactContacts(t.text);
    if (i === all.length - 1) removed = r.removed.reduce((n, x) => n + x.count, 0);
    return { ...t, text: r.text };
  });
  const facts = soc === null ? null : roleFacts(soc);
  const role = soc !== null && facts ? { title: ROLE_TITLES[soc] ?? soc, ...facts } : null;
  const result = await askGemini({ key: env.GEMINI_API_KEY, model: env.LLM_GENERAL_MODEL, role, turns });
  return result.kind === "answer" ? { ...result, removed } : result;
}
