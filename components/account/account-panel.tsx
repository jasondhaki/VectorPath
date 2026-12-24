"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { inputClass, linkClass, panelClass } from "@/components/shared/controls";
import { formatDate, plural } from "@/components/shared/format";
import { ErrorState } from "@/components/shared/error-state";
import { UnavailableState } from "@/components/shared/no-data-state";
import { LoadingState, stateActionClass, stateSecondaryActionClass } from "@/components/shared/state-panel";
import { adoptAccountData, BROWSER_PROFILE_ID, deleteBrowserData, localAccountData, readLink, setLink, useBrowserProfile } from "@/components/workspace/profile-store";
import type { AccountState } from "@/lib/domain/match/account";
import { accountRequest, fetchAccount, pushAccount } from "./sync";

type SignedIn = Extract<AccountState, { status: "signed-in" }>;
const message = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Try again.");

export function AccountPanel() {
  const [state, setState] = useState<AccountState | null>(null);
  const [failed, setFailed] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const refresh = async (justSignedIn = false) => {
    setFailed(false);
    try {
      setState(await fetchLinked(justSignedIn));
    } catch {
      setFailed(true);
    }
  };
  useEffect(() => {
    let live = true;
    fetchLinked(false).then((s) => live && setState(s), () => live && setFailed(true));
    return () => { live = false; };
  }, []);
  const status = <p role="status" className={notice ? "mb-4 font-medium" : "sr-only"}>{notice}</p>;
  if (failed) return <ErrorState title="Your account did not load" reason="The account service did not answer. Your profile in this browser still works." action={<button type="button" onClick={() => void refresh()} className={stateActionClass}>Try again</button>} />;
  if (!state) return <LoadingState title="Checking your account" reason="This takes a moment." />;
  if (state.status === "unavailable") return <UnavailableState title="Accounts are not available here" reason="This copy of the site has no sign-in service set up. Your profile is kept in this browser instead." action={<Link href="/new" className={stateActionClass}>Enter your skills</Link>} />;
  if (state.status === "signed-out") return <>{status}<SignInForm onDone={() => { setNotice(null); return refresh(true); }} /></>;
  return <>{status}<SignedInPanel state={state} refresh={refresh} onLeft={(text) => { setNotice(text); setState({ status: "signed-out" }); }} /></>;
}

/** Reads the account and links this browser to it, unless both hold different profiles: then the person chooses.
 * The saved copy is only written here right after signing in, so a deleted browser copy never comes back by itself. */
async function fetchLinked(justSignedIn: boolean): Promise<AccountState> {
  const state = await fetchAccount();
  if (state.status !== "signed-in" || readLink()) return state;
  const { saved } = state;
  const local = localAccountData();
  if (!saved && local) {
    await pushAccount();
    return fetchAccount();
  }
  if (!saved) setLink({ at: null, dirty: false });
  else if (!local) {
    if (justSignedIn) adoptAccountData(saved, saved.updatedAt);
  }
  else if (JSON.stringify(local) === JSON.stringify({ profile: saved.profile, completed: saved.completed })) setLink({ at: saved.updatedAt, dirty: false });
  return state;
}

function SignInForm({ onDone }: { onDone: () => Promise<void> }) {
  const [mode, setMode] = useState<"sign-in" | "sign-up">("sign-up");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const creating = mode === "sign-up";
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setProblem(null);
    try {
      await accountRequest("/api/account/session", "POST", { mode, email: form.get("email"), password: form.get("password") });
      // A leftover link may belong to whoever was signed in before.
      setLink(null);
      await onDone();
    } catch (err) {
      setProblem(message(err));
      setBusy(false);
    }
  };
  return (
    <form method="post" onSubmit={(e) => void submit(e)} className={`${panelClass} max-w-md space-y-5 p-6`}>
      <h2 className="text-xl font-semibold">{creating ? "Create an account" : "Sign in"}</h2>
      <label className="block"><span className="mb-1 block text-sm font-medium">Email</span>
        <input name="email" type="email" required maxLength={254} autoComplete="email" className={inputClass} /></label>
      <div>
        <label htmlFor="password" className="mb-1 block text-sm font-medium">Password</label>
        <input id="password" name="password" type="password" required minLength={8} maxLength={128} autoComplete={creating ? "new-password" : "current-password"} aria-describedby={creating ? "password-hint" : undefined} className={inputClass} />
        {creating && <p id="password-hint" className="mt-1 text-sm text-muted-foreground">At least 8 characters. This demo cannot reset a forgotten password, so keep it somewhere safe.</p>}
      </div>
      {problem && <p role="alert" className="text-sm font-medium text-destructive">{problem}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy} className={`${stateActionClass} disabled:cursor-wait disabled:bg-raised disabled:text-muted-foreground`}>{creating ? "Create account" : "Sign in"}</button>
        <button type="button" onClick={() => { setMode(creating ? "sign-in" : "sign-up"); setProblem(null); }} className="min-h-11 text-sm font-medium underline underline-offset-4">{creating ? "I already have an account" : "Create an account instead"}</button>
      </div>
    </form>
  );
}

