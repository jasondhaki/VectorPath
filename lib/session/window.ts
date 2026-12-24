/**
 * Counts recent uses per key in this server's memory.
 * ponytail: each server instance counts alone and forgets on restart. Both providers also enforce their own free quota,
 * and neither key can be billed, so the worst case is an early "busy". Use lib/cache/budget.ts once a database is attached.
 */
export class RecentUse {
  private readonly uses = new Map<string, number[]>();
  constructor(private readonly limits: readonly { max: number; ms: number }[]) {}

  /** Records one use and returns true, or returns false and records nothing when any limit is reached. */
  take(key: string, now: number): boolean {
    const longest = Math.max(...this.limits.map((l) => l.ms));
    if (this.uses.size > 5000) for (const [k, times] of this.uses) if ((times.at(-1) ?? 0) <= now - longest) this.uses.delete(k);
    const times = (this.uses.get(key) ?? []).filter((t) => t > now - longest);
    if (this.limits.some(({ max, ms }) => times.filter((t) => t > now - ms).length >= max)) return false;
    this.uses.set(key, [...times, now]);
    return true;
  }
}
export const MINUTE = 60_000;
export const DAY = 24 * 60 * MINUTE;
