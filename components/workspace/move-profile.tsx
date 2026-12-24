"use client";

import { MapPin } from "lucide-react";
import { useEffect, useState } from "react";
import { StatePanel, stateActionClass, stateSecondaryActionClass } from "@/components/shared/state-panel";
import { deleteBrowserData, exportBrowserData, importBrowserData, loadProfile, readExport, type BrowserExport } from "@/components/workspace/profile-store";
import { destination, newOrigin, oldOrigin } from "@/lib/config/move";

const DONE = "#done";
const cameFrom = (origin: string | null) => origin !== null && document.referrer.startsWith(`${origin}/`);

/**
 * Moves a browser-only profile between addresses: old page -> new page (saves it) -> old page (deletes its copy) -> new page.
 * The profile travels in the part of the address after #, which browsers never send to a server.
 */
export function MoveProfile() {
  const [offer, setOffer] = useState<BrowserExport | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const to = new URLSearchParams(window.location.search).get("to");
    const { hash } = window.location;
    const go = (url: string) => window.location.replace(url);
    if (window.location.origin === oldOrigin()) {
      if (hash === DONE) {
        if (cameFrom(newOrigin())) deleteBrowserData();
        return go(destination(to));
      }
      return go(loadProfile() ? `${newOrigin()}/moved?to=${encodeURIComponent(to ?? "/")}#${encodeURIComponent(exportBrowserData())}` : destination(to));
    }
    const incoming = readExport(hash.slice(1));
    if (!incoming) return go(destination(to));
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    // Only the old address may add a profile unasked, and never over one that is already here.
    const same = JSON.stringify(readExport(encodeURIComponent(exportBrowserData()))) === JSON.stringify(incoming);
    if (same || (cameFrom(oldOrigin()) && !loadProfile() && importBrowserData(incoming))) return finish();
    queueMicrotask(() => setOffer(incoming));
  }, []);

  if (!offer) {
    return <StatePanel role="status" headingLevel={1} icon={MapPin} title="VectorPath has a new address" reason="Taking you there now, along with any profile saved in this browser." action={<a href={newOrigin()} className={stateSecondaryActionClass}>Open the new address</a>} />;
  }
  const here = loadProfile();
  return (
    <StatePanel
      headingLevel={1}
      icon={MapPin}
      title={`Move the profile “${offer.profile.name}” here?`}
      reason={failed ? <span role="alert">This browser refused to save it. It may be in private mode or out of storage.</span> : here ? `This browser already has a profile here, “${here.name}”. Moving the other one replaces it.` : "It was saved in this browser at VectorPath’s old address."}
      action={
        <>
          <button type="button" className={stateActionClass} onClick={() => { if (importBrowserData(offer)) finish(); else setFailed(true); }}>{here ? "Replace it" : "Move it here"}</button>
          <a href={destination(new URLSearchParams(window.location.search).get("to"))} className={stateSecondaryActionClass}>{here ? "Keep the one here" : "Continue without it"}</a>
        </>
      }
    />
  );
}

/** Tells the old address its copy is safe to delete. It then opens the page the person asked for. */
function finish() {
  const old = oldOrigin();
  const to = new URLSearchParams(window.location.search).get("to");
  window.location.replace(old ? `${old}/moved?to=${encodeURIComponent(to ?? "/")}${DONE}` : destination(to));
}
