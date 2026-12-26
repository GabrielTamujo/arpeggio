import { useCallback, useEffect, useState } from 'react';
import { AudioEngine } from '../audio/engine';
import { findPiece, type Piece } from '../data/library';
import { loadHarmony, validateHarmony } from '../harmony/loadHarmony';
import type { Harmony } from '../harmony/types';
import { parseMusicXml } from '../model/parseMusicXml';
import { TempoMap, measureAtTick, measureRange } from '../model/timeline';
import type { Score } from '../model/types';
import { handMask, useStudy } from '../state/store';
import { AppHeader } from './AppHeader';
import { ContextPanel } from './ContextPanel';
import { LibraryPage } from './LibraryPage';
import { PlayheadClock } from './playhead';
import { RollCanvas } from './RollCanvas';
import { LIBRARY_HREF, useRoute } from './router';
import { ScorePanel } from './ScorePanel';
import { TransportBar } from './TransportBar';

const NO_HARMONY: Harmony = { reviewStatus: 'draft', segments: [], regions: [] };

interface Loaded {
  piece: Piece;
  xml: string;
  score: Score;
  harmony: Harmony;
  problems: string[];
}

export function App() {
  const route = useRoute();
  if (route.page === 'library') return <LibraryPage />;
  const piece = findPiece(route.id);
  if (!piece) {
    return (
      <PageShell>
        <div className="splash">
          <p>
            No piece called “{route.id}” in the library. <a href={LIBRARY_HREF}>Back to the library</a>
          </p>
        </div>
      </PageShell>
    );
  }
  return <StudioPage key={piece.id} piece={piece} />;
}

function PageShell({ piece, children }: { piece?: Piece; children: React.ReactNode }) {
  return (
    <div className="page">
      <AppHeader>
        <a href={LIBRARY_HREF}>← Library</a>
        {piece && (
          <span className="muted">
            {piece.composer} · {piece.title}, {piece.catalog}
          </span>
        )}
      </AppHeader>
      {children}
    </div>
  );
}

function StudioPage({ piece }: { piece: Piece }) {
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(piece.scoreUrl)
      .then((r) => {
        if (!r.ok) throw new Error(`${r.status} ${r.statusText}`);
        return r.text();
      })
      .then((xml) => {
        if (cancelled) return;
        const score = parseMusicXml(xml);
        const harmony = piece.harmony ? loadHarmony(piece.harmony, score) : NO_HARMONY;
        const problems = piece.harmony ? validateHarmony(harmony, score) : [];
        if (score.warnings.length) console.info('Score features not represented:', score.warnings);
        if (problems.length) console.warn('Harmony annotation problems:', problems);
        if (!piece.harmony) useStudy.getState().set({ showHarmony: false });
        setData({ piece, xml, score, harmony, problems });
      })
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
      // Leave the shared study state clean for the next piece opened.
      useStudy.getState().set({ playing: false, loop: null, loopAnchor: null, currentMeasure: 0 });
    };
  }, [piece]);

  return (
    <PageShell piece={piece}>
      {error ? (
        <div className="splash error">Could not load the score: {error}</div>
      ) : data ? (
        <StudioLoader {...data} />
      ) : (
        <div className="splash">Loading score…</div>
      )}
    </PageShell>
  );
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

function Studio({ piece, xml, score, harmony, problems, engine, clock }: Loaded & { engine: AudioEngine; clock: PlayheadClock }) {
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
        <span>
          {piece.composer} · {piece.title}, {piece.catalog}
        </span>
        {!samplesReady && <span>Loading piano samples…</span>}
        {problems.length > 0 && <span className="warn">{problems.length} harmony annotation problem(s), see console</span>}
        <span className="muted">Space play/pause · ←/→ measure · Home restart · Shift-click two measures to loop · Esc clears loop</span>
      </footer>
    </div>
  );
}
