export type Mode = 'major' | 'minor';

export interface Key {
  tonic: string;
  mode: Mode;
}

const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const NATURAL_PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const ACCIDENTALS: Record<string, number> = { '': 0, '#': 1, '##': 2, b: -1, bb: -2 };
const SCALE_STEPS: Record<Mode, number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  // Harmonic minor: the raised seventh supplies V and vii°.
  minor: [0, 2, 3, 5, 7, 8, 11],
};
const TRIAD_ROMANS: Record<Mode, string[]> = {
  major: ['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°'],
  minor: ['i', 'ii°', 'III+', 'iv', 'V', 'VI', 'vii°'],
};

export function pitchClass(name: string): number {
  const m = /^([A-G])(#{1,2}|b{1,2})?$/.exec(name.trim());
  if (!m) throw new Error(`Invalid note name "${name}"`);
  return (NATURAL_PC[m[1]] + ACCIDENTALS[m[2] ?? ''] + 12) % 12;
}

export function parseKey(text: string): Key {
  const m = /^([A-G](?:#|b)?)\s+(major|minor)$/i.exec(text.trim());
  if (!m) throw new Error(`Invalid key "${text}" (expected e.g. "C major")`);
  return { tonic: m[1], mode: m[2].toLowerCase() as Mode };
}

/** Correctly spelled scale degrees (harmonic minor for minor keys). */
export function scaleNotes(key: Key): string[] {
  const tonicLetter = LETTERS.indexOf(key.tonic[0]);
  const tonicPc = pitchClass(key.tonic);
  return SCALE_STEPS[key.mode].map((step, i) => {
    const letter = LETTERS[(tonicLetter + i) % 7];
    let diff = (tonicPc + step - NATURAL_PC[letter] + 12) % 12;
    if (diff > 6) diff -= 12;
    const accidental = Object.entries(ACCIDENTALS).find(([, v]) => v === diff)?.[0] ?? '';
    return letter + accidental;
  });
}

export interface FieldChord {
  degree: number;
  roman: string;
  root: string;
  tones: string[];
  symbol: string;
}

/** The diatonic triads of a key, used for the harmonic-field display. */
export function harmonicField(key: Key): FieldChord[] {
  const notes = scaleNotes(key);
  return notes.map((root, i) => {
    const tones = [0, 2, 4].map((o) => notes[(i + o) % 7]);
    const roman = TRIAD_ROMANS[key.mode][i];
    const quality = roman.endsWith('°') ? '°' : roman.endsWith('+') ? '+' : roman === roman.toLowerCase() ? 'm' : '';
    return { degree: i + 1, roman, root, tones, symbol: root + quality };
  });
}

const ROMAN_DEGREES = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

/**
 * Scale degree of a chord's root when the chord belongs to the key's diatonic field
 * (every chord tone in the scale and not an applied chord), otherwise null.
 */
export function diatonicDegree(romanNumeral: string, chordTones: string[], key: Key): number | null {
  if (romanNumeral.includes('/')) return null;
  const roman = /^(VII|VI|IV|V|III|II|I)/i.exec(romanNumeral)?.[1];
  if (!roman) return null;
  const scale = new Set(scaleNotes(key).map(pitchClass));
  if (key.mode === 'minor') scale.add((pitchClass(key.tonic) + 10) % 12); // natural 7th
  if (!chordTones.every((t) => scale.has(pitchClass(t)))) return null;
  return ROMAN_DEGREES.indexOf(roman.toUpperCase()) + 1;
}
