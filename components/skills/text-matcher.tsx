"use client";

import { useId, useState } from "react";
import { plural } from "@/components/shared/format";
import { stateActionClass, stateSecondaryActionClass } from "@/components/shared/state-panel";
import { redactContacts } from "@/lib/domain/redaction/redact";
import type { Reference } from "@/lib/domain/match/reference";
import { matchText, matchTitles, type TextCandidate, type TitleCandidate } from "@/lib/domain/match/text-match";
import { TEXT_LIMITS } from "@/lib/domain/redaction/limits";
import { CvReadError, readCv } from "@/components/upload/read-cv";
import { loadTitles } from "./pickers";

const MAX_CHARS = TEXT_LIMITS.extractedCv;

interface Props {
  refData: Reference;
  label: string;
  hint: string;
  action: string;
  /** Verb for the confirm button, e.g. "Add" or "Compare". */
  confirm: string;
  exclude?: ReadonlySet<string>;
  allowFile?: boolean;
  /** Also suggest past jobs. None is ticked at first: a title in a CV may be someone else's, or an aim. */
  suggestJobs?: boolean;
  onConfirm: (accepted: TextCandidate[], jobs: TitleCandidate[]) => void;
}

const toggled = (set: ReadonlySet<string>, id: string, on: boolean) => { const next = new Set(set); if (on) next.add(id); else next.delete(id); return next; };

/** Finds named skills in pasted text, on this device, and lets the person confirm each one. */
export function TextMatcher({ refData, label, hint, action, confirm, exclude, allowFile = false, suggestJobs = false, onConfirm }: Props) {
  const [text, setText] = useState("");
  const [found, setFound] = useState<TextCandidate[] | null>(null);
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const id = useId();
  const [jobs, setJobs] = useState<TitleCandidate[]>([]);
  const [held, setHeld] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (source: string) => {
    setOff(new Set());
    setHeld(new Set());
    const clean = redactContacts(source).text;
    setJobs(suggestJobs ? matchTitles(refData, await loadTitles(), clean) : []);
    setFound(matchText(refData, clean).filter((c) => !exclude?.has(c.id)));
  };
  const openFile = async (file: File | undefined) => {
    setError(null);
    if (!file) return;
    setFound(null);
    setBusy(file.name);
    try {
      const read = await readCv(file);
      setText(read);
      await run(read);
    } catch (e) {
      setError(e instanceof CvReadError ? e.message : "This file could not be read. Paste its text below instead.");
    } finally {
      setBusy(null);
    }
  };
  const accepted = found?.filter((c) => !off.has(c.id)) ?? [];
  return (
    <div>
      {allowFile && (
        <div className="mb-5">
          <label htmlFor={`${id}-file`} className="mb-1 block text-sm font-medium">CV file</label>
          <p id={`${id}-file-hint`} className="mb-2 text-sm text-muted-foreground">PDF, Word (.docx) or .txt, up to 4 MB. It is read on this device and never uploaded.</p>
          <input
            id={`${id}-file`} aria-describedby={`${id}-file-hint`} type="file" disabled={busy !== null}
            accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
            // Clearing the value lets someone pick the same file again after fixing it.
            onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; void openFile(file); }}
            className="block w-full text-sm text-foreground-secondary file:mr-3 file:min-h-11 file:cursor-pointer file:rounded-md file:border file:border-solid file:border-input file:bg-raised file:px-4 file:font-medium file:text-foreground"
          />
          <p role="status" className="mt-2 text-sm text-foreground-secondary">{busy ? `Reading ${busy}` : ""}</p>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </div>
      )}
      <label htmlFor={id} className="mb-1 block text-sm font-medium">{label}</label>
      <p id={`${id}-hint`} className="mb-2 max-w-[68ch] text-sm text-muted-foreground">{hint}</p>
      <textarea
        id={id} aria-describedby={`${id}-hint`} rows={7} maxLength={MAX_CHARS} value={text}
        onChange={(e) => { setText(e.target.value); setFound(null); }}
        className="w-full rounded-md border border-input bg-raised p-3 text-sm leading-relaxed text-foreground"
      />
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => void run(text)} disabled={text.trim().length === 0} className={`${stateSecondaryActionClass} disabled:cursor-not-allowed disabled:text-muted-foreground`}>{action}</button>
      </div>
      <div role="status">
        {found?.length === 0 && (
          <p className="mt-4 max-w-[68ch] text-sm text-foreground-secondary">No {exclude?.size ? "new " : ""}skills were recognised. This looks for the names of tools and subjects, so it misses skills described in other words. You can add those by hand.</p>
        )}
      </div>
      {found && jobs.length > 0 && (
        <fieldset className="mt-5 rounded-lg border border-border bg-card p-4">
          <legend className="px-1 text-sm font-medium">Jobs named in your text. Tick the ones you have held.</legend>
          <ul className="divide-y divide-border">
            {jobs.map((j) => (
              <li key={j.soc}>
                <label className="flex min-h-11 cursor-pointer items-start gap-3 py-2">
                  <input type="checkbox" checked={held.has(j.soc)} className="mt-1 size-4 accent-primary" onChange={(e) => setHeld(toggled(held, j.soc, e.target.checked))} />
                  <span>
                    <span className="block text-sm font-medium">{j.title}</span>
                    <q className="block break-words text-sm text-muted-foreground">{j.quote}</q>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      )}
      {found && found.length + jobs.length > 0 && (
        <fieldset className="mt-5 rounded-lg border border-border bg-card p-4">
          <legend className="px-1 text-sm font-medium">Found in your text. Untick anything that is wrong.</legend>
          <ul className="divide-y divide-border">
            {found.map((c) => (
              <li key={c.id}>
                <label className="flex min-h-11 cursor-pointer items-start gap-3 py-2">
                  <input
                    type="checkbox" checked={!off.has(c.id)} className="mt-1 size-4 accent-primary"
                    onChange={(e) => setOff(toggled(off, c.id, !e.target.checked))}
                  />
                  <span>
                    <span className="block text-sm font-medium">{c.name}</span>
                    <q className="block break-words text-sm text-muted-foreground">{c.quote}</q>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <button type="button" disabled={accepted.length + held.size === 0} onClick={() => { onConfirm(accepted, jobs.filter((j) => held.has(j.soc))); setFound(null); setText(""); }} className={`${stateActionClass} mt-3 disabled:cursor-not-allowed disabled:bg-raised disabled:text-muted-foreground`}>
            {confirm} {[held.size && plural(held.size, "job"), (accepted.length || !held.size) && plural(accepted.length, "skill")].filter(Boolean).join(" and ")}
          </button>
        </fieldset>
      )}
    </div>
  );
}
