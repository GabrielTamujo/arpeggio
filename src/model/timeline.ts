import { PPQ, type Measure, type TempoEvent } from './types';

export interface TempoSettings {
  /** User-selected tempo for the opening of the piece, in quarter notes per minute. */
  baseBpm: number;
  /** Apply the score's tempo marks relative to its opening tempo. */
  followScoreTempo: boolean;
}

interface TempoSegment {
  tick: number;
  bpm: number;
  seconds: number;
}

/** Piecewise-constant tempo map converting between musical ticks and elapsed seconds. */
export class TempoMap {
  private readonly segments: TempoSegment[];

  constructor(events: TempoEvent[], settings: TempoSettings) {
    const sorted = [...events].sort((a, b) => a.tick - b.tick);
    const reference = sorted[0]?.bpm ?? settings.baseBpm;
    const scaled = settings.followScoreTempo
      ? sorted.map((e) => ({ tick: e.tick, bpm: (settings.baseBpm * e.bpm) / reference }))
      : [];
    if (scaled.length === 0 || scaled[0].tick > 0) scaled.unshift({ tick: 0, bpm: settings.baseBpm });

    this.segments = [];
    let seconds = 0;
    for (let i = 0; i < scaled.length; i++) {
      if (i > 0) {
        const prev = scaled[i - 1];
        seconds += ticksToSecondsAt(scaled[i].tick - prev.tick, prev.bpm);
      }
      this.segments.push({ ...scaled[i], seconds });
    }
  }

  /** Tempo changes, already scaled to the user's base tempo. */
  get events(): TempoEvent[] {
    return this.segments.map(({ tick, bpm }) => ({ tick, bpm }));
  }

  bpmAt(tick: number): number {
    return this.segmentAtTick(tick).bpm;
  }

  tickToSeconds(tick: number): number {
    const s = this.segmentAtTick(tick);
    return s.seconds + ticksToSecondsAt(tick - s.tick, s.bpm);
  }

  secondsToTick(seconds: number): number {
    let s = this.segments[0];
    for (const seg of this.segments) {
      if (seg.seconds <= seconds) s = seg;
      else break;
    }
    return s.tick + ((seconds - s.seconds) * s.bpm * PPQ) / 60;
  }

  private segmentAtTick(tick: number): TempoSegment {
    return this.segments[upperBound(this.segments, tick, (s) => s.tick) - 1] ?? this.segments[0];
  }
}

const ticksToSecondsAt = (ticks: number, bpm: number) => (ticks / PPQ) * (60 / bpm);

/** Index of the first item whose key is > value (items sorted by key). */
export function upperBound<T>(items: readonly T[], value: number, key: (item: T) => number): number {
  let lo = 0;
  let hi = items.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (key(items[mid]) <= value) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** The measure containing `tick`, clamped to the first/last measure. */
export function measureAtTick(measures: readonly Measure[], tick: number): Measure {
  const i = upperBound(measures, tick, (m) => m.startTick) - 1;
  return measures[Math.max(0, Math.min(measures.length - 1, i))];
}

export function beatTicks(measure: Measure): number {
  return (4 * PPQ) / measure.beatType;
}

/** Converts a 1-based measure index and 1-based (possibly fractional) beat into ticks. */
export function positionToTick(measures: readonly Measure[], measureNumber: number, beat = 1): number {
  const m = measures[measureNumber - 1];
  if (!m) throw new Error(`Measure ${measureNumber} is outside the score (1–${measures.length})`);
  const offset = (beat - 1) * beatTicks(m);
  if (offset < 0 || offset > m.durationTicks) {
    throw new Error(`Beat ${beat} is outside measure ${measureNumber}`);
  }
  return m.startTick + offset;
}

export interface LoopRange {
  startTick: number;
  endTick: number;
}

/** Tick range covering measures `from`..`to` inclusive (0-based indices, any order). */
export function measureRange(measures: readonly Measure[], from: number, to: number): LoopRange {
  const a = measures[Math.min(from, to)];
  const b = measures[Math.max(from, to)];
  return { startTick: a.startTick, endTick: b.startTick + b.durationTicks };
}

/** Maps a tick that ran past a loop's end back into the loop. */
export function wrapIntoLoop(tick: number, loop: LoopRange): number {
  const length = loop.endTick - loop.startTick;
  if (length <= 0 || tick < loop.endTick) return tick;
  return loop.startTick + ((tick - loop.startTick) % length);
}
