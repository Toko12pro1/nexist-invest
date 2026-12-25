"use client";

import { useState } from "react";
import { prefersReducedMotion, useCreatedOnClient, useIsoLayoutEffect } from "./env";

type CountUpProps = {
  /** The real value to show (money: cents). Only ever animates towards this. */
  value: number;
  /** Where the count starts (default 0). Remount with `key={value}` and the old value here to tween a change. */
  from?: number;
  format: (value: number) => string;
  durationMs?: number;
  delayMs?: number;
  /** Count up only the first time this key is shown in the tab; later visits show the value at once. */
  onceKey?: string;
  className?: string;
};

const played = new Set<string>();

/**
 * Counts a number up from zero (or `from`) to its real value once, then stays still.
 * The final value is always in the DOM (invisible while counting) so it reserves the
 * width, is what screen readers announce, and is what renders without JavaScript
 * or with reduced motion.
 */
export default function CountUp({ value, from = 0, format, durationMs = 1000, delayMs = 0, onceKey, className = "" }: CountUpProps) {
  const createdOnClient = useCreatedOnClient();
  const [shown, setShown] = useState<number | null>(null);

  useIsoLayoutEffect(() => {
    const target = value;
    const origin = from;
    if (!createdOnClient || target === origin || prefersReducedMotion() || typeof requestAnimationFrame !== "function") return;
    if (onceKey) {
      if (played.has(onceKey)) return;
      played.add(onceKey);
    }

    let frame = 0;
    let start = -1;
    let done = false;
    setShown(origin);

    const tick = (now: number) => {
      if (start < 0) start = now + delayMs;
      const progress = Math.min(1, Math.max(0, (now - start) / durationMs));
      if (progress >= 1) {
        done = true;
        setShown(null);
        return;
      }
      const eased = 1 - Math.pow(1 - progress, 3); // ease-out cubic: settles gently
      setShown(Math.round(origin + (target - origin) * eased));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
      if (!done) {
        setShown(null);
        if (onceKey) played.delete(onceKey);
      }
    };
    // Runs once on mount: later value changes render directly, without a recount.
  }, []);

  return (
    <span className={`relative inline-block ${className}`}>
      <span className={shown !== null ? "opacity-0" : undefined}>{format(value)}</span>
      {shown !== null && (
        <span aria-hidden="true" className="absolute inset-0">
          {format(shown)}
        </span>
      )}
    </span>
  );
}
