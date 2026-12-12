"use client";

/**
 * Text that keeps growing while it streams in (the live reasoning), revealed like typing with the
 * kit's `useTextStream`: one character per tick, more only while a burst from the network is
 * waiting, so bursts still read as typing and the reveal never falls far behind. The text may only
 * grow; give the component a new `key` to start over with another text. While
 * `active` is true the ticker waits for later chunks; once the AI finishes it
 * stops as soon as the text is fully revealed, so no timer keeps running.
 */
import { useEffect, useRef, useState } from "react";
import { useTextStream } from "@/components/ui/response-stream";

const TICK_MS = 20;
/** a waiting burst is revealed within about this many ticks (~0.5 s) */
const CATCH_UP_TICKS = 25;

const nextTick = () => new Promise((resolve) => setTimeout(resolve, TICK_MS));

export function useRevealedText(text: string, active = true): string {
  const target = useRef(text);
  const mounted = useRef(true);
  const activeRef = useRef(active);
  useEffect(() => {
    target.current = text;
  }, [text]);
  useEffect(() => {
    activeRef.current = active;
  }, [active]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  // every read starts at the beginning: useTextStream restarts its display when it (re)subscribes
  const [stream] = useState<AsyncIterable<string>>(() => ({
    async *[Symbol.asyncIterator]() {
      let shown = 0;
      while (mounted.current) {
        const waiting = target.current.length - shown;
        if (waiting > 0) {
          const size = Math.max(1, Math.ceil(waiting / CATCH_UP_TICKS));
          yield target.current.slice(shown, shown + size);
          shown += size;
        } else if (!activeRef.current) {
          // AI finished and the text is fully revealed — stop the animation.
          return;
        }
        await nextTick();
      }
    },
  }));
  return useTextStream({ textStream: stream }).displayedText;
}
