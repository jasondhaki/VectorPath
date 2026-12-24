"use client";

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { BROWSER_PROFILE_ID } from "@/lib/config/site";
import { AccountDataSchema, type AccountData } from "@/lib/domain/match/account";
import { ProfileSchema, type Profile } from "@/lib/domain/match/engine";

// The visitor's own profile lives in this browser (localStorage). Nothing here is sent to a server; if the person signs
// in, components/account/sync.ts copies it to their account.

export { BROWSER_PROFILE_ID };
const PROFILE_KEY = "vectorpath.profile.v1";
const PROGRESS_KEY = "vectorpath.progress.v1";
/** Present only while this browser is linked to an account: the last saved version and whether edits are waiting. */
const LINK_KEY = "vectorpath.account.v1";
const listeners = new Set<() => void>();

const read = (key: string): string | null => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null; // storage blocked: behave as if nothing was saved
  }
};
const notify = () => listeners.forEach((l) => l());
/** False when the browser refuses to store (private mode, quota). */
const write = (key: string, value: string | null): boolean => {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
    notify();
    return true;
  } catch {
    return false;
  }
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  window.addEventListener("storage", l);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", l);
  };
};

let cachedRaw: string | null = null;
let cachedProfile: Profile | null = null;
export function loadProfile(): Profile | null {
  const raw = read(PROFILE_KEY);
  if (raw === cachedRaw) return cachedProfile;
  cachedRaw = raw;
  try {
    const parsed = ProfileSchema.safeParse(JSON.parse(raw ?? "null"));
    cachedProfile = parsed.success ? parsed.data : null;
  } catch {
    cachedProfile = null;
  }
  return cachedProfile;
}

const saved = (ok: boolean) => {
  const link = readLink();
  if (ok && link) setLink({ ...link, dirty: true });
  return ok;
};
export const saveProfile = (p: Profile) => saved(write(PROFILE_KEY, JSON.stringify({ ...p, id: BROWSER_PROFILE_ID, kind: "browser" })));

export interface AccountLink { at: string | null; dirty: boolean }
export function readLink(): AccountLink | null {
  try {
    const v: unknown = JSON.parse(read(LINK_KEY) ?? "null");
    if (typeof v !== "object" || v === null) return null;
    return { at: "at" in v && typeof v.at === "string" ? v.at : null, dirty: "dirty" in v && v.dirty === true };
  } catch {
    return null;
  }
}
export const setLink = (link: AccountLink | null) => write(LINK_KEY, link && JSON.stringify(link));
/** A string that changes whenever there is something new to save; null when unlinked or up to date. */
export const usePendingSave = (): string | null => useSyncExternalStore(subscribe, () => (readLink()?.dirty ? `${read(PROFILE_KEY)}${read(PROGRESS_KEY)}` : null), () => null);

export function localAccountData(): AccountData | null {
  const parsed = AccountDataSchema.safeParse({ profile: loadProfile(), completed: [...parseProgress(read(PROGRESS_KEY) ?? EMPTY)] });
  return parsed.success ? parsed.data : null;
}
/** Replaces this browser's copy with the account's. */
export const adoptAccountData = (data: AccountData, at: string): boolean =>
  write(PROFILE_KEY, JSON.stringify({ ...data.profile, id: BROWSER_PROFILE_ID, kind: "browser" })) && write(PROGRESS_KEY, JSON.stringify(data.completed)) && setLink({ at, dirty: false });

/** undefined while server-rendering, null when this browser has no profile. */
export const useBrowserProfile = (): Profile | null | undefined => useSyncExternalStore<Profile | null | undefined>(subscribe, loadProfile, () => undefined);

const EMPTY = "[]";
export function useProgress(): readonly [ReadonlySet<string>, (key: string, done: boolean) => void] {
  const raw = useSyncExternalStore(subscribe, () => read(PROGRESS_KEY) ?? EMPTY, () => EMPTY);
  const done = parseProgress(raw);
  return [done, (key, isDone) => {
    const next = parseProgress(read(PROGRESS_KEY) ?? EMPTY);
    if (isDone) next.add(key);
    else next.delete(key);
    saved(write(PROGRESS_KEY, JSON.stringify([...next])));
  }];
}
function parseProgress(raw: string): Set<string> {
  try {
    const v: unknown = JSON.parse(raw);
    return new Set(Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

export const deleteBrowserData = () => setLink(null) && write(PROFILE_KEY, null) && write(PROGRESS_KEY, null);
export const exportBrowserData = () => JSON.stringify({ exportedFrom: "VectorPath", profile: loadProfile(), completed: [...parseProgress(read(PROGRESS_KEY) ?? EMPTY)] }, null, 2);

const ExportSchema = z.object({ profile: ProfileSchema, completed: z.array(z.string()) });
export type BrowserExport = z.infer<typeof ExportSchema>;
/** Reads an encoded export back, or null when it is not one. */
export function readExport(encoded: string): BrowserExport | null {
  try {
    const parsed = ExportSchema.safeParse(JSON.parse(decodeURIComponent(encoded)));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
/** Replaces this browser's copy, quotes included. It starts unlinked: signing in links it to an account again. */
export const importBrowserData = (d: BrowserExport) =>
  setLink(null) && write(PROFILE_KEY, JSON.stringify({ ...d.profile, id: BROWSER_PROFILE_ID, kind: "browser" })) && write(PROGRESS_KEY, JSON.stringify(d.completed));

const LAST_KEY = "vectorpath.last";
/** Remembers which profile this tab was viewing, for the way back from public pages. */
export function rememberProfile(id: string): void {
  try {
    window.sessionStorage.setItem(LAST_KEY, id);
  } catch {
    // Storage blocked: the public pages show the default link.
  }
}
export function readLastProfile(): string | null {
  try {
    const id = window.sessionStorage.getItem(LAST_KEY);
    return id && /^[a-z-]+$/.test(id) ? id : null;
  } catch {
    return null;
  }
}
