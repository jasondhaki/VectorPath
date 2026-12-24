"use client";

import { useSyncExternalStore } from "react";
import { BROWSER_PROFILE_ID } from "@/lib/config/site";
import { ProfileSchema, type Profile } from "@/lib/domain/match/engine";

// The visitor's own profile lives only in this browser (localStorage). Nothing here is sent to a server.

export { BROWSER_PROFILE_ID };
const PROFILE_KEY = "vectorpath.profile.v1";
const PROGRESS_KEY = "vectorpath.progress.v1";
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

export const saveProfile = (p: Profile) => write(PROFILE_KEY, JSON.stringify({ ...p, id: BROWSER_PROFILE_ID, kind: "browser" }));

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
    write(PROGRESS_KEY, JSON.stringify([...next]));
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

export const deleteBrowserData = () => write(PROFILE_KEY, null) && write(PROGRESS_KEY, null);
export const exportBrowserData = () => JSON.stringify({ exportedFrom: "VectorPath", profile: loadProfile(), completed: [...parseProgress(read(PROGRESS_KEY) ?? EMPTY)] }, null, 2);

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
