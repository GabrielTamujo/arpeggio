export interface MusicalPosition {
  /** 1-based measure index. `measures + 1` with beat 1 denotes the end of the score. */
  measure: number;
  /** 1-based beat, may be fractional. Defaults to 1. */
  beat?: number;
}

export type HarmonicFunction = 'tonic' | 'predominant' | 'dominant' | 'other';

export interface HarmonySegmentSource {
  start: MusicalPosition;
  end: MusicalPosition;
  chordSymbol: string;
  romanNumeral: string;
  /** e.g. "C major", "D minor". */
  localKey: string;
  /** 0 = root position, 1 = first inversion, … */
  inversion?: number;
  function?: HarmonicFunction;
  /** Spelled chord tones, e.g. ["D", "F", "A", "C"]. */
  chordTones: string[];
  /** Pitch classes sounding in the segment that are not chord tones (pedals, suspensions, passing tones). */
  nonChordTones?: string[];
  annotation?: string;
}

export type RegionKind = 'established' | 'tonicization';

export interface TonalRegionSource {
  start: MusicalPosition;
  end: MusicalPosition;
  key: string;
  kind: RegionKind;
  annotation?: string;
}

export interface HarmonyFile {
  piece: string;
  reviewStatus: 'draft' | 'reviewed';
  notes?: string;
  regions: TonalRegionSource[];
  segments: HarmonySegmentSource[];
}

export interface HarmonySegment extends Omit<HarmonySegmentSource, 'start' | 'end'> {
  startTick: number;
  endTick: number;
}

export interface TonalRegion extends Omit<TonalRegionSource, 'start' | 'end'> {
  startTick: number;
  endTick: number;
}

export interface Harmony {
  reviewStatus: HarmonyFile['reviewStatus'];
  notes?: string;
  segments: HarmonySegment[];
  regions: TonalRegion[];
}
