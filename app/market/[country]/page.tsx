import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PublicShell } from "@/components/layout/public-shell";
import { GrowthChart } from "@/components/market/growth-chart";
import { LocalJobs } from "@/components/market/local-jobs";
import { RemoteJobs } from "@/components/market/remote-jobs";
import { panelClass } from "@/components/shared/controls";
import { formatDate } from "@/components/shared/format";
import { PageHeader } from "@/components/shared/page-header";
import { COUNTRY_NAMES, IN_COUNTRY, NO_FORECAST } from "@/lib/config/regions";
import { COUNTRY_CODES, type Country } from "@/lib/domain/match/engine";
import { SECTORS } from "@/lib/domain/match/reference";
import { MACRO } from "@/lib/services/demo";
import { cn } from "@/lib/utils";

interface Props { params: Promise<{ country: string }> }
export const generateStaticParams = () => COUNTRY_CODES.map((country) => ({ country }));
const parse = (v: string): Country | null => COUNTRY_CODES.find((c) => c === v) ?? null;
const LABEL = { agriculture: "Agriculture", industry: "Industry", manufacturing: "Manufacturing", services: "Services" } as const;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const country = parse((await params).country);
  return { title: country ? `Sector growth in ${IN_COUNTRY[country]}` : "Country not found" };
}

export default async function Page({ params }: Props) {
  const country = parse((await params).country);
  if (!country) notFound();
  const years = MACRO.sectors.services[country].map((p) => p.year);
  const value = (s: (typeof SECTORS)[number], year: number) => MACRO.sectors[s][country].find((p) => p.year === year)?.growthPercent ?? null;
  const all = SECTORS.flatMap((s) => MACRO.sectors[s][country].flatMap((p) => p.growthPercent ?? []));
  const min = Math.min(0, ...all);
  const max = Math.max(0, ...all);
  const forecast = MACRO.forecast[country].filter((f) => f.growthPercent !== null);
  return (
    <PublicShell>
      <PageHeader title={`Sector growth in ${IN_COUNTRY[country]}`}>Yearly change in what each sector produces, after inflation. These figures feed the Demand part of every score.</PageHeader>
      <nav aria-label="Country" className="mb-8 flex flex-wrap gap-2">
        {COUNTRY_CODES.map((c) => (
          <Link key={c} href={`/market/${c}`} aria-current={c === country ? "page" : undefined} className={cn("inline-flex min-h-11 items-center rounded-md border px-4 text-sm font-medium", c === country ? "border-primary bg-selection" : "border-input hover:bg-raised")}>{COUNTRY_NAMES[c]}</Link>
        ))}
      </nav>
      <section aria-labelledby="growth">
        <h2 id="growth" className="mb-4 text-xl font-semibold">Growth by year, in percent</h2>
        <div className={`${panelClass} grid gap-x-10 gap-y-8 p-5 sm:grid-cols-2 lg:grid-cols-4 lg:gap-x-6`}>
          {SECTORS.map((s) => <GrowthChart key={s} title={LABEL[s]} points={MACRO.sectors[s][country]} min={min} max={max} />)}
        </div>
        <p className="mt-3 text-sm text-muted-foreground">Manufacturing is also part of industry. All four charts share one scale.</p>
        <details className={`${panelClass} mt-5`}>
          <summary className="min-h-11 cursor-pointer px-4 py-3 text-sm font-medium">Show as a table</summary>
          <div tabIndex={0} role="region" aria-label="Sector growth table" className="overflow-x-auto border-t border-border p-4">
            <table className="w-full min-w-[34rem] text-right text-sm tabular-nums">
              <thead className="text-muted-foreground"><tr><th scope="col" className="py-2 text-left font-medium">Sector</th>{years.map((y) => <th key={y} scope="col" className="py-2 font-medium">{y}</th>)}</tr></thead>
              <tbody>{SECTORS.map((s) => <tr key={s} className="border-t border-border"><th scope="row" className="py-2 text-left font-medium">{LABEL[s]}</th>{years.map((y) => { const v = value(s, y); return <td key={y} className="py-2">{v === null ? "No data" : `${v.toFixed(1)}%`}</td>; })}</tr>)}</tbody>
            </table>
          </div>
        </details>
      </section>
      <section aria-labelledby="forecast" className="mt-12">
        <h2 id="forecast" className="mb-3 text-xl font-semibold">Whole-economy forecast</h2>
        {forecast.length === 0 ? <p className="text-foreground-secondary">{NO_FORECAST[country] ?? "No forecast is available."}</p> : (
          <dl className="flex flex-wrap gap-x-10 gap-y-4">
            {forecast.map((f) => (
              <div key={f.year}>
                <dt className="text-sm text-muted-foreground">{f.year}{f.year > 2025 && <span className="text-projected"> projection</span>}</dt>
                <dd className="font-heading text-2xl font-semibold tabular-nums">{f.growthPercent?.toFixed(1)}%</dd>
              </div>
            ))}
          </dl>
        )}
      </section>
      <section aria-labelledby="adzuna" className="mt-12">
        <h2 id="adzuna" className="mb-3 scroll-mt-8 text-xl font-semibold">Jobs and salaries</h2>
        <LocalJobs country={country} />
      </section>
      <section aria-labelledby="jobs" className="mt-12">
        <h2 id="jobs" className="mb-3 scroll-mt-8 text-xl font-semibold">Remote job ads</h2>
        <RemoteJobs country={country} />
      </section>
      <p className="mt-10 text-sm text-muted-foreground">World Bank, WDI updated {formatDate(MACRO.wdiVintage)} and GEP {formatDate(MACRO.gepVintage)}. Recorded {formatDate(MACRO.recordedOn)}.</p>
    </PublicShell>
  );
}
