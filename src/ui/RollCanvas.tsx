import { useEffect, useRef } from 'react';
import { inRange, segmentAt } from '../harmony/query';
import type { Harmony, HarmonySegment } from '../harmony/types';
import { beatTicks, upperBound } from '../model/timeline';
import type { Hand, Score } from '../model/types';
import { handMask, useStudy } from '../state/store';
import { usePlayhead, type PlayheadClock } from './playhead';

const LOW = 36; // C2
const HIGH = 84; // C6
const KEYBOARD_HEIGHT = 104;
const REGION_LANE = 40;
const CHORD_LANE = 150;
const PX_PER_TICK = 0.12;

const isBlack = (midi: number) => [1, 3, 6, 8, 10].includes(midi % 12);

/** Colors are read from CSS custom properties so the canvas follows the page theme. */
function palette(el: Element) {
  const css = getComputedStyle(el);
  const v = (name: string) => css.getPropertyValue(name).trim();
  return {
    bg: v('--roll-bg'),
    grid: v('--roll-grid'),
    gridStrong: v('--roll-grid-strong'),
    text: v('--text'),
    muted: v('--text-muted'),
    line: v('--accent'),
    hand: { left: v('--lh'), right: v('--rh') } as Record<Hand, string>,
    fn: {
      tonic: v('--fn-tonic'),
      predominant: v('--fn-predominant'),
      dominant: v('--fn-dominant'),
      other: v('--fn-other'),
    } as Record<string, string>,
    lane: v('--lane-bg'),
    laneActive: v('--lane-active'),
  };
}

interface KeyGeom {
  x: number;
  w: number;
  black: boolean;
}

function keyboardGeometry(x0: number, width: number): Map<number, KeyGeom> {
  const whites = [];
  for (let m = LOW; m <= HIGH; m++) if (!isBlack(m)) whites.push(m);
  const ww = width / whites.length;
  const keys = new Map<number, KeyGeom>();
  whites.forEach((m, i) => keys.set(m, { x: x0 + i * ww, w: ww, black: false }));
  for (let m = LOW; m <= HIGH; m++) {
    if (!isBlack(m)) continue;
    const left = keys.get(m - 1)!;
    keys.set(m, { x: left.x + ww * 0.68, w: ww * 0.64, black: true });
  }
  return keys;
}

interface Props {
  score: Score;
  harmony: Harmony;
  clock: PlayheadClock;
  onSeekTick: (tick: number) => void;
}

/**
 * Harmony lanes, falling notes and keyboard on one canvas, all positioned by the same
 * tick → y mapping so chord blocks and notes share one vertical time scale.
 */
