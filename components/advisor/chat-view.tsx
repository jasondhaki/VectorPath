"use client";

import { Send } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { inputClass, panelClass } from "@/components/shared/controls";
import { PageHeader } from "@/components/shared/page-header";
import { stateActionClass, stateSecondaryActionClass } from "@/components/shared/state-panel";
import { useRoleAnswers } from "@/components/opportunities/role-advice";
import { useWorkspace } from "@/components/workspace/workspace";
import type { RoleMatch } from "@/lib/domain/match/engine";

interface Message { from: "you" | "app"; label: string; body: ReactNode }

const OFF = "AI chat is not switched on, so this question was not sent anywhere. The suggested questions work now.";

/** The chat screen. No model is connected: typed questions stay on the page, and suggested ones use the score formula. */
export function ChatView() {
  const { profile, set, ranking } = useWorkspace();
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState("");
  const best = set.matches.get(ranking.ranked[0]?.candidate.result.soc ?? "");
  const add = (question: string, label: string, body: ReactNode) => setMessages((m) => [...m, { from: "you", label: "You", body: question }, { from: "app", label, body }]);
  const send = (e: FormEvent) => {
    e.preventDefault();
    const question = text.trim();
    if (!question) return;
    add(question, "Not switched on", OFF);
    setText("");
  };
  return (
    <div className="max-w-3xl">
      <PageHeader title="AI chat">Ask about roles, gaps and plans for {profile.name}. The AI model is not switched on in this demo. Suggested questions still get an answer, worked out from the scores.</PageHeader>
      <section aria-label="Conversation" className={panelClass}>
        <div role="log" aria-label="Messages" className="space-y-5 p-5">
          {messages.length === 0 && <p className="text-foreground-secondary">No questions yet. Pick one below, or type your own to see how the chat looks.</p>}
          {messages.map((m, i) => (
            <div key={i} className={m.from === "you" ? "ml-auto w-fit max-w-[85%] rounded-lg bg-selection px-4 py-3" : "max-w-[68ch]"}>
              <p className="mb-1 text-sm text-muted-foreground">{m.label}</p>
              <div className="break-words leading-relaxed">{m.body}</div>
            </div>
          ))}
        </div>
        {best && <Suggestions match={best} onPick={add} />}
        <form onSubmit={send} className="border-t border-border p-5">
          <label htmlFor="question" className="mb-2 block text-sm font-medium">Your question</label>
          <div className="flex gap-3">
            <input id="question" value={text} onChange={(e) => setText(e.target.value)} maxLength={500} autoComplete="off" className={inputClass} aria-describedby="question-note" />
            <button type="submit" className={`${stateActionClass} gap-2`}><Send aria-hidden className="size-4" />Send</button>
          </div>
          <p id="question-note" className="mt-2 text-sm text-muted-foreground">Questions stay on this page and disappear when you leave it.</p>
        </form>
      </section>
    </div>
  );
}

function Suggestions({ match, onPick }: { match: RoleMatch; onPick: (question: string, label: string, body: ReactNode) => void }) {
  const answers = useRoleAnswers(match);
  return (
    <div className="border-t border-border p-5">
      <h2 className="mb-3 text-sm font-medium">Questions about your top match, {match.role.title}</h2>
      <div className="flex flex-wrap gap-2">
        {answers.map(([q, a]) => <button key={q} type="button" onClick={() => onPick(q, `Worked out from the score for ${match.role.title}, not by AI`, a)} className={`${stateSecondaryActionClass} text-left`}>{q}</button>)}
      </div>
    </div>
  );
}
