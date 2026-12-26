import { upperBound } from '../model/timeline';
import type { HarmonySegment, TonalRegion } from './types';

type Interval = { startTick: number; endTick: number };

function intervalAt<T extends Interval>(items: readonly T[], tick: number): T | undefined {
  const candidate = items[upperBound(items, tick, (i) => i.startTick) - 1];
  return candidate && tick < candidate.endTick ? candidate : undefined;
}

export const segmentAt = (segments: readonly HarmonySegment[], tick: number) => intervalAt(segments, tick);

/** The established key and, if any, the tonicization active at `tick`. */
export function regionsAt(regions: readonly TonalRegion[], tick: number) {
  return {
    established: intervalAt(regions.filter((r) => r.kind === 'established'), tick),
    tonicization: intervalAt(regions.filter((r) => r.kind === 'tonicization'), tick),
  };
}

/** Intervals overlapping [fromTick, toTick), in order. */
export function inRange<T extends Interval>(items: readonly T[], fromTick: number, toTick: number): T[] {
  return items.filter((i) => i.endTick > fromTick && i.startTick < toTick);
}
