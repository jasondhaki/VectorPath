"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { SiteFooter } from "@/components/shared/site-footer";
import { cn } from "@/lib/utils";
import { Brand } from "./brand";
import { MobileMenu } from "./mobile-menu";
import { NAV_ITEMS, resolveHref, visibleItems, type NavItem, type ShellContext } from "./nav-items";

export interface ShellProfile {
  /** Display name of the active profile, e.g. a persona name or "Your profile". */
  label: string;
  country: string;
  /** Short coverage status supplied by the caller from real data, e.g. "Job ads unavailable". */
  coverage: string;
}

interface AppShellProps {
  children?: ReactNode;
  profile?: (ShellProfile & { id: string }) | null;
  /** Country and study-hours controls for the active profile. */
  controls?: ReactNode;
  /** One-line status under the topbar (demo notice, save failure). */
  notice?: ReactNode;
}

// ui-context §4: <768 bottom bar + menu; 768–1279 collapsed icon rail; ≥1280 full 240 px sidebar; 56 px topbar.
export function AppShell({ children, profile = null, controls, notice }: AppShellProps) {
  const ctx: ShellContext = { profileId: profile?.id ?? null, country: profile?.country ?? null };
  const items = visibleItems(NAV_ITEMS);
  const barItems = items.filter((i) => i.mobile === "bar");
  const menuItems = items.filter((i) => i.mobile === "menu");
  const hasUnavailable = items.some((i) => resolveHref(i, ctx) === null);

  return (
    <div className="min-h-screen md:grid md:grid-cols-[4rem_minmax(0,1fr)] xl:grid-cols-[15rem_minmax(0,1fr)]">
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-primary px-4 py-3 font-medium text-primary-foreground focus:not-sr-only focus:fixed focus:left-4 focus:top-2"
      >
        Skip to content
      </a>

      <aside className="sticky top-0 z-30 hidden h-screen flex-col border-r border-border bg-card md:flex">
        <div className="flex h-14 items-center border-b border-border px-3 xl:px-4">
          <Brand compact />
        </div>
        {/* No overflow clipping here: rail tooltips extend past the 64 px column. Seven items fit any viewport. */}
        <nav aria-label="Main" className="flex-1 p-2">
          <ul className="flex flex-col gap-1">
            {items.filter((i) => i.sidebar).map((item) => (
              <li key={item.key}>
                <NavEntry item={item} href={resolveHref(item, ctx)} variant="sidebar" />
              </li>
            ))}
          </ul>
        </nav>
        {hasUnavailable && (
          <p className="hidden border-t border-border p-4 text-xs font-medium text-muted-foreground xl:block">
            {profile ? "Dimmed items are not available yet." : "Dimmed items need a profile."}
          </p>
        )}
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-border bg-background px-4 md:px-6">
          <div className="md:hidden">
            <Brand iconOnly={Boolean(controls)} />
          </div>
          <ProfileStatus profile={profile} hasControls={Boolean(controls)} />
          {controls && <div className="ml-auto">{controls}</div>}
          <MobileMenu>
            <nav aria-label="More">
              <ul className="flex flex-col gap-1">
                {menuItems.map((item) => (
                  <li key={item.key}>
                    <NavEntry item={item} href={resolveHref(item, ctx)} variant="menu" />
                  </li>
                ))}
              </ul>
            </nav>
            {hasUnavailable && <p className="mt-3 text-xs font-medium text-muted-foreground">{profile ? "Dimmed items are not available yet." : "Dimmed items need a profile."}</p>}
          </MobileMenu>
        </header>

        {notice && <div className="border-b border-border bg-card px-4 py-2 text-sm text-foreground-secondary md:px-8">{notice}</div>}
        <main id="main" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-4 pb-10 pt-8 md:px-8">
          {children}
        </main>
        <SiteFooter className="mx-auto w-full max-w-6xl px-4 pb-24 pt-6 md:px-8 md:pb-8" />
      </div>

      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-card md:hidden">
        <ul className="flex">
          {barItems.map((item) => (
            <li key={item.key} className="flex-1">
              <NavEntry item={item} href={resolveHref(item, ctx)} variant="bar" />
            </li>
          ))}
        </ul>
      </nav>

    </div>
  );
}

function ProfileStatus({ profile, hasControls }: { profile: ShellProfile | null; hasControls: boolean }) {
  if (!profile) return <p className="truncate text-sm text-muted-foreground">No active profile</p>;
  return (
    <dl className={cn("flex min-w-0 items-center gap-x-4 text-sm", hasControls && "max-md:hidden")}>
      <div className="flex min-w-0 gap-1">
        <dt className="sr-only">Profile</dt>
        <dd className="truncate font-medium">{profile.label}</dd>
      </div>
      <div className={cn("flex gap-1", hasControls && "sr-only")}>
        <dt className="text-muted-foreground">Country</dt>
        <dd className="font-medium">{profile.country}</dd>
      </div>
      <div className="hidden min-w-0 gap-1 lg:flex">
        <dt className="text-muted-foreground">Coverage</dt>
        <dd className="truncate text-foreground-secondary">{profile.coverage}</dd>
      </div>
    </dl>
  );
}

const VARIANT = {
  sidebar: "min-h-11 gap-3 px-3 justify-center xl:justify-start",
  bar: "min-h-16 flex-col justify-center gap-1 px-1 text-xs",
  menu: "min-h-11 gap-3 px-3",
} as const;

function NavEntry({ item, href, variant }: { item: NavItem; href: string | null; variant: keyof typeof VARIANT }) {
  const Icon = item.icon;
  const pathname = usePathname();
  // Overview is a prefix of every profile page, so it matches exactly; the others also match their sub-pages.
  const current = href !== null && pathname !== null && (pathname === href || (item.key !== "overview" && pathname.startsWith(`${href}/`)));
  const label = variant === "bar" ? (item.shortLabel ?? item.label) : item.label;
  const base = cn("group relative flex w-full items-center rounded-md font-heading font-medium", variant !== "bar" && "text-sm", VARIANT[variant]);
  const text = <span className={cn(variant === "sidebar" && "sr-only xl:not-sr-only")}>{label}</span>;
  // Visual-only rail tooltip (768–1279 px); screen readers already get the label and the sr-only reason.
  const railTip = variant === "sidebar" && (
    <span
      aria-hidden
      className="pointer-events-none absolute left-full top-1/2 z-30 ml-2 hidden -translate-y-1/2 whitespace-nowrap rounded-md border border-border bg-popover px-2 py-1 text-xs text-popover-foreground group-hover:block xl:group-hover:hidden"
    >
      {href ? item.label : `${item.label}: not available yet`}
    </span>
  );

  if (href) {
    return (
      <Link
        href={href}
        aria-current={current ? "page" : undefined}
        className={cn(base, current ? "bg-selection text-foreground" : "text-foreground-secondary hover:bg-raised hover:text-foreground")}
      >
        <Icon aria-hidden className={cn("size-5 shrink-0", current && "text-primary")} />
        {text}
        {railTip}
      </Link>
    );
  }
  // One announcement: label + sr-only reason. No title (duplicate) and no aria-disabled (no effect on a generic span).
  return (
    <span className={cn(base, "cursor-not-allowed text-muted-foreground")}>
      <Icon aria-hidden className="size-5 shrink-0" />
      {text}
      <span className="sr-only"> (not available yet)</span>
      {railTip}
    </span>
  );
}