function SignedInPanel({ state, refresh, onLeft }: { state: SignedIn; refresh: () => Promise<void>; onLeft: (notice: string) => void }) {
  const local = useBrowserProfile();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const act = async (run: () => Promise<void>) => {
    setBusy(true);
    setProblem(null);
    try {
      await run();
    } catch (e) {
      setProblem(message(e));
    } finally {
      setBusy(false);
    }
  };
  const signOut = () => act(async () => {
    // Never clear the only copy of an unsaved edit.
    if (readLink()?.dirty) await pushAccount();
    const linked = readLink() !== null;
    await accountRequest("/api/account/session", "DELETE");
    if (linked) deleteBrowserData();
    onLeft(linked ? "You are signed out, and your profile was removed from this browser. It is still in your account." : "You are signed out.");
  });
  const remove = () => act(async () => {
    dialog.current?.close();
    await accountRequest("/api/account", "DELETE");
    setLink(null);
    onLeft("Your account and everything saved in it were deleted. The copy in this browser, if any, is still here.");
  });
  const { saved } = state;
  const conflict = saved !== null && local && readLink() === null;
  return (
    <div className={`${panelClass} max-w-2xl p-6`}>
      <h2 className="text-xl font-semibold">Signed in</h2>
      <p className="mt-1 break-words text-foreground-secondary">{state.email}</p>
      {conflict ? (
        <section aria-labelledby="choose" className="mt-6 border-t border-border pt-6">
          <h3 id="choose" className="font-semibold">Which profile do you want to keep?</h3>
          <p className="mt-1 text-sm text-foreground-secondary">This browser and your account each have one. The other is replaced.</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" disabled={busy} onClick={() => void act(async () => { adoptAccountData(saved, saved.updatedAt); await refresh(); })} className={stateActionClass}>Keep the account’s: {saved.profile.name}, {plural(saved.profile.skills.length, "skill")}</button>
            <button type="button" disabled={busy} onClick={() => void act(async () => { await pushAccount(); await refresh(); })} className={stateSecondaryActionClass}>Keep this browser’s: {local.name}, {plural(local.skills.length, "skill")}</button>
          </div>
        </section>
      ) : local ? (
        <p className="mt-6">
          <Link href={`/p/${BROWSER_PROFILE_ID}`} className={linkClass}>Open {local.name}</Link>
          {saved && <span className="block text-sm text-muted-foreground">Last saved {formatDate(saved.updatedAt.slice(0, 10))}. Changes are saved as you make them.</span>}
        </p>
      ) : saved ? (
        <div className="mt-6">
          <p className="mb-4 text-foreground-secondary">Your account holds a profile named {saved.profile.name}. It is not on this device.</p>
          <button type="button" onClick={() => { adoptAccountData(saved, saved.updatedAt); }} className={stateActionClass}>Open it on this device</button>
        </div>
      ) : (
        <p className="mt-6 text-foreground-secondary">No profile is saved yet. <Link href="/new" className={linkClass}>Enter your skills</Link></p>
      )}
      {problem && <p role="alert" className="mt-4 text-sm font-medium text-destructive">{problem}</p>}
      <div className="mt-6 flex flex-wrap gap-3 border-t border-border pt-6">
        <button type="button" disabled={busy} onClick={() => void signOut()} className={stateSecondaryActionClass}>Sign out</button>
        <button type="button" disabled={busy} onClick={() => dialog.current?.showModal()} className={`${stateSecondaryActionClass} text-destructive`}>Delete account</button>
      </div>
      <dialog ref={dialog} aria-labelledby="delete-account" className="m-auto max-w-md rounded-lg border border-border bg-popover p-6 text-popover-foreground backdrop:bg-scrim">
        <h2 id="delete-account" className="text-lg font-semibold">Delete your account?</h2>
        <p className="mt-2 text-sm leading-relaxed text-foreground-secondary">Your sign-in and the profile saved in your account are removed, and this cannot be undone. A copy in this browser stays until you delete it on the privacy page.</p>
        <div className="mt-5 flex flex-wrap gap-3">
          <button type="button" onClick={() => void remove()} className={stateActionClass}>Delete account</button>
          <button type="button" onClick={() => dialog.current?.close()} className={stateSecondaryActionClass}>Keep it</button>
        </div>
      </dialog>
    </div>
  );
}
