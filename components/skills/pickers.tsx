"use client";

import { useEffect, useId, useState } from "react";
import { z } from "zod";
import { inputClass } from "@/components/shared/controls";
import { CATEGORY } from "@/components/shared/format";
import type { Reference } from "@/lib/domain/match/reference";

const TitlesSchema = z.record(z.string(), z.array(z.string()));
let titles: Promise<Record<string, string[]>> | null = null;
export const loadTitles = () => (titles ??= fetch("/reference/titles.json").then((r) => r.json()).then((j: unknown) => TitlesSchema.parse(j)).catch(() => {
  titles = null; // official titles still work without this file
  return {};
}));

interface Option { id: string; label: string; detail: string }
const MAX = 8;

function SearchPicker({ label, placeholder, search, onPick, onFocus }: { label: string; placeholder: string; search: (q: string) => Option[]; onPick: (id: string) => void; onFocus?: () => void }) {
  const [query, setQuery] = useState("");
  const id = useId();
  const q = query.trim().toLowerCase();
  const results = q.length < 2 ? [] : search(q).slice(0, MAX);
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium">{label}</label>
      <input id={id} type="search" autoComplete="off" value={query} placeholder={placeholder} onFocus={onFocus} onChange={(e) => setQuery(e.target.value)} className={inputClass} />
      <p role="status" className="sr-only">{q.length >= 2 ? `${results.length} results` : ""}</p>
      {results.length > 0 && (
        <ul aria-label={`${label} results`} className="mt-2 divide-y divide-border rounded-md border border-input bg-popover">
          {results.map((o) => (
            <li key={o.id}>
              <button type="button" className="flex min-h-11 w-full flex-col items-start justify-center px-3 py-2 text-left text-sm hover:bg-selection" onClick={() => { onPick(o.id); setQuery(""); }}>
                <span className="font-medium">{o.label}</span>
                <span className="text-xs text-muted-foreground">{o.detail}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {q.length >= 2 && results.length === 0 && <p className="mt-2 text-sm text-muted-foreground">Nothing matches “{query.trim()}”. Try a broader word.</p>}
    </div>
  );
}

const startsFirst = (q: string) => (a: string, b: string) => Number(b.toLowerCase().startsWith(q)) - Number(a.toLowerCase().startsWith(q)) || a.length - b.length;

export function RolePicker({ refData, label, onPick, exclude = [] }: { refData: Reference; label: string; onPick: (soc: string) => void; exclude?: readonly string[] }) {
  const [alt, setAlt] = useState<Record<string, string[]>>({});
  const [wanted, setWanted] = useState(false);
  useEffect(() => {
    if (wanted) void loadTitles().then(setAlt);
  }, [wanted]);
  return (
    <SearchPicker
      label={label}
      placeholder="Search job titles, such as electrician"
      onFocus={() => setWanted(true)}
      onPick={onPick}
      search={(q) => {
        const hits: { id: string; label: string; via: string }[] = [];
        for (const r of refData.roles.values()) {
          if (exclude.includes(r.soc)) continue;
          if (r.title.toLowerCase().includes(q)) hits.push({ id: r.soc, label: r.title, via: r.title });
          else {
            const via = alt[r.soc]?.filter((t) => t.toLowerCase().includes(q)).sort(startsFirst(q))[0];
            if (via) hits.push({ id: r.soc, label: r.title, via });
          }
        }
        const order = startsFirst(q);
        return hits.sort((a, b) => order(a.via, b.via)).map((h) => ({ id: h.id, label: h.label, detail: h.via === h.label ? "Official O*NET title" : `Also called ${h.via}` }));
      }}
    />
  );
}

export function SkillPicker({ refData, label, onPick, exclude }: { refData: Reference; label: string; onPick: (id: string) => void; exclude: ReadonlySet<string> }) {
  return (
    <SearchPicker
      label={label}
      placeholder="Search skills and tools, such as Excel"
      onPick={onPick}
      search={(q) => {
        const order = startsFirst(q);
        return [...refData.skills.values()]
          .filter((s) => !exclude.has(s.id) && s.name.toLowerCase().includes(q))
          .sort((a, b) => order(a.name, b.name))
          .map((s) => ({ id: s.id, label: s.name, detail: CATEGORY[s.category] }));
      }}
    />
  );
}
