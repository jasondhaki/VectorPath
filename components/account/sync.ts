"use client";

import { useEffect, useState } from "react";
import { z } from "zod";
import { AccountStateSchema, type AccountState } from "@/lib/domain/match/account";
import { adoptAccountData, localAccountData, readLink, setLink, usePendingSave } from "@/components/workspace/profile-store";

// Keeps this browser's profile and the signed-in account in step. Last change wins; CV quotes stay in this browser.

const Failure = z.object({ error: z.object({ message: z.string() }) });
const Saved = z.object({ data: z.object({ updatedAt: z.string() }) });

/** Sends a request to this app's own account routes; throws an Error whose message can be shown. */
export async function accountRequest(path: string, method: string, body?: unknown): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(path, { method, ...(body === undefined ? {} : { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }) });
  } catch {
    throw new Error("The connection failed. Check it, then try again.");
  }
  const json: unknown = await res.json().catch(() => null);
  if (res.ok) return json;
  const failure = Failure.safeParse(json);
  throw new Error(failure.success ? failure.data.error.message : "Something went wrong. Try again.");
}

export const fetchAccount = async (): Promise<AccountState> => z.object({ data: AccountStateSchema }).parse(await accountRequest("/api/account", "GET")).data;

/** Saves this browser's copy to the account. Edits made while the request runs stay marked as waiting. */
export async function pushAccount(): Promise<void> {
  const data = localAccountData();
  if (!data) return;
  const sent = JSON.stringify(data);
  const { updatedAt } = Saved.parse(await accountRequest("/api/account", "PUT", data)).data;
  setLink({ at: updatedAt, dirty: JSON.stringify(localAccountData()) !== sent });
}

const DELAY_MS = 1200;

/** Runs while the person's own profile is open: picks up changes from other devices once, then saves edits. */
export function useAccountSync(active: boolean): string | null {
  const [problem, setProblem] = useState<string | null>(null);
  const pending = usePendingSave();
  useEffect(() => {
    if (!active || !readLink() || readLink()?.dirty) return;
    fetchAccount().then((state) => {
      const link = readLink();
      if (state.status !== "signed-in") return setProblem("You are signed out, so changes stay in this browser.");
      if (state.saved && link && !link.dirty && link.at !== state.saved.updatedAt) adoptAccountData(state.saved, state.saved.updatedAt);
    }, () => undefined); // offline: the local copy keeps working and the next save reports a problem
  }, [active]);
  useEffect(() => {
    if (!active || pending === null) return;
    const timer = setTimeout(() => {
      pushAccount().then(() => setProblem(null), (e: unknown) => setProblem(`Not saved to your account. ${e instanceof Error ? e.message : ""}`));
    }, DELAY_MS);
    return () => clearTimeout(timer);
  }, [active, pending]);
  return active ? problem : null;
}
