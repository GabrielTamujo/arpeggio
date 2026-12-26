import { PPQ, type Hand, type Measure, type Score, type ScoreNote, type TempoEvent } from './types';

export interface ParseOptions {
  /** Staff → hand mapping. Staff and hand are not universally equivalent. */
  handByStaff?: Record<number, Hand>;
}

const STEP_SEMITONES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const DEFAULT_HANDS: Record<number, Hand> = { 1: 'right', 2: 'left' };

type Draft = Omit<ScoreNote, 'id'>;

const childText = (el: Element, tag: string) => el.getElementsByTagName(tag)[0]?.textContent?.trim();
const childNum = (el: Element, tag: string) => {
  const t = childText(el, tag);
  return t === undefined ? undefined : Number(t);
};
const directChildren = (el: Element, tag: string) =>
  Array.from(el.children).filter((c) => c.tagName === tag);

export function pitchToMidi(step: string, alter: number, octave: number): number {
  const base = STEP_SEMITONES[step];
  if (base === undefined) throw new Error(`Invalid pitch step "${step}"`);
  return (octave + 1) * 12 + base + alter;
}

/**
 * Normalizes a partwise MusicXML document into the app's score model.
 * Timing is derived only from <duration>, <backup>, <forward> and <chord/>,
 * independent of any renderer.
 */
