import { cn } from "@/lib/utils";

// Transit-style route map drawn from computed routes. The picture is decorative for assistive technology:
// callers always render the same routes as text next to it.

export interface MapHop { soc: string; title: string; weeks: number; green: boolean }
export interface MapRoute { hops: readonly MapHop[]; weeks: number }

const W = 1080;
const X0 = 90;
const COL = 300;
const ROW = 118;
const TOP = 48;
const GAP = 9;
const STROKES = ["stroke-route-1", "stroke-route-2", "stroke-route-4"] as const;
const BACKGROUNDS = ["bg-route-1", "bg-route-2", "bg-route-4"] as const;
export const routeStroke = (i: number) => STROKES[i % STROKES.length] ?? STROKES[0];
export const routeBackground = (i: number) => BACKGROUNDS[i % BACKGROUNDS.length] ?? BACKGROUNDS[0];

function wrap(text: string, max = 27, lines = 3): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    if (line && `${line} ${word}`.length > max) { out.push(line); line = word; }
    else line = line ? `${line} ${word}` : word;
  }
  out.push(line);
  if (out.length <= lines) return out;
  return [...out.slice(0, lines - 1), `${(out[lines - 1] ?? "").slice(0, max - 1)}…`];
}

export function TransitMap({ origin, routes, selected = null, className }: { origin: string; routes: readonly MapRoute[]; selected?: number | null; className?: string }) {
  const mid = (routes.length - 1) / 2;
  const rowY = (row: number) => TOP + row * ROW;
  // A station shared by several routes at the same depth is drawn once, as an interchange.
  const stations = new Map<string, { hop: MapHop; depth: number; routes: number[]; end: boolean }>();
  routes.forEach((r, i) => r.hops.forEach((hop, d) => {
    const key = `${d}:${hop.soc}`;
    const s = stations.get(key) ?? { hop, depth: d + 1, routes: [], end: false };
    s.routes.push(i);
    s.end ||= d === r.hops.length - 1;
    stations.set(key, s);
  }));
  const at = (key: string) => {
    const s = stations.get(key);
    const rows = s?.routes ?? [];
    return { x: X0 + (s?.depth ?? 0) * COL, y: rowY(rows.reduce((a, b) => a + b, 0) / Math.max(1, rows.length)), rows };
  };
  const offset = (rows: readonly number[], i: number) => (rows.indexOf(i) - (rows.length - 1) / 2) * GAP;
  const allRows = routes.map((_, i) => i);
  const height = rowY(routes.length - 1) + 92;

  return (
    <svg aria-hidden viewBox={`0 0 ${W} ${height}`} className={cn("w-full select-none", className)}>
      <g className="route-draw">
      {routes.map((r, i) => {
        let x = X0;
        let y = rowY(mid) + offset(allRows, i);
        let d = `M${x} ${y}`;
        r.hops.forEach((hop, depth) => {
          const to = at(`${depth}:${hop.soc}`);
          const ty = to.y + offset(to.rows, i);
          const dy = Math.abs(ty - y);
          const bend = x + Math.min(110, COL - dy - 18); // past the station label where the slope allows
          d += dy > 0.5 ? ` H${bend} L${bend + dy} ${ty} H${to.x}` : ` H${to.x}`;
          x = to.x;
          y = ty;
        });
        return <path key={i} d={d} fill="none" strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" className={cn("transition-opacity", routeStroke(i), selected !== null && selected !== i && "opacity-25")} />;
      })}
      </g>
      <circle cx={X0} cy={rowY(mid)} r={20} className="fill-primary" />
      <circle cx={X0} cy={rowY(mid)} r={8} className="fill-primary-foreground" />
      <text x={X0} y={rowY(mid) + 42} textAnchor="middle" className="fill-foreground font-heading text-[15px] font-semibold">Now</text>
      {wrap(origin, 20).map((line, n) => <text key={line} x={X0} y={rowY(mid) + 60 + n * 16} textAnchor="middle" className="fill-foreground-secondary text-[13px]">{line}</text>)}
      {[...stations].map(([key, s]) => {
        const { x, y, rows } = at(key);
        const h = 22 + (rows.length - 1) * GAP;
        const faded = selected !== null && !rows.includes(selected);
        const stroke = rows.length > 1 ? "stroke-foreground" : routeStroke(rows[0] ?? 0);
        return (
          <g key={key} className={cn("transition-opacity", faded && "opacity-40")}>
            <rect x={x - 11} y={y - h / 2} width={22} height={h} rx={11} strokeWidth={4} className={cn(stroke, s.end ? routeFill(rows[0] ?? 0) : "fill-background")} />
            {wrap(s.hop.title).map((line, n) => (
              <text key={line} x={x} y={y + h / 2 + 19 + n * 17} textAnchor="middle" className="fill-foreground font-heading text-[15px] font-medium">{line}</text>
            ))}
          </g>
        );
      })}
    </svg>
  );
}

const FILLS = ["fill-route-1", "fill-route-2", "fill-route-4"] as const;
const routeFill = (i: number) => FILLS[i % FILLS.length] ?? FILLS[0];
