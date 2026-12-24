"use client";

import { useState } from "react";
import { formatHours, formatWeeks, plural } from "@/components/shared/format";
import { PageHeader } from "@/components/shared/page-header";
import { panelClass } from "@/components/shared/controls";
import { TextMatcher } from "@/components/skills/text-matcher";
import { useWorkspace } from "@/components/workspace/workspace";
import { compareJob } from "@/lib/domain/match/engine";
import { GapMatrix } from "./gap-matrix";

export function CompareView() {
  const { ctx, profile } = useWorkspace();
  const [ids, setIds] = useState<readonly string[]>([]);
  const report = compareJob(ctx, ids);
  const met = report?.coverages.filter((c) => c.state === "have").length ?? 0;
  return (
    <>
      <PageHeader title="Compare a job">Paste a job description to see which named skills this profile already covers.</PageHeader>
      <TextMatcher
        refData={ctx.ref} label="Job description" action="Find requirements" confirm="Compare"
        hint="Paste the text itself: links are not opened. It is read on this device, is not saved, and is gone when you leave the page."
        onConfirm={(c) => setIds(c.map((x) => x.id))}
      />
      {report && (
        <section aria-labelledby="gap-report" className="mt-12">
          <h2 id="gap-report" className="text-xl font-semibold">{met} of {plural(report.requirements.length, "named skill")} covered</h2>
          <p className={`${panelClass} my-5 p-4 text-sm leading-relaxed text-foreground-secondary`}>
            {formatHours(report.workload.workload.totalHours)} of study for the rest. {formatWeeks(report.workload.workload.weeks)} at {plural(profile.weeklyHours, "hour")} a week. Job descriptions rarely say how good you need to be, so this assumes a working level for every skill. Experience, licences and anything not named as a skill are not checked.
          </p>
          <GapMatrix refData={ctx.ref} requirements={report.requirements} coverages={report.coverages} workload={report.workload} />
        </section>
      )}
    </>
  );
}
