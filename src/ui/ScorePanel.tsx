import { OpenSheetMusicDisplay } from 'opensheetmusicdisplay';
import { useEffect, useRef, useState } from 'react';
import { upperBound } from '../model/timeline';
import { PPQ, type Score } from '../model/types';
import { handMask, useStudy } from '../state/store';
import { usePlayhead, type PlayheadClock } from './playhead';

interface Props {
  xml: string;
  score: Score;
  clock: PlayheadClock;
  onSeekMeasure: (index: number) => void;
  onLoopClick: (index: number) => void;
}

interface MeasureBox {
  left: number;
  width: number;
}

/** OSMD integration: engraving, cursor sync, measure hit-testing and hand dimming. */
export function ScorePanel({ xml, score, clock, onSeekMeasure, onLoopClick }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const osmdRef = useRef<OpenSheetMusicDisplay | null>(null);
  const stepsRef = useRef<number[]>([]);
  const stepRef = useRef(0);
  const [boxes, setBoxes] = useState<MeasureBox[]>([]);
  const [error, setError] = useState<string | null>(null);
  const hands = useStudy((s) => s.hands);
  const loop = useStudy((s) => s.loop);
  const loopAnchor = useStudy((s) => s.loopAnchor);
  const currentMeasure = useStudy((s) => s.currentMeasure);

  useEffect(() => {
    const host = hostRef.current!;
    const osmd = new OpenSheetMusicDisplay(host, {
      backend: 'svg',
      autoResize: false,
      drawTitle: false,
      drawSubtitle: false,
      drawComposer: false,
      drawCredits: false,
      drawPartNames: false,
      drawMeasureNumbers: true,
      renderSingleHorizontalStaffline: true,
      // Scrolling is done here (horizontal only); OSMD's followCursor also scrolls vertically.
      followCursor: false,
      cursorsOptions: [{ type: 0, color: '#d9822b', alpha: 0.45, follow: false }],
    });
    osmdRef.current = osmd;
    let cancelled = false;
    osmd
      .load(xml)
      .then(() => {
        if (cancelled) return;
        osmd.Zoom = 1;
        osmd.render();
        // Fit the single horizontal system to the height of the score band.
        const svgHeight = host.querySelector('svg')?.getBoundingClientRect().height ?? 0;
        const available = (scrollRef.current?.clientHeight ?? 0) - 16;
        if (svgHeight > 0 && available > 0) {
          osmd.Zoom = Math.max(0.3, Math.min(1.2, available / svgHeight));
          osmd.render();
        }
        stepsRef.current = cursorSteps(osmd);
        checkOnsets(stepsRef.current, score);
        osmd.cursor.show();
        stepRef.current = 0;
        setBoxes(measureBoxes(osmd));
      })
      .catch((e: Error) => {
        if (e.name !== 'AbortError') setError(e.message);
      });
    return () => {
      cancelled = true;
      osmd.clear();
      osmdRef.current = null;
    };
  }, [xml, score]);

  usePlayhead(clock, (tick) => {
    const osmd = osmdRef.current;
    const steps = stepsRef.current;
    if (!osmd || steps.length === 0) return;
    const target = Math.max(0, upperBound(steps, tick, (s) => s) - 1);
    if (target === stepRef.current) return;
    if (target < stepRef.current) {
      osmd.cursor.reset();
      stepRef.current = 0;
    }
    while (stepRef.current < target) {
      osmd.cursor.next();
      stepRef.current++;
    }
    followCursor(scrollRef.current, osmd.cursor.cursorElement);
  });

  // Dim the staff of the hand that is not selected.
  useEffect(() => {
    const osmd = osmdRef.current;
    if (!osmd || boxes.length === 0) return;
    const mask = handMask(hands);
    for (const row of osmd.GraphicSheet.MeasureList) {
      row.forEach((measure, staffIndex) => {
        const el = measure?.getSVGGElement();
        if (el) el.style.opacity = mask[staffIndex === 0 ? 'right' : 'left'] ? '1' : '0.25';
      });
    }
  }, [hands, boxes]);

  const hitMeasure = (clientX: number): number | null => {
    const rect = hostRef.current!.getBoundingClientRect();
    const x = clientX - rect.left;
    const i = boxes.findIndex((b) => x >= b.left && x < b.left + b.width);
    return i >= 0 ? i : null;
  };

  const onClick = (e: React.MouseEvent) => {
    const i = hitMeasure(e.clientX);
    if (i === null) return;
    if (e.shiftKey) onLoopClick(i);
    else onSeekMeasure(i);
  };

  const box = (i: number) => boxes[i];
  const loopBox =
    loop && box(loop.from) && box(loop.to)
      ? { left: box(loop.from).left, width: box(loop.to).left + box(loop.to).width - box(loop.from).left }
      : null;

  return (
    <section className="score-panel" aria-label="Sheet music">
      {error && <p className="error">Could not render the score: {error}</p>}
      <div className="score-scroll" ref={scrollRef}>
        <div className="score-canvas" onClick={onClick} title="Click a measure to jump there · Shift-click two measures to loop">
          {loopBox && <div className="score-loop" style={loopBox} />}
          {loopAnchor !== null && box(loopAnchor) && <div className="score-anchor" style={box(loopAnchor)} />}
          {box(currentMeasure) && <div className="score-current" style={box(currentMeasure)} />}
          <div ref={hostRef} className="score-host" />
        </div>
      </div>
    </section>
  );
}

/** Keeps the cursor in the left third of the score band. */
function followCursor(scroller: HTMLElement | null, cursor: HTMLElement | undefined): void {
  if (!scroller || !cursor) return;
  const x = cursor.offsetLeft;
  const target = x - scroller.clientWidth * 0.33;
  const visible = x > scroller.scrollLeft + 40 && x < scroller.scrollLeft + scroller.clientWidth * 0.75;
  if (!visible) scroller.scrollTo({ left: Math.max(0, target), behavior: Math.abs(scroller.scrollLeft - target) > scroller.clientWidth ? 'auto' : 'smooth' });
}

/** Ticks of every cursor position, from OSMD's iterator (timestamps are in whole notes). */
function cursorSteps(osmd: OpenSheetMusicDisplay): number[] {
  const steps: number[] = [];
  const cursor = osmd.cursor;
  cursor.reset();
  while (!cursor.Iterator.EndReached) {
    steps.push(Math.round(cursor.Iterator.currentTimeStamp.RealValue * 4 * PPQ));
    cursor.next();
  }
  cursor.reset();
  return steps;
}

/** The renderer and the score model must agree on every note onset. */
function checkOnsets(steps: number[], score: Score): void {
  const set = new Set(steps);
  const missing = [...new Set(score.notes.map((n) => n.startTick))].filter((t) => !set.has(t));
  if (missing.length) console.warn(`Score cursor lacks ${missing.length} note onsets, e.g. tick ${missing[0]}`);
}

function measureBoxes(osmd: OpenSheetMusicDisplay): MeasureBox[] {
  const unit = 10 * osmd.Zoom;
  return osmd.GraphicSheet.MeasureList.map((row) => {
    const ps = row[0].PositionAndShape;
    return { left: (ps.AbsolutePosition.x + ps.BorderLeft) * unit, width: (ps.BorderRight - ps.BorderLeft) * unit };
  });
}
