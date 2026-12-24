import { PublicShell } from "@/components/layout/public-shell";
import { LoadingState } from "@/components/shared/state-panel";

export default function Loading() {
  return <PublicShell><LoadingState headingLevel={1} reason="Preparing this page." /></PublicShell>;
}
