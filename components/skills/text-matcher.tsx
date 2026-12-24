"use client";

import { useId, useState } from "react";
import { stateActionClass, stateSecondaryActionClass } from "@/components/shared/state-panel";
import { redactContacts } from "@/lib/domain/redaction/redact";
import type { Reference } from "@/lib/domain/match/reference";
import { matchText, type TextCandidate } from "@/lib/domain/match/text-match";

const MAX_CHARS = 60_000;

interface Props {
  refData: Reference;
  label: string;
  hint: string;
  action: string;
  /** Verb for the confirm button, e.g. "Add" or "Compare". */
  confirm: string;
  exclude?: ReadonlySet<string>;
  allowFile?: boolean;
  onConfirm: (accepted: TextCandidate[]) => void;
}

/** Finds named skills in pasted text, on this device, and lets the person confirm each one. */
export function TextMatcher({ refData, label, hint, action, confirm, exclude, allowFile = false, onConfirm }: Props) {
  const [text, setText] = useState("");
  const [found, setFound] = useState<TextCandidate[] | null>(null);
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const id = useId();
  const run = () => {
    setOff(new Set());
    setFound(matchText(refData, redactContacts(text).text).filter((c) => !exclude?.has(c.id)));
  };
  const openFile = async (file: File | undefined) => {
    setError(null);
    if (!file) return;
    if (!/\.txt$/i.test(file.name)) return setError("Only plain .txt files can be read here. For a PDF or Word file, copy its text and paste it above.");
    if (file.size > MAX_CHARS * 4) return setError("That file is too large. Paste the relevant part instead.");
    setText((await file.text()).slice(0, MAX_CHARS));
    setFound(null);
  };
  const accepted = found?.filter((c) => !off.has(c.id)) ?? [];
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium">{label}</label>
      <p id={`${id}-hint`} className="mb-2 max-w-[68ch] text-sm text-muted-foreground">{hint}</p>
      <textarea
        id={id} aria-describedby={`${id}-hint`} rows={7} maxLength={MAX_CHARS} value={text}
        onChange={(e) => { setText(e.target.value); setFound(null); }}
        className="w-full rounded-md border border-input bg-raised p-3 text-sm leading-relaxed text-foreground"
      />
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="button" onClick={run} disabled={text.trim().length === 0} className={`${stateSecondaryActionClass} disabled:cursor-not-allowed disabled:text-muted-foreground`}>{action}</button>
        {allowFile && (
          <label className="text-sm text-foreground-secondary">
            <span className="mr-2">or open a .txt file</span>
            <input type="file" accept=".txt,text/plain" onChange={(e) => void openFile(e.target.files?.[0])} className="max-w-60 text-sm file:mr-3 file:min-h-11 file:rounded-md file:border file:border-solid file:border-input file:bg-raised file:px-3 file:text-foreground" />
          </label>
        )}
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      <div role="status">
        {found?.length === 0 && (
          <p className="mt-4 max-w-[68ch] text-sm text-foreground-secondary">No {exclude?.size ? "new " : ""}skills were recognised. This looks for the names of tools and subjects, so it misses skills described in other words. You can add those by hand.</p>
        )}
      </div>
      {found && found.length > 0 && (
        <fieldset className="mt-5 rounded-lg border border-border bg-card p-4">
          <legend className="px-1 text-sm font-medium">Found in your text. Untick anything that is wrong.</legend>
          <ul className="divide-y divide-border">
            {found.map((c) => (
              <li key={c.id}>
                <label className="flex min-h-11 cursor-pointer items-start gap-3 py-2">
                  <input
                    type="checkbox" checked={!off.has(c.id)} className="mt-1 size-4 accent-primary"
                    onChange={(e) => setOff((prev) => { const next = new Set(prev); if (e.target.checked) next.delete(c.id); else next.add(c.id); return next; })}
                  />
                  <span>
                    <span className="block text-sm font-medium">{c.name}</span>
                    <q className="block break-words text-sm text-muted-foreground">{c.quote}</q>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <button type="button" disabled={accepted.length === 0} onClick={() => { onConfirm(accepted); setFound(null); setText(""); }} className={`${stateActionClass} mt-3 disabled:cursor-not-allowed disabled:bg-raised disabled:text-muted-foreground`}>
            {confirm} {accepted.length} {accepted.length === 1 ? "skill" : "skills"}
          </button>
        </fieldset>
      )}
    </div>
  );
}
