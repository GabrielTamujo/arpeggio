import { describe, expect, it } from 'vitest';
import { parseMusicXml, pitchToMidi } from '../src/model/parseMusicXml';
import { PPQ } from '../src/model/types';
import { readProjectFile as read } from './helpers';

const SIXTEENTH = PPQ / 4;

describe('pitchToMidi', () => {
  it('maps steps, alterations and octaves', () => {
    expect(pitchToMidi('C', 0, 4)).toBe(60);
    expect(pitchToMidi('F', 1, 4)).toBe(66);
    expect(pitchToMidi('B', -1, 3)).toBe(58);
    expect(pitchToMidi('C', 0, 2)).toBe(36);
  });
});

describe('parseMusicXml — measures 1–4 fixture', () => {
  const score = parseMusicXml(read('tests/fixtures/bwv846-m1-4.musicxml'));

  it('reads four 4/4 measures at PPQ resolution', () => {
    expect(score.measures).toHaveLength(4);
    expect(score.measures.map((m) => m.startTick)).toEqual([0, 4, 8, 12].map((q) => q * PPQ));
    expect(score.totalTicks).toBe(16 * PPQ);
  });

  it('keeps the leading eighth rest as a gap in the right hand', () => {
    const rh = score.notes.filter((n) => n.hand === 'right' && n.measureIndex === 0);
    expect(rh).toHaveLength(12);
    expect(rh[0]).toMatchObject({ midiPitch: 67, startTick: 2 * SIXTEENTH, durationTicks: SIXTEENTH });
    // Second half-measure group starts after another eighth rest, at beat 3 + eighth.
    expect(rh[6].startTick).toBe(2 * PPQ + 2 * SIXTEENTH);
  });

  it('merges the tied left-hand E4 into one sounding note', () => {
    const e4 = score.notes.filter((n) => n.midiPitch === 64 && n.measureIndex === 0);
    expect(e4).toHaveLength(2);
    expect(e4[0]).toMatchObject({ startTick: SIXTEENTH, durationTicks: 7 * SIXTEENTH, tiedSegments: 2, hand: 'left' });
  });

  it('keeps simultaneous notes from separate voices on the same staff', () => {
    const atZero = score.notes.filter((n) => n.startTick === 0);
    expect(atZero.map((n) => n.midiPitch)).toEqual([60]);
    const c4 = score.notes.filter((n) => n.midiPitch === 60 && n.measureIndex === 0);
    expect(c4.map((n) => [n.startTick, n.durationTicks, n.voice])).toEqual([
      [0, 2 * PPQ, '5'],
      [2 * PPQ, 2 * PPQ, '5'],
    ]);
    // The tied E4 (voice 6) sounds together with the C4 half note (voice 5).
    const sounding = score.notes.filter((n) => n.startTick <= PPQ && n.startTick + n.durationTicks > PPQ);
    expect(sounding.map((n) => n.midiPitch)).toEqual([60, 64, 76]); // C4, E4 (tied), E5 (RH 16th on beat 2)
  });

  it('assigns hands from staves', () => {
    expect(new Set(score.notes.filter((n) => n.staff === 1).map((n) => n.hand))).toEqual(new Set(['right']));
    expect(new Set(score.notes.filter((n) => n.staff === 2).map((n) => n.hand))).toEqual(new Set(['left']));
    const swapped = parseMusicXml(read('tests/fixtures/bwv846-m1-4.musicxml'), { handByStaff: { 1: 'left', 2: 'right' } });
    expect(swapped.notes.find((n) => n.staff === 1)?.hand).toBe('left');
  });

  it('counts 16 sounding notes per measure', () => {
    expect(score.notes).toHaveLength(64);
    expect(score.tempoEvents).toEqual([{ tick: 0, bpm: 72 }]);
  });
});

describe('parseMusicXml — full score', () => {
  const score = parseMusicXml(read('public/score/bwv846.musicxml'));

  it('has 35 measures including the restored measure 26', () => {
    expect(score.measures).toHaveLength(35);
    expect(score.measures.map((m) => m.number)).toEqual(Array.from({ length: 35 }, (_, i) => String(i + 1)));
    const m26 = new Set(score.notes.filter((n) => n.measureIndex === 25).map((n) => n.midiPitch));
    expect([...m26].sort((a, b) => a - b)).toEqual([43, 50, 55, 60, 65]); // G2 D3 G3 C4 F4
  });

  it('leaves no tie unmatched and every measure full', () => {
    expect(score.warnings.filter((w) => /tie|differs/.test(w))).toEqual([]);
    for (const n of score.notes) expect(n.durationTicks).toBeGreaterThan(0);
  });

  it('reads the editorial tempo marks', () => {
    expect(score.tempoEvents.map((e) => e.bpm)).toEqual([72, 66, 48, 30]);
    expect(score.tempoEvents.slice(1).every((e) => e.tick >= score.measures[33].startTick)).toBe(true);
  });
});

describe('parseMusicXml — edge cases', () => {
  const wrap = (measures: string) => `<?xml version="1.0"?><score-partwise><part-list><score-part id="P1"/></part-list>
    <part id="P1">${measures}</part></score-partwise>`;
  const attrs = '<attributes><divisions>2</divisions><time><beats>2</beats><beat-type>4</beat-type></time><staves>2</staves></attributes>';
  const note = (step: string, oct: number, dur: number, extra = '') =>
    `<note>${extra.includes('<chord/>') ? '<chord/>' : ''}<pitch><step>${step}</step><octave>${oct}</octave></pitch><duration>${dur}</duration>${extra.replace('<chord/>', '')}<voice>1</voice><staff>1</staff></note>`;

  it('handles chords, forward and ties across a barline', () => {
    const score = parseMusicXml(
      wrap(`<measure number="1">${attrs}<forward><duration>2</duration></forward>
        ${note('C', 4, 2, '<tie type="start"/>')}${note('E', 4, 2, '<chord/>')}</measure>
        <measure number="2">${note('C', 4, 4, '<tie type="stop"/>')}</measure>`),
    );
    expect(score.notes.map((n) => [n.midiPitch, n.startTick, n.durationTicks])).toEqual([
      [60, PPQ, 3 * PPQ],
      [64, PPQ, PPQ],
    ]);
  });

  it('reports unsupported features instead of dropping them silently', () => {
    const score = parseMusicXml(
      wrap(`<measure number="1">${attrs}<note><grace/><pitch><step>D</step><octave>4</octave></pitch><voice>1</voice></note>
        ${note('C', 4, 4)}<barline><repeat direction="backward"/></barline></measure>`),
    );
    expect(score.warnings).toEqual(expect.arrayContaining(['Grace notes are not played', 'Repeats and endings are not expanded']));
  });

  it('rejects divisions that do not divide the PPQ', () => {
    expect(() => parseMusicXml(wrap('<measure number="1"><attributes><divisions>7</divisions></attributes></measure>'))).toThrow(/divisions/);
  });
});
