// Small multiple: one sector's yearly growth as bars around a zero line. The table below the charts holds the same values.
interface Point { year: number; growthPercent: number | null }
const W = 260;
const H = 150;

export function GrowthChart({ title, points, min, max }: { title: string; points: readonly Point[]; min: number; max: number }) {
  const y = (v: number) => 16 + ((max - v) / (max - min)) * (H - 56);
  const step = W / points.length;
  return (
    <figure>
      <figcaption className="font-heading text-base font-semibold">{title}</figcaption>
      <svg aria-hidden viewBox={`0 0 ${W} ${H}`} className="mt-2 w-full">
        {points.map((p, i) => {
          const x = i * step + step / 2;
          const v = p.growthPercent;
          const top = v === null ? 0 : Math.min(y(v), y(0));
          const label = v === null ? "No data" : `${v.toFixed(1)}%`;
          return (
            <g key={p.year} className="group">
              <title>{`${p.year}: ${label}`}</title>
              <rect x={i * step} y={0} width={step} height={H} className="fill-card group-hover:fill-raised" />
              {v !== null && <rect x={x - 9} y={top} width={18} height={Math.max(1, Math.abs(y(v) - y(0)))} rx={3} className="fill-route-2" />}
              <text x={x} y={v === null ? y(0) - 5 : v >= 0 ? top - 4 : y(v) + 12} textAnchor="middle" className="fill-foreground-secondary text-[11px]">{v === null ? "n/a" : v.toFixed(1)}</text>
              <text x={x} y={H - 3} textAnchor="middle" className="fill-muted-foreground text-[11px]">{p.year}</text>
            </g>
          );
        })}
        <line x1={0} x2={W} y1={y(0)} y2={y(0)} className="stroke-line-strong" />
      </svg>
    </figure>
  );
}
