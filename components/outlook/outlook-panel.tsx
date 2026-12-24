import { NotConnected } from "@/components/shared/not-connected";

/** Future outlook for a role. Nothing is projected until there are sources to cite. */
export function OutlookPanel() {
  return (
    <NotConnected
      status="Not available yet"
      rows={[["Next 5 to 10 years", "How the work may change, marked as a projection"], ["Skills likely to matter more", "Compared with what the role asks for today"], ["Confidence and sources", "How strong the evidence is, with dated links"]]}
    >
      This needs an AI model and published sources to cite, and neither is connected. Nothing is guessed in the meantime.
    </NotConnected>
  );
}
