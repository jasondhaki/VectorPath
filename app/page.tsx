import Link from "next/link";
import { PublicShell } from "@/components/layout/public-shell";
import { TransitMap } from "@/components/paths/transit-map";
import { linkClass, panelClass } from "@/components/shared/controls";
import { formatWeeks } from "@/components/shared/format";
import { stateActionClass, stateSecondaryActionClass } from "@/components/shared/state-panel";
import { COUNTRY_NAMES } from "@/lib/config/regions";
import { landingPreview, ROLE_TITLES } from "@/lib/services/demo";

const FACTORS = [
  ["Fit", "border-route-1", "How much of the job you can already do."],
  ["Reach", "border-route-2", "How long the rest would take to learn, in the hours you have each week."],
  ["Demand", "border-route-4", "How the job’s sector is growing in your country."],
] as const;

export default function HomePage() {
  const previews = landingPreview();
  const hero = previews[0];
  return (
    <PublicShell>
      <section className="grid items-end gap-x-12 gap-y-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <h1 className="text-balance text-5xl font-semibold leading-[1.02] tracking-tight md:text-6xl xl:text-7xl">Your next job may be in a different line of work</h1>
        <div>
          <p className="max-w-[52ch] text-lg leading-relaxed text-foreground-secondary">VectorPath compares your skills with {Object.keys(ROLE_TITLES).length} occupations and maps the moves between them, with the study each one would take.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/new" className={stateActionClass}>Enter your skills</Link>
            <a href="#demo-profiles" className={stateSecondaryActionClass}>Try a demo profile</a>
          </div>
        </div>
      </section>

      {hero && hero.routes.length > 0 && (
        <section aria-labelledby="hero-map" className={`${panelClass} mt-12 p-5 md:p-8`}>
          <div className="mb-6 flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2">
            <h2 id="hero-map" className="text-lg font-semibold">Three routes from machinery repair into green work</h2>
            <Link href={`/p/${hero.persona.id}/paths`} className={linkClass}>Open {hero.persona.name}’s map</Link>
          </div>
          <TransitMap origin={hero.origin} routes={hero.routes} className="hidden lg:block" />
          <ol className="space-y-5 lg:sr-only">
            {hero.routes.map((r, i) => (
              <li key={r.target} className="border-l-4 border-route-1 pl-4 [&:nth-child(2)]:border-route-2 [&:nth-child(3)]:border-route-4" value={i + 1}>
                <p className="font-medium">{r.hops.map((h) => h.title).join(", then ")}</p>
                <p className="text-sm text-foreground-secondary">{formatWeeks(r.weeks)} of study</p>
              </li>
            ))}
          </ol>
          <p className="mt-6 max-w-[80ch] text-sm leading-relaxed text-muted-foreground">Computed for {hero.persona.name}, a fictional technician in {COUNTRY_NAMES[hero.persona.country]} studying {hero.persona.weeklyHours} hours a week. Routes are modelled from shared skills, not from hiring records.</p>
        </section>
      )}

      <section id="demo-profiles" aria-labelledby="demo-title" className="mt-20 scroll-mt-8">
        <h2 id="demo-title" className="text-3xl font-semibold tracking-tight">Look around as someone else</h2>
        <p className="mt-2 max-w-[68ch] text-foreground-secondary">Four fictional people, each with a full set of matches, plans and paths. Change anything you like: nothing is saved.</p>
        <ul className="mt-6 border-t border-border">
          {previews.map(({ persona, top }) => (
            <li key={persona.id} className="relative grid gap-x-8 gap-y-1 border-b border-border px-2 py-5 hover:bg-card md:grid-cols-[10rem_minmax(0,1fr)_minmax(0,1fr)] md:items-baseline">
              <h3 className="text-2xl font-semibold"><Link href={`/p/${persona.id}`} className="after:absolute after:inset-0 after:content-['']">{persona.name}</Link></h3>
              <p className="text-foreground-secondary">{persona.headline}. {COUNTRY_NAMES[persona.country]}.</p>
              {top && <p className="text-sm text-foreground-secondary"><span className="text-muted-foreground">Best match: </span>{top.title}, <span className="whitespace-nowrap tabular-nums">{top.score}/100</span></p>}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="factors" className="mt-20 grid gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div>
          <h2 id="factors" className="text-3xl font-semibold tracking-tight">Every score shows its working</h2>
          <p className="mt-3 max-w-[52ch] leading-relaxed text-foreground-secondary">Three parts make one number out of 100, and you can open any of them. It compares roles. It does not predict who gets hired.</p>
          <p className="mt-4"><Link href="/methodology" className={linkClass}>Read the methodology</Link></p>
        </div>
        <dl className="space-y-6">
          {FACTORS.map(([name, color, text]) => (
            <div key={name} className={`${color} border-l-[6px] pl-5`}>
              <dt className="font-heading text-xl font-semibold">{name}</dt>
              <dd className="text-foreground-secondary">{text}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="private" className="mt-20 max-w-[68ch]">
        <h2 id="private" className="text-3xl font-semibold tracking-tight">Your CV stays with you</h2>
        <p className="mt-3 leading-relaxed text-foreground-secondary">Your CV file is read in your browser and never uploaded, and matching runs there too. An account is optional: it keeps your skills, not your CV. <Link href="/privacy" className={linkClass}>See what is stored</Link></p>
      </section>
    </PublicShell>
  );
}
