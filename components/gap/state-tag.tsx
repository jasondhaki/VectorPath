import { Check, CircleDashed, CircleDot, Shuffle } from "lucide-react";
import { cn } from "@/lib/utils";
import type { CoverageState } from "@/types/scoring";

const STATES = {
  have: { label: "Have", icon: Check, tone: "text-have" },
  partial: { label: "Partly", icon: CircleDot, tone: "text-partial" },
  transferable: { label: "Transferable", icon: Shuffle, tone: "text-transfer" },
  "to-build": { label: "To build", icon: CircleDashed, tone: "text-build" },
} as const satisfies Record<CoverageState, object>;

export function StateTag({ state }: { state: CoverageState }) {
  const { label, icon: Icon, tone } = STATES[state];
  return <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-medium", tone)}><Icon aria-hidden className="size-4" />{label}</span>;
}
