import { useCallback, useEffect, useState } from 'react';
import { AudioEngine } from '../audio/engine';
import harmonyFile from '../data/bwv846.harmony.json';
import { loadHarmony, validateHarmony } from '../harmony/loadHarmony';
import type { Harmony, HarmonyFile } from '../harmony/types';
import { parseMusicXml } from '../model/parseMusicXml';
import { TempoMap, measureAtTick, measureRange } from '../model/timeline';
import type { Score } from '../model/types';
import { handMask, useStudy } from '../state/store';
import { ContextPanel } from './ContextPanel';
import { PlayheadClock } from './playhead';
import { RollCanvas } from './RollCanvas';
import { ScorePanel } from './ScorePanel';
import { TransportBar } from './TransportBar';

const SCORE_URL = `${import.meta.env.BASE_URL}score/bwv846.musicxml`;

interface Loaded {
  xml: string;
  score: Score;
  harmony: Harmony;
  problems: string[];
}

export function App() {
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(SCORE_URL)
      .then((r) => {
        if (!r.ok) throw new Error(`${r.status} ${r.statusText}`);
        return r.text();
      })
      .then((xml) => {
        const score = parseMusicXml(xml);
        const harmony = loadHarmony(harmonyFile as HarmonyFile, score);
        const problems = validateHarmony(harmony, score);
        if (score.warnings.length) console.info('Score features not represented:', score.warnings);
        if (problems.length) console.warn('Harmony annotation problems:', problems);
        setData({ xml, score, harmony, problems });
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  if (error) return <div className="splash error">Could not load the score: {error}</div>;
  if (!data) return <div className="splash">Loading score…</div>;
  return <StudioLoader {...data} />;
}

/** Owns the audio engine and playhead clock for the lifetime of the mounted studio. */
function useEngine() {
  const [pair, setPair] = useState<{ engine: AudioEngine; clock: PlayheadClock } | null>(null);
  useEffect(() => {
    const engine = new AudioEngine();
    const clock = new PlayheadClock(() => engine.audiblePosition);
    clock.start();
    setPair({ engine, clock });
    return () => {
      clock.stop();
      engine.dispose();
    };
  }, []);
  return pair;
}

function StudioLoader(props: Loaded) {
  const pair = useEngine();
  return pair ? <Studio {...props} {...pair} /> : null;
}

function Studio({ xml, score, harmony, problems, engine, clock }: Loaded & { engine: AudioEngine; clock: PlayheadClock }) {
  const { baseBpm, followScoreTempo, hands, metronome, loop, showRoll, showHarmony, set } = useStudy();
  const [samplesReady, setSamplesReady] = useState(false);

  useEffect(() => {
    engine.loaded.then(() => setSamplesReady(true));
    engine.setScore(score);
    engine.onEnded = () => {
      engine.stop();
      set({ playing: false });
    };
    const unsubscribe = clock.subscribe((tick) => {
      const index = measureAtTick(score.measures, tick).index;
      if (index !== useStudy.getState().currentMeasure) set({ currentMeasure: index });
    });
    return unsubscribe;
  }, [engine, clock, score, set]);

  useEffect(() => engine.setTempo(new TempoMap(score.tempoEvents, { baseBpm, followScoreTempo })), [engine, score, baseBpm, followScoreTempo]);
  useEffect(() => engine.setHands(handMask(hands)), [engine, hands]);
  useEffect(() => engine.setMetronome(metronome), [engine, metronome]);
  useEffect(() => engine.setLoop(loop ? measureRange(score.measures, loop.from, loop.to) : null), [engine, score, loop]);

  const togglePlay = useCallback(async () => {
    if (engine.isPlaying) {
      engine.pause();
      set({ playing: false });
    } else {
      set({ playing: true });
      await engine.play();
    }
  }, [engine, set]);

  const stop = useCallback(() => {
    engine.stop();
    set({ playing: false });
  }, [engine, set]);

  const seekTick = useCallback(
    (tick: number) => {
      const { loop } = useStudy.getState();
      if (loop) {
        const range = measureRange(score.measures, loop.from, loop.to);
        if (tick < range.startTick || tick >= range.endTick) set({ loop: null });
      }
      engine.seek(tick);
    },
    [engine, score, set],
  );

  const seekMeasure = useCallback((index: number) => seekTick(score.measures[index].startTick), [score, seekTick]);

  const restart = useCallback(async () => {
    const { loop } = useStudy.getState();
    engine.seek(loop ? score.measures[loop.from].startTick : 0);
    set({ playing: true });
    await engine.play();
  }, [engine, score, set]);

  /** Shift-click in the score: the first click sets the loop start, the second its end. */
  const loopClick = useCallback(
    (index: number) => {
      const { loopAnchor } = useStudy.getState();
      if (loopAnchor === null) set({ loopAnchor: index, loop: null });
      else set({ loop: { from: Math.min(loopAnchor, index), to: Math.max(loopAnchor, index) }, loopAnchor: null });
    },
    [set],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      const current = useStudy.getState().currentMeasure;
      if (e.code === 'Space') {
        e.preventDefault();
        void togglePlay();
      } else if (e.code === 'Home') {
        void restart();
      } else if (e.code === 'ArrowLeft') {
        seekMeasure(Math.max(0, current - 1));
      } else if (e.code === 'ArrowRight') {
        seekMeasure(Math.min(score.measures.length - 1, current + 1));
      } else if (e.code === 'Escape') {
        set({ loop: null, loopAnchor: null });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [togglePlay, restart, seekMeasure, score, set]);

  const lowerVisible = showRoll || showHarmony;

  return (
    <div className={`studio ${lowerVisible ? '' : 'score-only'}`}>
      <TransportBar
        score={score}
        engine={engine}
        clock={clock}
        onTogglePlay={togglePlay}
        onStop={stop}
        onRestart={restart}
        onSeekMeasure={seekMeasure}
        onSeekTick={seekTick}
      />
      <ScorePanel xml={xml} score={score} clock={clock} onSeekMeasure={seekMeasure} onLoopClick={loopClick} />
      {lowerVisible && (
        <main className={`lower ${showRoll ? '' : 'no-roll'}`}>
          <RollCanvas score={score} harmony={harmony} clock={clock} onSeekTick={seekTick} />
          {showHarmony && <ContextPanel score={score} harmony={harmony} clock={clock} />}
        </main>
      )}
      <footer className="status">
        <span>J. S. Bach · Prelude in C major, BWV 846</span>
        {!samplesReady && <span>Loading piano samples…</span>}
        {problems.length > 0 && <span className="warn">{problems.length} harmony annotation problem(s), see console</span>}
        <span className="muted">Space play/pause · ←/→ measure · Home restart · Shift-click two measures to loop · Esc clears loop</span>
      </footer>
    </div>
  );
}
