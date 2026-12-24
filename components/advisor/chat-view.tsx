"use client";

import { LoaderCircle, Send } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { z } from "zod";
import { accountRequest as request } from "@/components/account/sync";
import { useRoleAnswers } from "@/components/opportunities/role-advice";
import { inputClass, panelClass } from "@/components/shared/controls";
import { PageHeader } from "@/components/shared/page-header";
import { stateActionClass, stateSecondaryActionClass } from "@/components/shared/state-panel";
import { useWorkspace } from "@/components/workspace/workspace";
import { ChatReplySchema, ChatStatusSchema, QUESTION_MAX, recentTurns, type ChatStatus, type ChatTurn } from "@/lib/domain/match/chat";
import type { RoleMatch } from "@/lib/domain/match/engine";

interface Message { from: "you" | "app"; label: string; body: ReactNode; /** Present on turns the AI has seen or written. */ turn?: ChatTurn }

const OFF: Readonly<Record<Exclude<ChatStatus, "ready">, string>> = {
  off: "AI chat is not switched on, so this question was not sent anywhere. The suggested questions work now.",
  region: "AI chat is not available in your region, so this question was not sent anywhere. The suggested questions work everywhere.",
};
const INTRO: Readonly<Record<ChatStatus, string>> = {
  ready: "Ask about jobs, skills and how to learn them. An AI model answers, and it can be wrong. It does not see any profile, CV or score.",
  off: "The AI model is not switched on in this copy of the site. Suggested questions still get an answer, worked out from the scores.",
  region: "The free AI service cannot be offered to visitors in the UK, the EEA or Switzerland. Suggested questions still get an answer, worked out from the scores.",
};

/** General careers chat. Suggested questions use the score formula and never leave the page; typed ones go to the AI. */
export function ChatView() {
  const { ctx, set, ranking } = useWorkspace();
  const [status, setStatus] = useState<ChatStatus | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState("");
  const [soc, setSoc] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const best = set.matches.get(ranking.ranked[0]?.candidate.result.soc ?? "");
  // Every role, in alphabetical order: a list of this person's matches would tell the AI service something about their profile.
  const roles = useMemo(() => [...ctx.ref.roles.values()].sort((a, b) => a.title.localeCompare(b.title)), [ctx.ref]);

  useEffect(() => {
    let live = true;
    request("/api/advisor", "GET").then((j) => z.object({ data: z.object({ status: ChatStatusSchema }) }).parse(j).data.status).catch((): ChatStatus => "off").then((s) => { if (live) setStatus(s); });
    return () => { live = false; };
  }, []);
  useEffect(() => { if (messages.length > 0) end.current?.scrollIntoView({ block: "nearest" }); }, [messages, busy]);

  const add = (...m: Message[]) => setMessages((all) => [...all, ...m]);
  const send = async (e: FormEvent) => {
    e.preventDefault();
    const question = text.trim();
    if (!question || busy || status === null) return;
    setProblem(null);
    if (status !== "ready") {
      add({ from: "you", label: "You", body: question }, { from: "app", label: status === "off" ? "Not switched on" : "Not available", body: OFF[status] });
      setText("");
      return;
    }
    const turn: ChatTurn = { from: "you", text: question };
    setBusy(true);
    try {
      const turns = recentTurns([...messages.flatMap((m) => m.turn ?? []), turn]);
      const reply = z.object({ data: ChatReplySchema }).parse(await request("/api/advisor", "POST", { agreed, soc: soc || null, turns })).data;
      add(
        { from: "you", label: "You", body: question, turn },
        { from: "app", label: "Written by AI. Check anything important.", turn: { from: "ai", text: reply.text }, body: <><p className="whitespace-pre-line">{reply.text}</p>{reply.removed > 0 && <p className="mt-3 text-sm text-muted-foreground">Contact details were removed from your question before it was sent.</p>}</> },
      );
      setText("");
    } catch (err) {
      setProblem(err instanceof Error && !(err instanceof z.ZodError) ? err.message : "The AI did not answer. Try again in a moment."); // the question stays in the box
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-3xl">
      <PageHeader title="AI chat">{status ? INTRO[status] : "Checking whether the AI is available."}</PageHeader>
      <section aria-label="Conversation" className={panelClass}>
        <div role="log" aria-label="Messages" className="space-y-5 p-5">
          {messages.length === 0 && !busy && <p className="text-foreground-secondary">No questions yet. Pick one below, or type your own.</p>}
          {messages.map((m, i) => (
            <div key={i} className={m.from === "you" ? "ml-auto w-fit max-w-[85%] rounded-lg bg-selection px-4 py-3" : "max-w-[68ch]"}>
              <p className="mb-1 text-sm text-muted-foreground">{m.label}</p>
              <div className="break-words leading-relaxed">{m.body}</div>
            </div>
          ))}
          {busy && <p className="flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle aria-hidden className="size-4 animate-spin" />Writing an answer</p>}
          <div ref={end} />
        </div>
        {best && <Suggestions match={best} onPick={(q, label, body) => add({ from: "you", label: "You", body: q }, { from: "app", label, body })} />}
        <form onSubmit={(e) => void send(e)} className="space-y-4 border-t border-border p-5">
          {status === "ready" && (
            <div>
              <label htmlFor="about" className="mb-2 block text-sm font-medium">Talk about</label>
              <select id="about" value={soc} onChange={(e) => setSoc(e.target.value)} className={inputClass}>
                <option value="">Work and skills in general</option>
                {roles.map((r) => <option key={r.soc} value={r.soc}>{r.title}</option>)}
              </select>
            </div>
          )}
          <div>
            <label htmlFor="question" className="mb-2 block text-sm font-medium">Your question</label>
            <div className="flex gap-3">
              <input id="question" value={text} onChange={(e) => setText(e.target.value)} maxLength={QUESTION_MAX} required autoComplete="off" className={inputClass} aria-describedby="question-note" />
              <button type="submit" disabled={busy || status === null} className={`${stateActionClass} gap-2 disabled:cursor-not-allowed disabled:bg-raised disabled:text-muted-foreground`}><Send aria-hidden className="size-4" />Send</button>
            </div>
          </div>
          {status === "ready" && (
            <label className="flex min-h-11 items-start gap-3 text-sm leading-relaxed text-foreground-secondary">
              <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} required className="mt-0.5 size-5 shrink-0 accent-primary" />
              <span>I am 18 or older, and I will not type names, contact details, health information or anything else private.</span>
            </label>
          )}
          {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
          <p id="question-note" className="text-sm leading-relaxed text-muted-foreground">
            {status === "ready"
              ? "Your question, the answers above it and the role you choose go to Google Gemini’s free service. Google may use them to improve its products, and people there may read them. This site does not save them."
              : "Questions stay on this page and disappear when you leave it."}
          </p>
        </form>
      </section>
    </div>
  );
}

function Suggestions({ match, onPick }: { match: RoleMatch; onPick: (question: string, label: string, body: ReactNode) => void }) {
  const answers = useRoleAnswers(match);
  return (
    <div className="border-t border-border p-5">
      <h2 className="mb-1 text-sm font-medium">Questions about your top match, {match.role.title}</h2>
      <p className="mb-3 text-sm text-muted-foreground">Worked out on this page from the score. Nothing is sent to the AI.</p>
      <div className="flex flex-wrap gap-2">
        {answers.map(([q, a]) => <button key={q} type="button" onClick={() => onPick(q, `Worked out from the score for ${match.role.title}, not by AI`, a)} className={`${stateSecondaryActionClass} text-left`}>{q}</button>)}
      </div>
    </div>
  );
}
