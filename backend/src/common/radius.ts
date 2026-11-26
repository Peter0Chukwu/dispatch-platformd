/**
 * HOW FAR THE DISPATCHER WILL LOOK, ROUND BY ROUND
 *
 * The engine widens its search each round: ask the neighbours first, then the next
 * ring, then the whole branch. The schedule used to be four numbers compiled into
 * `dispatch.service.ts` — correct, but not something an operator could change without
 * a deploy, and a new branch does not always have riders two kilometres away.
 *
 * `DISPATCH_RADIUS_KM="5,15,30,branch"` is the format. Any of these mean "everyone in
 * the branch": `branch`, `all`, `0`, or an empty segment. Anything unparseable falls
 * back to the shipped schedule rather than producing a dispatcher that never offers
 * anything — a booking nobody is asked about is the worst possible failure here.
 */

/** The schedule the platform shipped with, in kilometres. Infinity = the whole branch. */
export const DEFAULT_RADIUS_SCHEDULE_KM: readonly number[] = [10, 20, 35, Number.POSITIVE_INFINITY];

export function parseRadiusSchedule(input: string | undefined | null): number[] {
  if (!input) return [...DEFAULT_RADIUS_SCHEDULE_KM];

  const parsed = input
    .split(',')
    .map((part) => part.trim().toLowerCase())
    .filter((part) => part.length > 0)
    .map((part) => {
      if (part === 'branch' || part === 'all' || part === '0') return Number.POSITIVE_INFINITY;
      const km = Number(part);
      // A negative or NaN radius would silently exclude everybody; treat the whole
      // value as unusable and let the caller fall back.
      return Number.isFinite(km) && km > 0 ? km : Number.NaN;
    });

  if (parsed.length === 0 || parsed.some((km) => Number.isNaN(km))) {
    return [...DEFAULT_RADIUS_SCHEDULE_KM];
  }
  return parsed;
}

/** The radius for a 1-based round: the last entry repeats for every round after it. */
export function radiusForRound(schedule: readonly number[], round: number): number {
  const index = Math.min(Math.max(round, 1) - 1, schedule.length - 1);
  return schedule[index] ?? Number.POSITIVE_INFINITY;
}

/** For the boot log: "10 km → 20 km → 35 km → whole branch". */
export function describeRadiusSchedule(schedule: readonly number[]): string {
  return schedule
    .map((km) => (Number.isFinite(km) ? `${km} km` : 'whole branch'))
    .join(' → ');
}
