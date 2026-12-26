import { useEffect, useRef } from 'react';

type Listener = (tick: number) => void;

/**
 * One requestAnimationFrame loop that samples the transport position and fans it
 * out to every view, so all visuals render the same tick in the same frame.
 */
export class PlayheadClock {
  private readonly listeners = new Set<Listener>();
  private frame = 0;
  tick = 0;

  constructor(private readonly read: () => number) {}

  start(): void {
    const loop = () => {
      // Schedule first so one failing view cannot stop the clock for the others.
      this.frame = requestAnimationFrame(loop);
      this.tick = this.read();
      for (const l of this.listeners) {
        try {
          l(this.tick);
        } catch (e) {
          console.error(e);
        }
      }
    };
    this.frame = requestAnimationFrame(loop);
  }

  stop(): void {
    cancelAnimationFrame(this.frame);
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.tick);
    return () => this.listeners.delete(listener);
  }
}

/** Subscribes to the clock with the latest callback, without resubscribing on every render. */
export function usePlayhead(clock: PlayheadClock, listener: Listener): void {
  const ref = useRef(listener);
  ref.current = listener;
  useEffect(() => clock.subscribe((t) => ref.current(t)), [clock]);
}
