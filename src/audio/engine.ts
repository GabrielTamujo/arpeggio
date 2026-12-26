import * as Tone from 'tone';
import { TempoMap, beatTicks, type LoopRange } from '../model/timeline';
import { PPQ, type Hand, type Score, type ScoreNote } from '../model/types';

const SAMPLE_NOTES = ['C', 'D#', 'F#', 'A'];
const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const VELOCITY: Record<Hand, number> = { right: 0.62, left: 0.52 };

const midiToName = (midi: number) => `${NOTE_NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`;
const ticks = (t: number) => `${Math.round(t)}i`;

function sampleUrls(): Record<string, string> {
  const urls: Record<string, string> = {};
  for (let octave = 2; octave <= 5; octave++) {
    for (const n of SAMPLE_NOTES) urls[`${n}${octave}`] = `${n.replace('#', 's')}${octave}.mp3`;
  }
  urls.C6 = 'C6.mp3';
  return urls;
}

interface Sounding {
  name: string;
  hand: Hand;
  endTime: number;
}

/**
 * The only module that talks to Tone.js. Tone's Transport (PPQ = 480) is the single
 * authoritative musical clock; visuals read its position on each animation frame.
 */
export class AudioEngine {
  private readonly transport = Tone.getTransport();
  private readonly sampler: Tone.Sampler;
  private readonly click: Tone.Synth;
  private notePart: Tone.Part<[string, ScoreNote]> | null = null;
  private beatPart: Tone.Part<[string, boolean]> | null = null;
  private tempoEventIds: number[] = [];
  private endEventId: number | null = null;
  private sounding: Sounding[] = [];
  private tempoMap: TempoMap | null = null;
  private score: Score | null = null;
  private hands: Record<Hand, boolean> = { left: true, right: true };
  private metronome = false;
  private loop: LoopRange | null = null;

  /** Called (on the UI thread) when playback reaches the end of the score without looping. */
  onEnded: (() => void) | null = null;
  readonly loaded: Promise<void>;

  constructor() {
    this.transport.PPQ = PPQ;
    this.sampler = new Tone.Sampler({
      urls: sampleUrls(),
      baseUrl: `${import.meta.env.BASE_URL}samples/salamander/`,
      release: 1.2,
    }).toDestination();
    this.click = new Tone.Synth({
      oscillator: { type: 'triangle' },
      envelope: { attack: 0.001, decay: 0.06, sustain: 0, release: 0.02 },
      volume: -8,
    }).toDestination();
    this.loaded = Tone.loaded();
    this.transport.on('loop', this.onLoop);
  }

  private readonly onLoop = (time: number) => {
    this.silence(time);
    if (this.loop && this.tempoMap) this.transport.bpm.setValueAtTime(this.tempoMap.bpmAt(this.loop.startTick), time);
  };

  /** Stops playback and releases everything this engine scheduled on the shared transport. */
  dispose(): void {
    this.transport.stop();
    this.transport.loop = false;
    this.transport.off('loop', this.onLoop);
    for (const id of this.tempoEventIds) this.transport.clear(id);
    if (this.endEventId !== null) this.transport.clear(this.endEventId);
    this.notePart?.dispose();
    this.beatPart?.dispose();
    this.sampler.dispose();
    this.click.dispose();
    this.onEnded = null;
  }

  setScore(score: Score): void {
    this.score = score;
    this.notePart?.dispose();
    this.beatPart?.dispose();

    this.notePart = new Tone.Part<[string, ScoreNote]>((time, note) => {
      if (!this.hands[note.hand]) return;
      const duration = Tone.Ticks(note.durationTicks).toSeconds();
      const name = midiToName(note.midiPitch);
      this.sampler.triggerAttackRelease(name, duration, time, VELOCITY[note.hand]);
      this.sounding.push({ name, hand: note.hand, endTime: time + duration });
    }, score.notes.map((n) => [ticks(n.startTick), n]));
    this.notePart.start(0);

    const beats: [string, boolean][] = [];
    for (const m of score.measures) {
      for (let t = 0; t < m.durationTicks; t += beatTicks(m)) beats.push([ticks(m.startTick + t), t === 0]);
    }
    this.beatPart = new Tone.Part<[string, boolean]>((time, downbeat) => {
      if (this.metronome) this.click.triggerAttackRelease(downbeat ? 'A5' : 'E5', 0.03, time, downbeat ? 0.9 : 0.6);
    }, beats);
    this.beatPart.start(0);

    if (this.endEventId !== null) this.transport.clear(this.endEventId);
    this.endEventId = this.transport.schedule((time) => {
      if (this.loop) return;
      Tone.getDraw().schedule(() => this.onEnded?.(), time);
    }, ticks(score.totalTicks));
  }

  /** Applies a tempo map: schedules its changes on the transport and sets the tempo at the playhead. */
  setTempo(map: TempoMap): void {
    this.tempoMap = map;
    for (const id of this.tempoEventIds) this.transport.clear(id);
    this.tempoEventIds = map.events.slice(1).map(({ tick, bpm }) =>
      this.transport.schedule((time) => this.transport.bpm.setValueAtTime(bpm, time), ticks(tick)),
    );
    this.transport.bpm.value = map.bpmAt(this.position);
  }

  setHands(hands: Record<Hand, boolean>): void {
    this.hands = hands;
    const now = Tone.now();
    for (const s of this.sounding) {
      if (!hands[s.hand] && s.endTime > now) this.sampler.triggerRelease(s.name, now);
    }
    this.sounding = this.sounding.filter((s) => hands[s.hand]);
  }

  setMetronome(on: boolean): void {
    this.metronome = on;
  }

  setLoop(loop: LoopRange | null): void {
    this.loop = loop;
    if (!loop) {
      this.transport.loop = false;
      return;
    }
    this.transport.setLoopPoints(ticks(loop.startTick), ticks(loop.endTick));
    this.transport.loop = true;
    const pos = this.position;
    if (pos < loop.startTick || pos >= loop.endTick) this.seek(loop.startTick);
  }

  async play(): Promise<void> {
    await Tone.start();
    await this.loaded;
    if (this.transport.state !== 'started') this.transport.start();
  }

  pause(): void {
    this.transport.pause();
    this.silence();
  }

  stop(): void {
    this.transport.stop();
    this.silence();
    this.seek(this.loop?.startTick ?? 0);
  }

  seek(tick: number): void {
    const total = this.score?.totalTicks ?? tick;
    const target = Math.max(0, Math.min(tick, total - 1));
    this.silence();
    Tone.getDraw().cancel();
    this.transport.ticks = target;
    if (this.tempoMap) this.transport.bpm.value = this.tempoMap.bpmAt(target);
  }

  get isPlaying(): boolean {
    return this.transport.state === 'started';
  }

  /** Transport position in ticks. */
  get position(): number {
    return this.transport.ticks;
  }

  /**
   * The musical position currently audible: the transport position at the audio
   * context's current time, minus the output latency reported by the browser.
   */
  get audiblePosition(): number {
    if (this.transport.state !== 'started') return this.transport.ticks;
    const ctx = Tone.getContext();
    const latency = (ctx.rawContext as AudioContext).outputLatency ?? 0;
    return Math.max(0, this.transport.getTicksAtTime(ctx.currentTime - latency));
  }

  get bpm(): number {
    return this.transport.bpm.value;
  }

  private silence(time?: number): void {
    this.sampler.releaseAll(time);
    this.sounding = [];
  }
}
