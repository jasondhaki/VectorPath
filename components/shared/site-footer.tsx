import Link from "next/link";
import { cn } from "@/lib/utils";

/** Required source attributions (architecture §12.5); the O*NET notice is verbatim. */
export function SiteFooter({ className }: { className?: string }) {
  const link = "underline underline-offset-4 hover:text-foreground";
  return (
    <footer className={cn("border-t border-border text-xs leading-relaxed text-muted-foreground", className)}>
      <p className="max-w-[90ch]">
        This page includes information derived and modified from the{" "}
        <a className={link} href="https://www.onetcenter.org/database.html">O*NET 31.0 Database</a> by the U.S. Department of Labor, Employment and Training
        Administration (USDOL/ETA). Used under the <a className={link} href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> license. O*NET® is a
        trademark of USDOL/ETA. USDOL/ETA has not approved, endorsed, or tested these modifications.
      </p>
      <p className="mt-2 max-w-[90ch]">
        Sector growth and GDP forecasts: <a className={link} href="https://datacatalog.worldbank.org/">World Bank, WDI / GEP</a>, CC BY 4.0.
      </p>
      <p className="mt-3 flex gap-4">
        <Link className={link} href="/methodology">Methodology</Link>
        <Link className={link} href="/privacy">Privacy</Link>
      </p>
    </footer>
  );
}
