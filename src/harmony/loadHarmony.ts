import { positionToTick } from '../model/timeline';
import type { Score } from '../model/types';
import { parseKey, pitchClass } from './keys';
import type { Harmony, HarmonyFile, MusicalPosition } from './types';

function toTick(score: Score, pos: MusicalPosition): number {
  if (pos.measure === score.measures.length + 1 && (pos.beat ?? 1) === 1) return score.totalTicks;
  return positionToTick(score.measures, pos.measure, pos.beat ?? 1);
}

/** Converts curated musical positions into ticks for the given score. */
export function loadHarmony(file: HarmonyFile, score: Score): Harmony {
  const convert = <T extends { start: MusicalPosition; end: MusicalPosition }>({ start, end, ...rest }: T) => ({
    ...rest,
    startTick: toTick(score, start),
    endTick: toTick(score, end),
  });
  return {
    reviewStatus: file.reviewStatus,
    notes: file.notes,
    segments: file.segments.map(convert).sort((a, b) => a.startTick - b.startTick),
    regions: file.regions.map(convert).sort((a, b) => a.startTick - b.startTick),
  };
}

const fmt = (score: Score, tick: number) => {
  const m = score.measures.find((x) => tick >= x.startTick && tick < x.startTick + x.durationTicks);
  return m ? `m.${m.number}+${tick - m.startTick}` : `tick ${tick}`;
};

/**
 * Checks curated annotations against the score. Returns human-readable problems;
 * an empty array means the annotations are consistent with the notes.
 */
export function validateHarmony(harmony: Harmony, score: Score): string[] {
  const problems: string[] = [];

  let expected = 0;
  for (const s of harmony.segments) {
    const where = `${s.chordSymbol} at ${fmt(score, s.startTick)}`;
    if (s.endTick <= s.startTick) problems.push(`${where}: empty or reversed interval`);
    if (s.startTick > expected) problems.push(`Unannotated gap before ${where}`);
    if (s.startTick < expected) problems.push(`${where} overlaps the previous segment`);
    expected = Math.max(expected, s.endTick);
    try {
      parseKey(s.localKey);
    } catch (e) {
      problems.push(`${where}: ${(e as Error).message}`);
    }

    const sounding = new Set(
      score.notes
        .filter((n) => n.startTick < s.endTick && n.startTick + n.durationTicks > s.startTick)
        .map((n) => n.midiPitch % 12),
    );
    let chord: Set<number>;
    let extra: Set<number>;
    try {
      chord = new Set(s.chordTones.map(pitchClass));
      extra = new Set((s.nonChordTones ?? []).map(pitchClass));
    } catch (e) {
      problems.push(`${where}: ${(e as Error).message}`);
      continue;
    }
    for (const pc of sounding) {
      if (!chord.has(pc) && !extra.has(pc)) problems.push(`${where}: sounding pitch class ${pc} is not listed`);
    }
    for (const pc of [...chord, ...extra]) {
      if (!sounding.has(pc)) problems.push(`${where}: listed pitch class ${pc} does not sound`);
    }
  }
  if (expected < score.totalTicks) problems.push(`Annotations end at ${fmt(score, expected)}, before the score ends`);

  for (const r of harmony.regions) {
    if (r.endTick <= r.startTick) problems.push(`Region ${r.key}: empty or reversed interval`);
    try {
      parseKey(r.key);
    } catch (e) {
      problems.push(`Region ${r.key}: ${(e as Error).message}`);
    }
  }
  const established = harmony.regions.filter((r) => r.kind === 'established');
  let covered = 0;
  for (const r of established) {
    if (r.startTick !== covered) problems.push(`Established key regions are not contiguous at ${fmt(score, r.startTick)}`);
    covered = r.endTick;
  }
  if (covered !== score.totalTicks) problems.push('Established key regions do not cover the whole score');
  return problems;
}
