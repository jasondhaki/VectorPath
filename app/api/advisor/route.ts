import { ChatRequestSchema } from "@/lib/domain/match/chat";
import { advise, advisorStatus, type AdvisorReply } from "@/lib/services/advisor";
import { privateJson } from "@/lib/session/route";

export const maxDuration = 45;

const place = (r: Request) => r.headers.get("x-vercel-ip-country");
const FAILED: Readonly<Record<Exclude<AdvisorReply["kind"], "answer">, readonly [number, string]>> = {
  blocked: [422, "The AI declined to answer that. Try asking about a job, a skill or how to learn it."],
  busy: [429, "The free AI limit is used up for now. Try again in a few minutes."],
  "slow-down": [429, "You have asked a lot of questions in a short time. Wait a minute, then try again."],
  unavailable: [403, "AI chat is not available here."],
  "unknown-role": [400, "That role is not in the list. Choose another one."],
};

export const GET = (request: Request) => privateJson(request, async () => ({ status: 200, body: { data: { status: advisorStatus(place(request)) } } }));

export const POST = (request: Request) => privateJson(request, async (body) => {
  const parsed = ChatRequestSchema.safeParse(body);
  if (!parsed.success) return { status: 400, body: { error: { message: "The question could not be read. Keep it under 500 characters." } } };
  const visitor = request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const reply = await advise(parsed.data, visitor, place(request), Date.now());
  if (reply.kind === "answer") return { status: 200, body: { data: { text: reply.text, removed: reply.removed } } };
  const [status, message] = FAILED[reply.kind];
  return { status, body: { error: { message } } };
}, "The AI did not answer. Try again in a moment.");
