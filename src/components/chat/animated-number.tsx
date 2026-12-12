"use client";

/**
 * A number that counts up once while an AI reply is still being produced, then
 * settles on the exact value. No repeating animation: once the reply is done the
 * component renders the plain number and never schedules another frame.
 */
import { useEffect, useRef, useState } from "react";

const DURATION_MS = 600;

export function AnimatedNumber({ value, active }: { value: number; active: boolean }) {
  const [shown, setShown] = useState(active ? 0 : value);
  const frame = useRef<number | null>(null);
  // When the AI finishes, show the exact value without another animation frame.
  const display = !active ? value : shown;

  useEffect(() => {
    if (!active) return;
    let start: number | null = null;
    const tick = (time: number) => {
      if (start === null) start = time;
      const progress = Math.min(1, (time - start) / DURATION_MS);
      setShown(progress >= 1 ? value : value * progress);
      if (progress < 1) frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
    return () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      frame.current = null;
    };
  }, [value, active]);

  const decimals = Number.isInteger(value) ? 0 : 2;
  return <>{display.toFixed(decimals)}</>;
}
