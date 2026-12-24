"use client";

import { useCallback, useEffect, useState } from "react";
import { CoreFileSchema, decodeReference, type Reference } from "@/lib/domain/match/reference";

// Loads the public O*NET reference once per visit from this app's own origin.

let shared: Promise<Reference> | null = null;
function load(): Promise<Reference> {
  shared ??= fetch("/reference/core.json")
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
    .then((json: unknown) => decodeReference(CoreFileSchema.parse(json)))
    .catch((e: unknown) => {
      shared = null; // allow a retry
      throw e;
    });
  return shared;
}

export type ReferenceState = { status: "loading" } | { status: "error"; retry: () => void } | { status: "ready"; ref: Reference };

export function useReference(): ReferenceState {
  const [state, setState] = useState<{ ref?: Reference; failed?: boolean }>({});
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => {
    setState({});
    setAttempt((n) => n + 1);
  }, []);
  useEffect(() => {
    let live = true;
    load().then((ref) => live && setState({ ref }), () => live && setState({ failed: true }));
    return () => {
      live = false;
    };
  }, [attempt]);
  if (state.ref) return { status: "ready", ref: state.ref };
  return state.failed ? { status: "error", retry } : { status: "loading" };
}
