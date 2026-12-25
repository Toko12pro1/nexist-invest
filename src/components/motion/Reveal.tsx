"use client";

import { useRef, type CSSProperties, type ElementType, type ReactNode } from "react";
import { canObserve, prefersReducedMotion, useCreatedOnClient, useIsoLayoutEffect, watchIntersection } from "./env";

type RevealProps = {
  children: ReactNode;
  as?: ElementType;
  /** Extra delay before this element enters, for staggering siblings (ms). */
  delay?: number;
  /** "rise" fades and lifts 12px; "fade" only fades (for lines, backgrounds). */
  variant?: "rise" | "fade";
  className?: string;
  style?: CSSProperties;
};

/**
 * Fades its children into place the first time they scroll into view.
 *
 * Progressive enhancement: content is visible by default. It is only hidden
 * (`.is-armed`) once JavaScript has confirmed IntersectionObserver works, and only
 * while it is out of view, so a failed script, an old browser, reduced motion or
 * printing can never leave it invisible. Server-rendered content that is already on
 * screen at hydration is left alone instead of being hidden and replayed.
 */
export default function Reveal({ children, as: Tag = "div", delay = 0, variant = "rise", className = "", style }: RevealProps) {
  const ref = useRef<HTMLElement | null>(null);
  // Fixed at first render, so the mount effect below can read it safely.
  const createdOnClient = useCreatedOnClient();

  useIsoLayoutEffect(() => {
    const el = ref.current;
    if (!el || !canObserve() || prefersReducedMotion()) return;

    // Not painted yet, so it can start hidden without a flash.
    if (createdOnClient) el.classList.add("is-armed");

    let first = true;
    const stop = watchIntersection(el, (entry: IntersectionObserverEntry) => {
      if (first) {
        first = false;
        const r = entry.boundingClientRect;
        const onScreen = r.bottom > 0 && r.top < window.innerHeight && (r.width > 0 || r.height > 0);
        if (!onScreen) {
          el.classList.add("is-armed");
          return;
        }
      } else if (!entry.isIntersecting) {
        return;
      }
      el.classList.add("is-visible");
      stop();
    });
    return stop;
  }, []);

  return (
    <Tag
      ref={ref}
      className={`reveal ${variant === "fade" ? "reveal--fade" : ""} ${className}`}
      style={{ ...style, "--reveal-delay": `${delay}ms` } as CSSProperties}
    >
      {children}
    </Tag>
  );
}