export function parseMusicXml(xml: string, options: ParseOptions = {}): Score {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const parseError = doc.getElementsByTagName('parsererror')[0];
  if (parseError) throw new Error(`Malformed MusicXML: ${parseError.textContent}`);
  const root = doc.documentElement;
  if (root.tagName !== 'score-partwise') throw new Error(`Unsupported root <${root.tagName}>`);

  const warnings = new Set<string>();
  const handByStaff = { ...DEFAULT_HANDS, ...options.handByStaff };
  const parts = directChildren(root, 'part');
  if (parts.length === 0) throw new Error('Score has no parts');
  if (parts.length > 1) warnings.add(`Only the first of ${parts.length} parts is used`);

  const title =
    childText(root, 'work-title') ??
    childText(root, 'movement-title') ??
    root.querySelector('credit-words')?.textContent?.trim() ??
    'Untitled';

  const measures: Measure[] = [];
  const drafts: Draft[] = [];
  const tempoEvents: TempoEvent[] = [];
  // Open tie chains keyed by staff + pitch.
  const openTies = new Map<string, Draft>();

  let divisions = 1;
  let ticksPerDivision = PPQ;
  let beats = 4;
  let beatType = 4;
  let measureStart = 0;

  for (const measureEl of directChildren(parts[0], 'measure')) {
    const index = measures.length;
    const number = measureEl.getAttribute('number') ?? String(index + 1);
    let cursor = 0;
    let maxCursor = 0;
    let lastOnset = 0;
    const toTicks = (el: Element) => {
      const d = childNum(el, 'duration');
      if (d === undefined || !Number.isFinite(d)) throw new Error(`Missing <duration> in measure ${number}`);
      return d * ticksPerDivision;
    };

    for (const el of Array.from(measureEl.children)) {
      switch (el.tagName) {
        case 'attributes': {
          const div = childNum(el, 'divisions');
          if (div !== undefined) {
            if (PPQ % div !== 0) throw new Error(`divisions=${div} does not divide PPQ=${PPQ}`);
            divisions = div;
            ticksPerDivision = PPQ / divisions;
          }
          const time = el.getElementsByTagName('time')[0];
          if (time) {
            beats = childNum(time, 'beats') ?? beats;
            beatType = childNum(time, 'beat-type') ?? beatType;
          }
          break;
        }
        case 'backup':
          cursor -= toTicks(el);
          if (cursor < 0) throw new Error(`<backup> before measure start in measure ${number}`);
          break;
        case 'forward':
          cursor += toTicks(el);
          break;
        case 'direction':
        case 'sound': {
          const sounds = el.tagName === 'sound' ? [el] : Array.from(el.getElementsByTagName('sound'));
          for (const s of sounds) {
            const tempo = s.getAttribute('tempo');
            if (tempo) tempoEvents.push({ tick: measureStart + cursor, bpm: Number(tempo) });
          }
          if (el.getElementsByTagName('pedal').length) warnings.add('Pedal markings are ignored');
          if (el.getElementsByTagName('dynamics').length) warnings.add('Dynamics are ignored (constant velocity)');
          break;
        }
        case 'barline':
          if (el.getElementsByTagName('repeat').length || el.getElementsByTagName('ending').length) {
            warnings.add('Repeats and endings are not expanded');
          }
          break;
        case 'note': {
          if (el.getElementsByTagName('grace').length) {
            warnings.add('Grace notes are not played');
            break;
          }
          if (el.getElementsByTagName('cue').length) break;
          const isChord = el.getElementsByTagName('chord').length > 0;
          const duration = toTicks(el);
          const start = isChord ? lastOnset : cursor;
          if (!isChord) {
            lastOnset = cursor;
            cursor += duration;
            maxCursor = Math.max(maxCursor, cursor);
          }
          const pitch = el.getElementsByTagName('pitch')[0];
          if (!pitch) {
            if (el.getElementsByTagName('unpitched').length) warnings.add('Unpitched notes are ignored');
            break; // rest
          }
          const midiPitch = pitchToMidi(
            childText(pitch, 'step') ?? '',
            childNum(pitch, 'alter') ?? 0,
            childNum(pitch, 'octave') ?? 4,
          );
          const staff = childNum(el, 'staff') ?? 1;
          const hand = handByStaff[staff];
          if (!hand) throw new Error(`No hand assigned to staff ${staff}`);
          const tieTypes = directChildren(el, 'tie').map((t) => t.getAttribute('type'));
          const absStart = measureStart + start;
          const key = `${staff}:${midiPitch}`;

          if (tieTypes.includes('stop')) {
            const open = openTies.get(key);
            if (open && open.startTick + open.durationTicks === absStart) {
              open.durationTicks += duration;
              open.tiedSegments += 1;
              if (!tieTypes.includes('start')) openTies.delete(key);
              break;
            }
            warnings.add(`Unmatched tie stop (measure ${number}); note played as struck`);
          }
          const draft: Draft = {
            midiPitch,
            startTick: absStart,
            durationTicks: duration,
            measureIndex: index,
            staff,
            voice: childText(el, 'voice') ?? '1',
            hand,
            tiedSegments: 1,
          };
          drafts.push(draft);
          if (tieTypes.includes('start')) openTies.set(key, draft);
          break;
        }
      }
    }

    const nominal = (beats * 4 * PPQ) / beatType;
    if (maxCursor !== nominal) {
      warnings.add(`Measure ${number} content (${maxCursor} ticks) differs from its time signature (${nominal})`);
    }
    const durationTicks = Math.max(maxCursor, nominal);
    measures.push({ index, number, startTick: measureStart, durationTicks, beats, beatType });
    measureStart += durationTicks;
  }

  if (openTies.size) warnings.add(`${openTies.size} tie(s) never stopped`);

  drafts.sort((a, b) => a.startTick - b.startTick || a.midiPitch - b.midiPitch);
  const notes = drafts.map((d, i) => ({ id: `n${i}`, ...d }));
  if (tempoEvents.length === 0 || tempoEvents[0].tick > 0) tempoEvents.unshift({ tick: 0, bpm: 72 });

  return {
    title,
    notes,
    measures,
    tempoEvents: dedupeTempo(tempoEvents),
    totalTicks: measureStart,
    warnings: [...warnings],
  };
}

/** Keeps the last tempo mark per tick, sorted by tick. */
function dedupeTempo(events: TempoEvent[]): TempoEvent[] {
  const byTick = new Map<number, number>();
  for (const e of events) byTick.set(e.tick, e.bpm);
  return [...byTick].sort((a, b) => a[0] - b[0]).map(([tick, bpm]) => ({ tick, bpm }));
}
