import { describe, expect, it } from 'vitest';
import { DEFAULT_RADIUS_SCHEDULE_KM, describeRadiusSchedule, parseRadiusSchedule, radiusForRound } from '../src/common/radius';

/**
 * THE SEARCH RADIUS, ROUND BY ROUND
 *
 * The dispatcher asks the nearest riders first and widens the ring each round. The
 * schedule used to be compiled in; it is now `DISPATCH_RADIUS_KM`, because a branch
 * with no riders inside ten kilometres needs a different first ring and should not
 * wait for a deploy to get one.
 *
 * The failure this guards against is a malformed value producing a dispatcher that
 * offers to nobody at all — a booking nobody is told about is the worst outcome there
 * is, so anything unparseable silently reverts to the shipped schedule.
 */
describe('the dispatch radius schedule', () => {
  it('ships with 10, 20, 35, whole branch', () => {
    expect(parseRadiusSchedule(undefined)).toEqual([10, 20, 35, Number.POSITIVE_INFINITY]);
    expect(parseRadiusSchedule('')).toEqual([...DEFAULT_RADIUS_SCHEDULE_KM]);
  });

  it('accepts the operator format, nearest ring first', () => {
    expect(parseRadiusSchedule('5,15,30,branch')).toEqual([5, 15, 30, Number.POSITIVE_INFINITY]);
    expect(parseRadiusSchedule(' 5 , 15 , 30 ')).toEqual([5, 15, 30]);
    expect(parseRadiusSchedule('5,0')).toEqual([5, Number.POSITIVE_INFINITY]);
  });

  it('falls back rather than refusing to dispatch when the value is nonsense', () => {
    expect(parseRadiusSchedule('banana')).toEqual([...DEFAULT_RADIUS_SCHEDULE_KM]);
    expect(parseRadiusSchedule('-5,20')).toEqual([...DEFAULT_RADIUS_SCHEDULE_KM]);
    expect(parseRadiusSchedule(',,')).toEqual([...DEFAULT_RADIUS_SCHEDULE_KM]);
  });

  it('repeats the last ring for every round beyond the schedule', () => {
    const schedule = [5, 15, 30];
    expect(radiusForRound(schedule, 1)).toBe(5);
    expect(radiusForRound(schedule, 3)).toBe(30);
    expect(radiusForRound(schedule, 99)).toBe(30);
    // Round 0 or negative is round 1: never "no radius".
    expect(radiusForRound(schedule, 0)).toBe(5);
  });

  it('says what it will do, for the boot log', () => {
    expect(describeRadiusSchedule([5, 15, 30, Number.POSITIVE_INFINITY])).toBe('5 km → 15 km → 30 km → whole branch');
  });
});
