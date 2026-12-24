import Link from "next/link";
import type { ReactNode } from "react";
import { SiteFooter } from "@/components/shared/site-footer";
import { Brand } from "./brand";
import { ResumeLink } from "./resume-link";

/** Header, main landmark and footer for pages without an active profile. */
export function PublicShell({ children, cta = true }: { children: ReactNode; cta?: boolean }) {
  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only z-50 rounded-md bg-primary px-4 py-3 font-medium text-primary-foreground focus:not-sr-only focus:fixed focus:left-4 focus:top-2">
        Skip to content
      </a>
      <header className="border-b border-border">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-2 px-4 md:px-8">
          <Brand />
          <nav aria-label="Site" className="ml-auto flex items-center gap-1 text-sm font-medium sm:gap-2">
            <Link href="/methodology" className="inline-flex min-h-11 items-center rounded-md px-3 text-foreground-secondary hover:bg-raised hover:text-foreground max-sm:hidden">Methodology</Link>
            <Link href="/privacy" className="inline-flex min-h-11 items-center rounded-md px-3 text-foreground-secondary hover:bg-raised hover:text-foreground max-sm:hidden">Privacy</Link>
            <Link href="/account" className="inline-flex min-h-11 items-center rounded-md px-3 text-foreground-secondary hover:bg-raised hover:text-foreground">Account</Link>
            {cta && <ResumeLink />}
          </nav>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-7xl flex-1 px-4 py-10 md:px-8 md:py-14">{children}</main>
      <SiteFooter className="mx-auto w-full max-w-7xl px-4 py-8 md:px-8" />
    </div>
  );
}
