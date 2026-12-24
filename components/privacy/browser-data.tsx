"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { linkClass, panelClass } from "@/components/shared/controls";
import { stateActionClass, stateSecondaryActionClass } from "@/components/shared/state-panel";
import { BROWSER_PROFILE_ID, deleteBrowserData, exportBrowserData, useBrowserProfile } from "@/components/workspace/profile-store";

export function BrowserData() {
  const profile = useBrowserProfile();
  const dialog = useRef<HTMLDialogElement>(null);
  const [message, setMessage] = useState<string | null>(null);
  const download = () => {
    const url = URL.createObjectURL(new Blob([exportBrowserData()], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "vectorpath-profile.json";
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className={`${panelClass} p-5`}>
      <p role="status" className={message ? "mb-3 font-medium" : "sr-only"}>{message}</p>
      {profile ? (
        <>
          <p className="mb-4">This browser holds a profile named <Link href={`/p/${BROWSER_PROFILE_ID}`} className={linkClass}>{profile.name}</Link>.</p>
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={download} className={stateSecondaryActionClass}>Export as JSON</button>
            <button type="button" onClick={() => dialog.current?.showModal()} className={`${stateSecondaryActionClass} text-destructive`}>Delete my data</button>
          </div>
          <dialog ref={dialog} aria-labelledby="delete-title" className="m-auto max-w-md rounded-lg border border-border bg-popover p-6 text-popover-foreground backdrop:bg-scrim">
            <h2 id="delete-title" className="text-lg font-semibold">Delete your data?</h2>
            <p className="mt-2 text-sm leading-relaxed text-foreground-secondary">Your profile and plan progress will be removed from this browser, and this cannot be undone here. A copy saved to an account stays until you delete it on the account page.</p>
            <div className="mt-5 flex flex-wrap gap-3">
              <button type="button" onClick={() => { const ok = deleteBrowserData(); dialog.current?.close(); setMessage(ok ? "Your data was deleted from this browser." : "The browser blocked the deletion. Clear this site’s data in your browser settings."); }} className={stateActionClass}>Delete my data</button>
              <button type="button" onClick={() => dialog.current?.close()} className={stateSecondaryActionClass}>Keep it</button>
            </div>
          </dialog>
        </>
      ) : <p>No profile is stored in this browser.</p>}
    </div>
  );
}
