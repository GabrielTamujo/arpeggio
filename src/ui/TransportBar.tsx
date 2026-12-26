import { useEffect, useRef, useState } from 'react';
import type { AudioEngine } from '../audio/engine';
import type { Score } from '../model/types';
import { MAX_BPM, MIN_BPM, useStudy, type HandSelection } from '../state/store';
import { usePlayhead, type PlayheadClock } from './playhead';

interface Props {
  score: Score;
  engine: AudioEngine;
  clock: PlayheadClock;
  onTogglePlay: () => void;
  onStop: () => void;
  onRestart: () => void;
  onSeekMeasure: (index: number) => void;
  onSeekTick: (tick: number) => void;
}

const HAND_OPTIONS: { value: HandSelection; label: string; title: string }[] = [
  { value: 'left', label: 'LH', title: 'Left hand only' },
  { value: 'both', label: 'Both', title: 'Both hands' },
  { value: 'right', label: 'RH', title: 'Right hand only' },
];

export function TransportBar({ score, engine, clock, onTogglePlay, onStop, onRestart, onSeekMeasure, onSeekTick }: Props) {
  const s = useStudy();
  const total = score.measures.length;
  const progressRef = useRef<HTMLDivElement>(null);
  const bpmRef = useRef<HTMLSpanElement>(null);
  const [goTo, setGoTo] = useState('');
  const [loopFrom, setLoopFrom] = useState('1');
  const [loopTo, setLoopTo] = useState('4');

  // High-frequency readouts are written to the DOM directly instead of re-rendering React.
  usePlayhead(clock, (tick) => {
    if (progressRef.current) progressRef.current.style.width = `${(100 * tick) / score.totalTicks}%`;
    if (bpmRef.current) bpmRef.current.textContent = String(Math.round(engine.bpm));
  });

  useEffect(() => {
    if (s.loop) {
      setLoopFrom(String(s.loop.from + 1));
      setLoopTo(String(s.loop.to + 1));
    }
  }, [s.loop]);

  const clampMeasure = (text: string) => {
    const n = Math.round(Number(text));
    return Number.isFinite(n) ? Math.min(total, Math.max(1, n)) - 1 : null;
  };

  const toggleLoop = () => {
    if (s.loop) return s.set({ loop: null, loopAnchor: null });
    const a = clampMeasure(loopFrom);
    const b = clampMeasure(loopTo);
    if (a !== null && b !== null) s.set({ loop: { from: Math.min(a, b), to: Math.max(a, b) }, loopAnchor: null });
  };

  const onProgressClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    onSeekTick(((e.clientX - rect.left) / rect.width) * score.totalTicks);
  };

  return (
    <header className="transport" role="toolbar" aria-label="Playback and study controls">
      <div className="group">
        <button className="primary" onClick={onTogglePlay} aria-label={s.playing ? 'Pause' : 'Play'} title="Play / pause (Space)">
          {s.playing ? '❚❚' : '▶'}
        </button>
        <button onClick={onStop} aria-label="Stop" title="Stop">■</button>
        <button onClick={onRestart} aria-label="Restart" title="Restart from the beginning or loop start (Home)">⟲</button>
      </div>

      <div className="group tempo">
        <label htmlFor="bpm" className="eyebrow">Tempo</label>
        <input
          id="bpm"
          type="range"
          min={MIN_BPM}
          max={MAX_BPM}
          value={s.baseBpm}
          onChange={(e) => s.set({ baseBpm: Number(e.target.value) })}
        />
        <span className="readout" title="Current tempo (quarter notes per minute)">
          <span ref={bpmRef}>{s.baseBpm}</span> BPM
        </span>
        <label className="check" title="Apply the edition's closing ritardando (relative to the chosen tempo)">
          <input type="checkbox" checked={s.followScoreTempo} onChange={(e) => s.set({ followScoreTempo: e.target.checked })} />
          rit.
        </label>
      </div>

      <div className="group">
        <button className={s.metronome ? 'toggle on' : 'toggle'} aria-pressed={s.metronome} onClick={() => s.set({ metronome: !s.metronome })}>
          Metronome
        </button>
        <div className="segmented" role="radiogroup" aria-label="Hands">
          {HAND_OPTIONS.map((o) => (
            <button
              key={o.value}
              role="radio"
              aria-checked={s.hands === o.value}
              className={`${s.hands === o.value ? 'on' : ''} hand-${o.value}`}
              title={o.title}
              onClick={() => s.set({ hands: o.value })}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>

      <form
        className="group"
        onSubmit={(e) => {
          e.preventDefault();
          const m = clampMeasure(goTo);
          if (m !== null) onSeekMeasure(m);
          setGoTo('');
        }}
      >
        <label htmlFor="goto" className="eyebrow">Go to m.</label>
        <input id="goto" className="num" inputMode="numeric" value={goTo} placeholder="#" onChange={(e) => setGoTo(e.target.value)} />
      </form>

      <div className="group">
        <span className="eyebrow">Loop m.</span>
        <input className="num" aria-label="Loop from measure" value={loopFrom} disabled={!!s.loop} onChange={(e) => setLoopFrom(e.target.value)} />
        <span className="muted">–</span>
        <input className="num" aria-label="Loop to measure" value={loopTo} disabled={!!s.loop} onChange={(e) => setLoopTo(e.target.value)} />
        <button className={s.loop ? 'toggle on' : 'toggle'} aria-pressed={!!s.loop} onClick={toggleLoop} title="Loop a range (or Shift-click two measures in the score)">
          {s.loop ? 'Looping' : 'Loop'}
        </button>
      </div>

      <div className="group position">
        <span className="readout">
          m. <strong>{s.currentMeasure + 1}</strong> / {total}
        </span>
        <div className="progress" onClick={onProgressClick} role="slider" aria-label="Playback position" aria-valuemin={1} aria-valuemax={total} aria-valuenow={s.currentMeasure + 1}>
          {s.loop && (
            <div
              className="progress-loop"
              style={{
                left: `${(100 * score.measures[s.loop.from].startTick) / score.totalTicks}%`,
                width: `${(100 * (score.measures[s.loop.to].startTick + score.measures[s.loop.to].durationTicks - score.measures[s.loop.from].startTick)) / score.totalTicks}%`,
              }}
            />
          )}
          <div className="progress-fill" ref={progressRef} />
        </div>
      </div>

      <div className="group views">
        <button className={s.showRoll ? 'toggle on' : 'toggle'} aria-pressed={s.showRoll} onClick={() => s.set({ showRoll: !s.showRoll })}>
          Piano roll
        </button>
        <button className={s.showHarmony ? 'toggle on' : 'toggle'} aria-pressed={s.showHarmony} onClick={() => s.set({ showHarmony: !s.showHarmony })}>
          Harmony
        </button>
      </div>
    </header>
  );
}
