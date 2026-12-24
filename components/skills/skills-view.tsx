"use client";

import { panelClass } from "@/components/shared/controls";
import { CATEGORY, CATEGORY_ORDER, levelWord, plural } from "@/components/shared/format";
import { PageHeader } from "@/components/shared/page-header";
import { stateSecondaryActionClass } from "@/components/shared/state-panel";
import { useWorkspace } from "@/components/workspace/workspace";
import { CvImport, HeldRoles, OwnSkills, RemoveButton } from "./profile-editor";

export function SkillsView() {
  const { ctx, profile, update } = useWorkspace();
  const { ref, skills } = ctx;
  const inferred = skills.filter((s) => s.source === "role").sort((a, b) => b.level - a.level);
  const own = profile.kind === "browser";
  return (
    <>
      <PageHeader title="Skills">Every match starts here. Change a level or remove something that is wrong, and all the scores update at once.</PageHeader>
      <div className="space-y-12">
        <section aria-labelledby="held">
          <h2 id="held" className="mb-4 text-xl font-semibold">Jobs held</h2>
          <HeldRoles refData={ref} profile={profile} update={update} />
        </section>
        <section aria-labelledby="own">
          <h2 id="own" className="mb-4 text-xl font-semibold">Confirmed skills</h2>
          <OwnSkills refData={ref} profile={profile} update={update} />
          <details className={`${panelClass} mt-6`}>
            <summary className="min-h-11 cursor-pointer px-4 py-3 text-sm font-medium">Add from a CV file or text</summary>
            <div className="border-t border-border p-4"><CvImport refData={ref} profile={profile} update={update} /></div>
          </details>
        </section>
        <section aria-labelledby="inferred">
          <h2 id="inferred" className="text-xl font-semibold">Suggested from jobs held</h2>
          <p className="mb-4 mt-2 max-w-[68ch] text-sm leading-relaxed text-foreground-secondary">
            {inferred.length === 0
              ? "Nothing is inferred, because no job is listed above."
              : `${plural(inferred.length, "skill")} assumed from what O*NET says people in those jobs typically have. These are guesses, not evidence: under two years in a job counts for less, and removing one keeps it removed.`}
          </p>
          <div className="space-y-3">
            {CATEGORY_ORDER.map((cat) => {
              const rows = inferred.filter((s) => ref.skills.get(s.id)?.category === cat);
              if (rows.length === 0) return null;
              return (
                <details key={cat} className={panelClass}>
                  <summary className="min-h-11 cursor-pointer px-4 py-3 text-sm font-medium">{CATEGORY[cat]} ({rows.length})</summary>
                  <ul className="grid border-t border-border md:grid-cols-2">
                    {rows.map((s) => {
                      const name = ref.skills.get(s.id)?.name ?? s.id;
                      return (
                        <li key={s.id} className="flex items-center gap-2 border-b border-border pl-4 pr-1 text-sm">
                          <span className="flex-1">{name}</span>
                          <span className="text-muted-foreground">{levelWord(s.level)}</span>
                          <RemoveButton name={name} onClick={() => update({ removed: [...profile.removed, s.id] })} />
                        </li>
                      );
                    })}
                  </ul>
                </details>
              );
            })}
          </div>
          {profile.removed.length > 0 && (
            <button type="button" onClick={() => update({ removed: [] })} className={`${stateSecondaryActionClass} mt-4`}>
              Restore {plural(profile.removed.length, "removed suggestion")}
            </button>
          )}
        </section>
        <p className="text-sm text-muted-foreground">{own ? "Changes save to this browser straight away." : "This is a demo, so changes last until you leave this profile."}</p>
      </div>
    </>
  );
}
