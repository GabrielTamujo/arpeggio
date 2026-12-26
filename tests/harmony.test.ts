import { describe, expect, it } from 'vitest';
import harmonyFile from '../src/data/bwv846.harmony.json';
import { diatonicDegree, harmonicField, parseKey, pitchClass, scaleNotes } from '../src/harmony/keys';
import { loadHarmony, validateHarmony } from '../src/harmony/loadHarmony';
import { inRange, regionsAt, segmentAt } from '../src/harmony/query';
import type { HarmonyFile } from '../src/harmony/types';
import { parseMusicXml } from '../src/model/parseMusicXml';
import { PPQ } from '../src/model/types';
import { readProjectFile } from './helpers';

const score = parseMusicXml(readProjectFile('public/score/bwv846.musicxml'));
const file = harmonyFile as HarmonyFile;
const harmony = loadHarmony(file, score);
const bar = (n: number) => score.measures[n - 1].startTick;

describe('keys', () => {
  it('spells scales correctly', () => {
    expect(scaleNotes(parseKey('G major'))).toEqual(['G', 'A', 'B', 'C', 'D', 'E', 'F#']);
    expect(scaleNotes(parseKey('D minor'))).toEqual(['D', 'E', 'F', 'G', 'A', 'Bb', 'C#']);
    expect(scaleNotes(parseKey('Eb major'))).toEqual(['Eb', 'F', 'G', 'Ab', 'Bb', 'C', 'D']);
  });

  it('builds the diatonic harmonic field', () => {
    expect(harmonicField(parseKey('C major')).map((c) => c.symbol)).toEqual(['C', 'Dm', 'Em', 'F', 'G', 'Am', 'B°']);
    expect(harmonicField(parseKey('A minor')).map((c) => c.roman)).toEqual(['i', 'ii°', 'III+', 'iv', 'V', 'VI', 'vii°']);
  });

  it('identifies diatonic degrees and rejects applied or borrowed chords', () => {
    const c = parseKey('C major');
    expect(diatonicDegree('ii⁴₂', ['D', 'F', 'A', 'C'], c)).toBe(2);
    expect(diatonicDegree('V⁷/IV', ['C', 'E', 'G', 'Bb'], c)).toBeNull();
    expect(diatonicDegree('vii°⁴₃', ['B', 'D', 'F', 'Ab'], c)).toBeNull();
    expect(pitchClass('Cb')).toBe(11);
  });
});

describe('BWV 846 curated harmony', () => {
  it('is consistent with the score (coverage, bounds, pitch content)', () => {
    expect(validateHarmony(harmony, score)).toEqual([]);
  });

  it('annotates all 35 measures', () => {
    expect(harmony.segments).toHaveLength(35);
    expect(harmony.segments.at(-1)?.endTick).toBe(score.totalTicks);
  });

  it('looks up segments at boundaries', () => {
    expect(segmentAt(harmony.segments, 0)?.chordSymbol).toBe('C');
    expect(segmentAt(harmony.segments, bar(2) - 1)?.chordSymbol).toBe('C');
    expect(segmentAt(harmony.segments, bar(2))?.chordSymbol).toBe('Dm7/C');
    expect(segmentAt(harmony.segments, bar(26) + PPQ)?.romanNumeral).toBe('V⁷sus4');
    expect(segmentAt(harmony.segments, score.totalTicks)).toBeUndefined();
    expect(inRange(harmony.segments, bar(3), bar(5)).map((s) => s.chordSymbol)).toEqual(['G7/B', 'C']);
  });

  it('distinguishes established keys from tonicizations', () => {
    expect(regionsAt(harmony.regions, bar(8)).established?.key).toBe('G major');
    expect(regionsAt(harmony.regions, bar(12))).toMatchObject({
      established: { key: 'C major' },
      tonicization: { key: 'D minor' },
    });
    expect(regionsAt(harmony.regions, bar(15)).tonicization).toBeUndefined();
  });

  it('reports problems in faulty annotations', () => {
    const broken: HarmonyFile = {
      ...file,
      segments: [
        { ...file.segments[0], chordTones: ['C', 'E'] },
        { ...file.segments[2], start: { measure: 3 } },
      ],
    };
    const problems = validateHarmony(loadHarmony(broken, score), score);
    expect(problems).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/pitch class 7 is not listed/),
        expect.stringMatching(/gap/),
        expect.stringMatching(/before the score ends/),
      ]),
    );
  });
});
