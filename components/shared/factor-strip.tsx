import type { OpportunityResult } from "@/types/scoring";
import { cn } from "@/lib/utils";
import { outOf100 } from "./format";

/** Fit, Reach and Demand as three labelled bars; numbers stay legible without the colour. */
export function FactorStrip({ result, large = false }: { result: OpportunityResult; large?: boolean }) {
  const factors = [
    ["Fit", result.fit.fit, "bg-route-1"],
    ["Reach", result.reach.reach, "bg-route-2"],
    ["Demand", result.demand.demand, "bg-route-4"],
  ] as const;
  return (
    <dl className={cn("grid grid-cols-3", large ? "gap-5" : "gap-3")}>
      {factors.map(([name, value, color]) => (
        <div key={name} className="relative flex items-baseline justify-between gap-1 pb-2.5">
          <dt className={cn("text-muted-foreground", large ? "text-sm" : "text-xs")}>{name}</dt>
          <dd className={cn("font-medium tabular-nums", large ? "text-lg" : "text-xs")}>
            {outOf100(value)}
            {/* Inside dd because a dl group may only hold dt and dd. */}
            <span aria-hidden className="absolute inset-x-0 bottom-0 h-1.5 rounded-full bg-raised">
              <span className={cn("block h-full rounded-full", color)} style={{ width: `${Math.max(2, value * 100)}%` }} />
            </span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function Score({ value, large = false }: { value: number; large?: boolean }) {
  return (
    <p className="whitespace-nowrap font-heading font-semibold tabular-nums">
      <span className={large ? "text-5xl" : "text-2xl"}>{Math.round(value)}</span>
      <span className={cn("text-muted-foreground", large ? "text-xl" : "text-sm")}>/100</span>
    </p>
  );
}
