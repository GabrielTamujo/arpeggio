export type Hand = 'left' | 'right';

/** Ticks per quarter note used throughout the app (and by the Tone.js transport). */
export const PPQ = 480;

export interface ScoreNote {
  id: string;
  /** Standard numeric pitch (C4 = 60). No MIDI hardware involved. */
  midiPitch: number;
  startTick: number;
  /** Sounding duration; tie chains are merged into one note. */
  durationTicks: number;
  measureIndex: number;
  staff: number;
  voice: string;
  hand: Hand;
  /** Number of written notes merged into this sounding note (1 = untied). */
  tiedSegments: number;
}

export interface Measure {
  index: number;
  /** Measure number as written in the score. */
  number: string;
  startTick: number;
  durationTicks: number;
  beats: number;
  beatType: number;
}

/** A tempo mark in quarter notes per minute, effective from `tick`. */
export interface TempoEvent {
  tick: number;
  bpm: number;
}

export interface Score {
  title: string;
  /** Sorted by startTick, then midiPitch. */
  notes: ScoreNote[];
  measures: Measure[];
  tempoEvents: TempoEvent[];
  totalTicks: number;
  /** Features present in the source that the model does not represent. */
  warnings: string[];
}
