"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { stateActionClass } from "@/components/shared/state-panel";
import { readLastProfile } from "@/components/workspace/profile-store";

const noop = () => () => undefined;

/** On public pages: back to the profile being viewed in this tab, or the way to start one. */
export function ResumeLink() {
  const last = useSyncExternalStore(noop, readLastProfile, () => null);
  return last ? <Link href={`/p/${last}`} className={stateActionClass}>Back to profile</Link>
    : <Link href="/new" className={`${stateActionClass} max-sm:hidden`}>Enter your skills</Link>;
}