export function RollCanvas({ score, harmony, clock, onSeekTick }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sizeRef = useRef({ w: 0, h: 0 });
  const paletteRef = useRef<ReturnType<typeof palette> | null>(null);
  const showRoll = useStudy((s) => s.showRoll);
  const showHarmony = useStudy((s) => s.showHarmony);
  const hands = useStudy((s) => s.hands);
  const optsRef = useRef({ showRoll, showHarmony, mask: handMask(hands) });
  optsRef.current = { showRoll, showHarmony, mask: handMask(hands) };
  const maxDuration = useRef(Math.max(...score.notes.map((n) => n.durationTicks)));

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      sizeRef.current = { w: width, h: height };
      paletteRef.current = palette(canvas);
      draw(clock.tick);
    });
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [clock]);

  useEffect(() => draw(clock.tick), [showRoll, showHarmony, hands]);

  usePlayhead(clock, (tick) => draw(tick));

  function layout() {
    const { w, h } = sizeRef.current;
    const { showRoll, showHarmony } = optsRef.current;
    const lanes = showHarmony ? REGION_LANE + CHORD_LANE : 0;
    const playY = showRoll ? h - KEYBOARD_HEIGHT : h - 24;
    return { w, h, lanes, rollX: lanes, rollW: Math.max(0, w - lanes), playY };
  }

  function draw(tick: number) {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || sizeRef.current.w === 0) return;
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const c = (paletteRef.current ??= palette(canvas));
    const { w, h, lanes, rollX, rollW, playY } = layout();
    const { showRoll, showHarmony, mask } = optsRef.current;
    const y = (t: number) => playY - (t - tick) * PX_PER_TICK;
    const topTick = tick + playY / PX_PER_TICK;
    const bottomTick = tick - (h - playY) / PX_PER_TICK;

    ctx.fillStyle = c.bg;
    ctx.fillRect(0, 0, w, h);

    // Measure and beat grid across lanes and roll.
    ctx.font = '600 11px system-ui, sans-serif';
    for (const m of score.measures) {
      if (m.startTick > topTick || m.startTick + m.durationTicks < bottomTick) continue;
      for (let t = 0; t < m.durationTicks; t += beatTicks(m)) {
        const yy = Math.round(y(m.startTick + t)) + 0.5;
        ctx.strokeStyle = t === 0 ? c.gridStrong : c.grid;
        ctx.beginPath();
        ctx.moveTo(t === 0 ? 0 : rollX, yy);
        ctx.lineTo(w, yy);
        ctx.stroke();
      }
      if (showRoll) {
        ctx.fillStyle = c.muted;
        ctx.fillText(`m.${m.number}`, rollX + 6, y(m.startTick) - 5);
      }
    }

    if (showHarmony) drawLanes(ctx, c, tick, y, bottomTick, topTick, lanes, h);

    if (showRoll) {
      const keys = keyboardGeometry(rollX + 8, rollW - 16);
      // Falling notes.
      const from = upperBound(score.notes, bottomTick - maxDuration.current, (n) => n.startTick);
      const to = upperBound(score.notes, topTick, (n) => n.startTick);
      const sounding = new Map<number, Hand>();
      for (let i = from; i < to; i++) {
        const n = score.notes[i];
        const end = n.startTick + n.durationTicks;
        if (end < bottomTick) continue;
        const k = keys.get(n.midiPitch);
        if (!k) continue;
        const active = mask[n.hand];
        if (active && n.startTick <= tick && end > tick) sounding.set(n.midiPitch, n.hand);
        const top = y(end);
        const bottom = Math.min(y(n.startTick), playY);
        if (bottom <= top) continue;
        const inset = k.black ? 1 : 2;
        ctx.globalAlpha = active ? 1 : 0.16;
        ctx.fillStyle = c.hand[n.hand];
        roundRect(ctx, k.x + inset, top + 1, k.w - inset * 2, bottom - top - 2, 3);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Keyboard.
      ctx.fillStyle = c.bg;
      ctx.fillRect(rollX, playY, rollW, h - playY);
      for (const black of [false, true]) {
        for (const [midi, k] of keys) {
          if (k.black !== black) continue;
          const hand = sounding.get(midi);
          const kh = black ? (h - playY) * 0.62 : h - playY - 4;
          ctx.fillStyle = hand ? c.hand[hand] : black ? '#1d2129' : '#eceae4';
          ctx.strokeStyle = '#11141a';
          roundRect(ctx, k.x + 0.5, playY + 0.5, k.w - 1, kh, black ? 2 : 3);
          ctx.fill();
          ctx.stroke();
          if (!black && midi % 12 === 0) {
            ctx.fillStyle = hand ? '#11141a' : '#8a8f98';
            ctx.font = '10px system-ui, sans-serif';
            ctx.fillText(`C${midi / 12 - 1}`, k.x + 4, playY + kh - 6);
          }
        }
      }
    }

    // Playback line.
    ctx.strokeStyle = c.line;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, playY);
    ctx.lineTo(w, playY);
    ctx.stroke();
    ctx.lineWidth = 1;
  }

  function drawLanes(
    ctx: CanvasRenderingContext2D,
    c: ReturnType<typeof palette>,
    tick: number,
    y: (t: number) => number,
    bottomTick: number,
    topTick: number,
    lanes: number,
    h: number,
  ) {
    ctx.fillStyle = c.lane;
    ctx.fillRect(0, 0, lanes, h);

    // Tonal regions: established keys fill the lane, tonicizations are inset.
    for (const r of inRange(harmony.regions, bottomTick, topTick)) {
      const top = y(r.endTick);
      const bottom = y(r.startTick);
      const tonicization = r.kind === 'tonicization';
      const x = tonicization ? 18 : 3;
      const width = tonicization ? REGION_LANE - 21 : REGION_LANE - 6;
      ctx.fillStyle = tonicization ? c.laneActive : c.gridStrong;
      ctx.globalAlpha = tonicization ? 0.9 : 0.55;
      roundRect(ctx, x, top + 2, width, bottom - top - 4, 4);
      ctx.fill();
      ctx.globalAlpha = 1;
      verticalLabel(ctx, tonicization ? `→ ${r.key}` : r.key, x + width / 2, (Math.max(top, 0) + Math.min(bottom, h)) / 2, c.text);
    }

    const current = segmentAt(harmony.segments, tick);
    for (const s of inRange(harmony.segments, bottomTick, topTick)) {
      drawChord(ctx, c, s, s === current, y(s.endTick), y(s.startTick), h);
    }
  }

  function drawChord(
    ctx: CanvasRenderingContext2D,
    c: ReturnType<typeof palette>,
    s: HarmonySegment,
    active: boolean,
    top: number,
    bottom: number,
    h: number,
  ) {
    const x = REGION_LANE + 4;
    const width = CHORD_LANE - 10;
    ctx.fillStyle = active ? c.laneActive : c.bg;
    roundRect(ctx, x, top + 2, width, bottom - top - 4, 5);
    ctx.fill();
    ctx.fillStyle = c.fn[s.function ?? 'other'];
    ctx.fillRect(x, top + 2, 4, bottom - top - 4);
    // Keep labels readable while the block scrolls: pin them inside the visible part.
    const visibleTop = Math.max(top, 0) + 4;
    const visibleBottom = Math.min(bottom, h) - 4;
    if (visibleBottom - visibleTop < 34) return;
    const labelY = Math.min(Math.max(visibleTop + 22, (visibleTop + visibleBottom) / 2 - 2), visibleBottom - 22);
    ctx.fillStyle = c.text;
    ctx.font = `${active ? 700 : 600} 18px Georgia, 'Times New Roman', serif`;
    ctx.fillText(s.chordSymbol, x + 14, labelY);
    ctx.fillStyle = active ? c.text : c.muted;
    ctx.font = "16px Georgia, 'Times New Roman', serif";
    ctx.fillText(s.romanNumeral, x + 14, labelY + 21);
  }

  const onClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const { lanes, playY } = layout();
    const x = e.clientX - rect.left;
    if (x > lanes) return;
    const t = clock.tick + (playY - (e.clientY - rect.top)) / PX_PER_TICK;
    const seg = segmentAt(harmony.segments, t);
    if (seg) onSeekTick(seg.startTick);
  };

  return <canvas ref={canvasRef} className="roll-canvas" onClick={onClick} aria-label="Piano roll, keyboard and harmonic lanes" />;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  w = Math.max(0, w);
  h = Math.max(0, h);
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.max(0, Math.min(r, h / 2, w / 2)));
}

function verticalLabel(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = color;
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 0, 0);
  ctx.restore();
}
