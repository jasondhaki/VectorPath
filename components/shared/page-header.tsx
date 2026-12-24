import type { ReactNode } from "react";

export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="mb-8">
      <h1 className="text-balance text-3xl font-semibold tracking-tight md:text-4xl">{title}</h1>
      {children && <div className="mt-3 max-w-[68ch] text-base leading-relaxed text-foreground-secondary">{children}</div>}
    </header>
  );
}
