import Link from "next/link";
import { SITE_NAME } from "@/lib/config/site";
import { cn } from "@/lib/utils";

/** Interchange mark: an origin station with one branching line. */
export function Brand({ compact = false, iconOnly = false }: { compact?: boolean; iconOnly?: boolean }) {
  return (
    <Link href="/" className="inline-flex min-h-11 min-w-11 items-center gap-2 rounded-md font-heading text-lg font-semibold tracking-tight">
      <svg aria-hidden viewBox="0 0 28 28" className="size-7 shrink-0 fill-none stroke-primary" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
        <path d="M8 20h4l8-12h4" />
        <path d="M12 20h12" className="stroke-route-2" />
        <circle cx="6" cy="20" r="3" className="fill-background" />
      </svg>
      <span className={cn(iconOnly && "sr-only", compact && "sr-only xl:not-sr-only")}>{SITE_NAME}</span>
    </Link>
  );
}
