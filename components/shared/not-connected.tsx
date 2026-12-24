import type { ReactNode } from "react";
import { panelClass } from "./controls";

/** A feature that is on the page but has no source yet. It names what would appear and never shows a sample figure. */
export function NotConnected({ status, rows, children }: { status: string; rows: readonly (readonly [label: string, meaning: string])[]; children: ReactNode }) {
  return (
    <div className={`${panelClass} max-w-3xl p-5`}>
      <dl className="divide-y divide-border">
        {rows.map(([label, meaning]) => (
          <div key={label} className="grid gap-x-6 gap-y-1 py-3 first:pt-0 sm:grid-cols-[minmax(0,1fr)_auto]">
            <dt><span className="block font-medium text-foreground">{label}</span><span className="block text-sm text-muted-foreground">{meaning}</span></dt>
            <dd className="text-sm text-foreground-secondary sm:self-center">{status}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 border-t border-border pt-4 text-sm leading-relaxed text-foreground-secondary">{children}</p>
    </div>
  );
}
