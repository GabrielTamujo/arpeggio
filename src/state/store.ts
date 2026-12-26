import { create } from 'zustand';
import type { Hand } from '../model/types';

export type HandSelection = 'both' | Hand;

/** Inclusive range of 0-based measure indices. */
export interface MeasureSpan {
  from: number;
  to: number;
}

export interface StudyState {
  playing: boolean;
  baseBpm: number;
  followScoreTempo: boolean;
  metronome: boolean;
  hands: HandSelection;
  loop: MeasureSpan | null;
  /** Measure the loop "in" point was set at, awaiting an "out" point. */
  loopAnchor: number | null;
  showRoll: boolean;
  showHarmony: boolean;
  /** 0-based index of the measure under the playhead (updated only when it changes). */
  currentMeasure: number;
  set: (patch: Partial<Omit<StudyState, 'set'>>) => void;
}

export const DEFAULT_BPM = 66;
export const MIN_BPM = 30;
export const MAX_BPM = 120;

export const useStudy = create<StudyState>((set) => ({
  playing: false,
  baseBpm: DEFAULT_BPM,
  followScoreTempo: true,
  metronome: false,
  hands: 'both',
  loop: null,
  loopAnchor: null,
  showRoll: true,
  showHarmony: true,
  currentMeasure: 0,
  set: (patch) => set(patch),
}));

export const handMask = (hands: HandSelection): Record<Hand, boolean> => ({
  left: hands !== 'right',
  right: hands !== 'left',
});
