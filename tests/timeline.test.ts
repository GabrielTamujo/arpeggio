import { describe, expect, it } from 'vitest';
import { PPQ, type Measure } from '../src/model/types';
import { TempoMap, measureAtTick, measureRange, positionToTick, wrapIntoLoop } from '../src/model/timeline';

const measures: Measure[] = Array.from({ length: 4 }, (_, i) => ({
  index: i,
  number: String(i + 1),
  startTick: i * 4 * PPQ,
  durationTicks: 4 * PPQ,
  beats: 4,
  beatType: 4,
}));

describe('TempoMap', () => {
  const marks = [
    { tick: 0, bpm: 72 },
    { tick: 8 * PPQ, bpm: 36 },
  ];

  it('converts ticks to seconds at a constant tempo', () => {
    const map = new TempoMap([{ tick: 0, bpm: 60 }], { baseBpm: 60, followScoreTempo: true });
    expect(map.tickToSeconds(PPQ)).toBeCloseTo(1);
    expect(map.secondsToTick(2.5)).toBeCloseTo(2.5 * PPQ);
  });

  it('follows score tempo marks scaled to the user tempo', () => {
    const map = new TempoMap(marks, { baseBpm: 120, followScoreTempo: true });
    expect(map.bpmAt(0)).toBe(120);
    expect(map.bpmAt(8 * PPQ)).toBe(60); // half of the opening tempo, as in the score
    expect(map.tickToSeconds(8 * PPQ)).toBeCloseTo(4); // 8 beats at 120
    expect(map.tickToSeconds(10 * PPQ)).toBeCloseTo(6); // + 2 beats at 60
  });

  it('round-trips seconds and ticks across tempo changes', () => {
    const map = new TempoMap(marks, { baseBpm: 90, followScoreTempo: true });
    for (const tick of [0, 100, 8 * PPQ - 1, 8 * PPQ, 13 * PPQ + 7]) {
      expect(map.secondsToTick(map.tickToSeconds(tick))).toBeCloseTo(tick, 6);
    }
  });

  it('ignores score marks when not following them', () => {
    const map = new TempoMap(marks, { baseBpm: 100, followScoreTempo: false });
    expect(map.events).toEqual([{ tick: 0, bpm: 100 }]);
    expect(map.bpmAt(9 * PPQ)).toBe(100);
  });
});

describe('musical positions', () => {
  it('finds the measure at a tick, clamped to the score', () => {
    expect(measureAtTick(measures, 0).index).toBe(0);
    expect(measureAtTick(measures, 4 * PPQ - 1).index).toBe(0);
    expect(measureAtTick(measures, 4 * PPQ).index).toBe(1);
    expect(measureAtTick(measures, 1e9).index).toBe(3);
  });

  it('converts measure/beat positions to ticks', () => {
    expect(positionToTick(measures, 1)).toBe(0);
    expect(positionToTick(measures, 2, 3)).toBe(6 * PPQ);
    expect(positionToTick(measures, 4, 5)).toBe(16 * PPQ); // end of the last measure
    expect(() => positionToTick(measures, 5)).toThrow();
    expect(() => positionToTick(measures, 1, 6)).toThrow();
  });
});

describe('loops', () => {
  it('builds inclusive measure ranges in either order', () => {
    expect(measureRange(measures, 2, 1)).toEqual({ startTick: 4 * PPQ, endTick: 12 * PPQ });
  });

  it('wraps ticks that pass the loop end', () => {
    const loop = { startTick: 4 * PPQ, endTick: 8 * PPQ };
    expect(wrapIntoLoop(5 * PPQ, loop)).toBe(5 * PPQ);
    expect(wrapIntoLoop(8 * PPQ, loop)).toBe(4 * PPQ);
    expect(wrapIntoLoop(13 * PPQ, loop)).toBe(5 * PPQ);
  });
});
