// The site changed address (D31). The old one only hands visitors, and any profile saved in their browser, to the new one.
// Both values are inlined at build time; without NEXT_PUBLIC_OLD_ORIGIN nothing here runs.
const origin = (v: string | undefined): string | null => {
  try {
    return v ? new URL(v).origin : null;
  } catch {
    return null;
  }
};
export const newOrigin = (): string => origin(process.env.NEXT_PUBLIC_APP_URL) ?? "http://localhost:3000";
export const oldOrigin = (): string | null => origin(process.env.NEXT_PUBLIC_OLD_ORIGIN);

/** Where a page request on the old address goes, or null when it is not one. Data routes and the hand-over page stay. */
export function movedTo(host: string | null, path: string, search: string): string | null {
  const old = oldOrigin();
  if (!old || old === newOrigin() || host !== new URL(old).host || /^\/(api|reference|moved)(\/|$)/.test(path)) return null;
  return `${old}/moved?to=${encodeURIComponent(path + search)}`;
}

/** The page to open on the new address. Anything that would leave it falls back to the home page. */
export function destination(to: string | null): string {
  try {
    const url = new URL(to ?? "/", newOrigin());
    return url.origin === newOrigin() ? url.href : `${newOrigin()}/`;
  } catch {
    return `${newOrigin()}/`;
  }
}
