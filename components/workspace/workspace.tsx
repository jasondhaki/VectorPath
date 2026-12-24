"use client";

import Link from "next/link";
import { createContext, useContext, useDeferredValue, useEffect, useMemo, useState, type ReactNode } from "react";
import { useAccountSync } from "@/components/account/sync";
import { AppShell } from "@/components/layout/app-shell";
import { EmptyState } from "@/components/shared/empty-state";
import { ErrorState } from "@/components/shared/error-state";
import { LoadingState, stateActionClass, stateSecondaryActionClass } from "@/components/shared/state-panel";
import { ProfileControls } from "@/components/workspace/profile-controls";
import { rememberProfile, saveProfile, useBrowserProfile } from "@/components/workspace/profile-store";
import { useReference } from "@/components/workspace/use-reference";
import { createContext as createMatchContext, createMatches, rankFor, type MacroFile, type MatchContext, type MatchSet, type Profile } from "@/lib/domain/match/engine";
import type { RankOutput } from "@/lib/domain/scoring/rank";

interface Workspace {
  profile: Profile;
  ctx: MatchContext;
  set: MatchSet;
  ranking: RankOutput;
  /** Demo changes stay in this tab; the visitor's own profile is saved in this browser. */
  readOnly: boolean;
  update: (patch: Partial<Profile>) => void;
}
const WorkspaceContext = createContext<Workspace | null>(null);
export function useWorkspace(): Workspace {
  const w = useContext(WorkspaceContext);
  if (!w) throw new Error("useWorkspace needs WorkspaceProvider");
  return w;
}

interface Props { profileId: string; demo: Profile | null; macro: MacroFile; children: ReactNode }

export function WorkspaceProvider({ profileId, demo, macro, children }: Props) {
  const own = useBrowserProfile();
  const [preview, setPreview] = useState<Partial<Profile>>({});
  const [saveFailed, setSaveFailed] = useState(false);
  const reference = useReference();
  useEffect(() => rememberProfile(profileId), [profileId]);
  const syncProblem = useAccountSync(demo === null);
  const profile = useMemo(() => (demo ? { ...demo, ...preview } : (own ?? null)), [demo, preview, own]);
  const ref = reference.status === "ready" ? reference.ref : null;

  // Scores follow a moment behind, so the control someone just changed repaints first.
  const scored = useDeferredValue(profile);
  const ctx = useMemo(() => (ref && scored ? createMatchContext(ref, macro, scored) : null), [ref, macro, scored]);
  const set = useMemo(() => (ctx ? createMatches(ctx) : null), [ctx]);
  const ranking = useMemo(() => (ctx && set ? rankFor(ctx, set) : null), [ctx, set]);

  const update = (patch: Partial<Profile>) => {
    if (demo) setPreview((p) => ({ ...p, ...patch }));
    else if (profile) setSaveFailed(!saveProfile({ ...profile, ...patch }));
  };

  let body: ReactNode;
  if (!demo && own === null) {
    body = (
      <EmptyState
        headingLevel={1}
        title="No profile in this browser yet"
        reason="Enter your skills to see where they fit. If you saved a profile to an account on another device, sign in to open it here."
        action={
          <>
            <Link href="/new" className={stateActionClass}>Enter your skills</Link>
            <Link href="/account" className={stateSecondaryActionClass}>Sign in</Link>
            <Link href="/#demo-profiles" className={stateSecondaryActionClass}>Try a demo profile</Link>
          </>
        }
      />
    );
  } else if (reference.status === "error") {
    body = (
      <ErrorState
        headingLevel={1}
        title="Occupation data did not load"
        reason="The reference file could not be downloaded. Check your connection, then try again."
        action={<button type="button" onClick={reference.retry} className={stateActionClass}>Try again</button>}
      />
    );
  } else if (!ctx || !set || !ranking || !profile) {
    body = <LoadingState headingLevel={1} title="Comparing roles" reason="Loading occupation data and scoring it against this profile." />;
  } else {
    body = <WorkspaceContext value={{ profile, ctx, set, ranking, readOnly: demo !== null, update }}>{children}</WorkspaceContext>;
  }

  return (
    <AppShell
      profile={profile ? { id: profileId, label: profile.name, country: profile.country, coverage: "Sector growth, no posting counts" } : null}
      controls={profile && <ProfileControls profile={profile} update={update} />}
      notice={
        demo ? (
          <p>
            Fictional demo profile. Changes here are a preview and are not saved.{" "}
            <Link href="/new" className="font-medium text-foreground underline underline-offset-4">Use your own skills</Link>
          </p>
        ) : saveFailed ? (
          <p role="alert">This browser refused to save your last change. It may be in private mode or out of storage.</p>
        ) : syncProblem ? (
          <p role="alert">{syncProblem} <Link href="/account" className="font-medium text-foreground underline underline-offset-4">Open your account</Link></p>
        ) : null
      }
    >
      {body}
    </AppShell>
  );
}
