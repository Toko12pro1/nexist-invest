"use client";

import { useEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { useT } from "@/i18n/LanguageProvider";
import { toneVars, type Tone } from "@/lib/machine-visuals";
import s from "./PromoCarousel.module.css";

type SlideBase = {
  /** Stable key. */
  id: string;
  /** Optional name appended to the slide's "n of N" label for assistive tech. */
  label?: string;
};

/**
 * The house layout: text on the left (one short title, an optional one-line subtitle,
 * at most one button), one quiet motif on the right (art or a photo behind a dark
 * gradient). Keep titles under about 40 characters.
 */
export type StandardSlide = SlideBase & {
  kind?: "standard";
  /** Background palette (see TONES in src/lib/machine-visuals.ts). */
  tone: Tone;
  title: ReactNode;
  /** One line; hidden on phones when the slide has a button, to keep it airy. */
  subtitle?: string;
  cta?: { href: string; label: string };
  /** Decorative motif on the right (hidden from assistive tech). */
  art?: ReactNode;
  /** A photo from public/images (credited in src/lib/photo-credits.ts), on the right behind a dark gradient. */
  image?: { src: string; position?: string };
  /** Title in the display serif (Cinzel), for greetings. */
  display?: boolean;
};

/**
 * Anything else (e.g. admin-designed flyers): the carousel only provides the frame,
 * the "n of N" labelling and the motion; `render` fills the whole slide.
 */
export type CustomSlide = SlideBase & {
  kind: "custom";
  render: (state: { active: boolean }) => ReactNode;
};

export type PromoSlide = StandardSlide | CustomSlide;

const CHEVRON_LEFT = "M15.75 19.5L8.25 12l7.5-7.5";
const CHEVRON_RIGHT = "M8.25 4.5l7.5 7.5-7.5 7.5";
const PAUSE = "M15.75 5.25v13.5m-7.5-13.5v13.5";

function Svg({ d, className = "h-5 w-5" }: { d: string; className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.9} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d={d} />
    </svg>
  );
}

/** A slow firework: rays and sparks radiating from the centre (currentColor). */
function Burst() {
  return (
    <svg viewBox="-50 -50 100 100" aria-hidden="true" focusable="false">
      <g stroke="currentColor" strokeWidth={2} strokeLinecap="round">
        {Array.from({ length: 12 }, (_: unknown, i: number) => {
          const a = (i * Math.PI) / 6;
          const r = i % 2 ? 33 : 40;
          return <line key={i} x1={Math.cos(a) * 16} y1={Math.sin(a) * 16} x2={Math.cos(a) * r} y2={Math.sin(a) * r} />;
        })}
      </g>
      <g fill="currentColor">
        {Array.from({ length: 12 }, (_: unknown, i: number) => {
          const a = (i * Math.PI) / 6 + Math.PI / 12;
          return <circle key={i} cx={Math.cos(a) * 46} cy={Math.sin(a) * 46} r={1.6} />;
        })}
      </g>
    </svg>
  );
}

const SPARKS: { left: string; top: string; size: string; delay: string }[] = [
  { left: "18%", top: "24%", size: "0.7rem", delay: "0s" },
  { left: "86%", top: "62%", size: "0.55rem", delay: "-1.5s" },
  { left: "30%", top: "84%", size: "0.5rem", delay: "-3s" },
  { left: "70%", top: "8%", size: "0.45rem", delay: "-2.2s" },
];

/** Festive motif for a greeting slide's art column: a soft gold glow, two slow bursts, a few sparks. */
export function FestiveMotif() {
  return (
    <div className={s.festive}>
      <span className={s.festiveGlow} />
      <span className={`${s.burst} ${s.burst1}`}><Burst /></span>
      <span className={`${s.burst} ${s.burst2}`}><Burst /></span>
      {SPARKS.map((sp: { left: string; top: string; size: string; delay: string }, i: number) => (
        <span key={i} className={s.spark} style={{ left: sp.left, top: sp.top, width: sp.size, height: sp.size, animationDelay: sp.delay }}>
          <svg viewBox="-10 -10 20 20" aria-hidden="true" focusable="false">
            <path d="M0 -10 C 1 -2 2 -1 10 0 C 2 1 1 2 0 10 C -1 2 -2 1 -10 0 C -2 -1 -1 -2 0 -10 Z" fill="currentColor" />
          </svg>
        </span>
      ))}
    </div>
  );
}

/** A year in gold with a soft light sweep, e.g. <FestiveYear>2027</FestiveYear>. */
export function FestiveYear({ children }: { children: string }) {
  return (
    <span className={s.year}>
      <span className={s.yearBase}>{children}</span>
      <span className={s.yearShine} aria-hidden="true">
        <span className={s.yearBand}>
          <span className={s.yearText}>{children}</span>
        </span>
      </span>
    </span>
  );
}

/** Gentle up-and-down drift for slide art (still under reduced motion). */
export const promoBob = s.bob;

function StandardSlideView({ slide, eager }: { slide: StandardSlide; eager: boolean }) {
  return (
    <div className={`${s.panel} flex items-center gap-4 px-5 py-4 sm:gap-8 sm:px-9`} style={toneVars(slide.tone)}>
      {slide.image && (
        <div aria-hidden="true" className={s.photo}>
          <Image
            src={slide.image.src}
            alt=""
            fill
            sizes="(min-width: 1024px) 640px, (min-width: 640px) 60vw, 70vw"
            loading={eager ? "eager" : "lazy"}
            className="object-cover"
            style={{ objectPosition: slide.image.position ?? "center" }}
          />
          <span className={s.photoShade} />
        </div>
      )}
      <div className={`relative min-w-0 flex-1 ${slide.image ? "max-w-[64%] sm:max-w-[55%]" : ""}`}>
        <h2
          className={`text-balance leading-tight text-white ${
            slide.display ? "font-display text-[1.45rem] font-semibold tracking-wide sm:text-[2rem]" : "text-lg font-semibold tracking-tight sm:text-[1.625rem]"
          }`}
        >
          {slide.title}
        </h2>
        {slide.subtitle && (
          <p className={`mt-1.5 text-[0.8125rem] leading-snug sm:text-[0.9375rem] ${s.subtitle} ${slide.cta ? "hidden sm:block" : ""}`}>
            {slide.subtitle}
          </p>
        )}
        {slide.cta && (
          <Link href={slide.cta.href} className={`${s.cta} mt-3.5 sm:mt-5`}>
            {slide.cta.label}
            <Svg d={CHEVRON_RIGHT} className="h-4 w-4" />
          </Link>
        )}
      </div>
      {slide.art && !slide.image && (
        <div aria-hidden="true" className={s.artBox}>
          <div className={s.artInner}>{slide.art}</div>
        </div>
      )}
    </div>
  );
}

/**
 * Sliding hero on a native scroll-snap track (the next slide peeks in on phones).
 * Auto-advances about every 6.5 s while on screen; pauses on hover, keyboard focus,
 * touch or a hidden tab, and stops for good once the reader swipes or uses a control.
 * Never auto-advances under reduced motion. Thin progress bars, a counter, and
 * previous / next buttons from tablet up (44 px targets everywhere).
 */
export default function PromoCarousel({
  slides,
  label,
  interval = 6500,
  className = "",
}: {
  slides: PromoSlide[];
  /** Accessible name of the carousel. */
  label: string;
  interval?: number;
  className?: string;
}) {
  const t = useT();
  const count = Math.min(slides.length, 5);
  const shown = slides.slice(0, count);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const rootRef = useRef<HTMLElement | null>(null);
  const touchingRef = useRef(false);
  const [index, setIndex] = useState(0);
  const [stopped, setStopped] = useState(false);
  const [visible, setVisible] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [touching, setTouching] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener?.("change", update);
    return () => mq.removeEventListener?.("change", update);
  }, []);

  useEffect(() => {
    const onVisibility = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  // Auto-advance only while the carousel is on screen.
  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries: IntersectionObserverEntry[]) => {
        for (const entry of entries) setVisible(entry.isIntersecting);
      },
      { threshold: 0.5 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // The current slide follows the scroll position (swipes, snaps, programmatic moves).
  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    let frame = 0;
    function onScroll() {
      if (touchingRef.current) setStopped(true);
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const el = trackRef.current;
        if (!el || el.children.length < 2) return;
        const first = el.children[0] as HTMLElement;
        const second = el.children[1] as HTMLElement;
        const step = second.offsetLeft - first.offsetLeft || el.clientWidth;
        const i = Math.round(el.scrollLeft / step);
        setIndex(Math.max(0, Math.min(el.children.length - 1, i)));
      });
    }
    track.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      track.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);

  function scrollToSlide(i: number) {
    const track = trackRef.current;
    if (!track) return;
    const target = ((i % count) + count) % count;
    const slide = track.children[target] as HTMLElement | undefined;
    if (!slide) return;
    const first = track.children[0] as HTMLElement;
    track.scrollTo({ left: slide.offsetLeft - first.offsetLeft, behavior: reduced ? "auto" : "smooth" });
    setIndex(target);
  }

  /** A deliberate choice by the reader: go there and stop auto-advancing for good. */
  function userGo(i: number) {
    setStopped(true);
    scrollToSlide(i);
  }

  const canPlay = count > 1 && !reduced && !stopped;
  const running = canPlay && visible && !hovered && !focused && !touching && !hidden;

  useEffect(() => {
    if (!running) return;
    const id = window.setTimeout(() => scrollToSlide(index + 1), interval);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, index, interval]);

  function onKeyDown(e: KeyboardEvent<HTMLElement>) {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      userGo(index - 1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      userGo(index + 1);
    }
  }

  function onBlur(e: FocusEvent<HTMLElement>) {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false);
  }

  if (count === 0) return null;

  return (
    <section
      ref={rootRef}
      aria-roledescription="carousel"
      aria-label={label}
      className={`${s.root} ${className}`}
      onKeyDown={onKeyDown}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={onBlur}
    >
      <div
        ref={trackRef}
        className={`relative ${s.track}`}
        aria-live={running ? "off" : "polite"}
        onTouchStart={() => {
          touchingRef.current = true;
          setTouching(true);
        }}
        onTouchEnd={() => {
          touchingRef.current = false;
          setTouching(false);
        }}
        onTouchCancel={() => {
          touchingRef.current = false;
          setTouching(false);
        }}
        onWheel={(e) => {
          if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) setStopped(true);
        }}
      >
        {shown.map((slide: PromoSlide, i: number) => {
          const active = i === index;
          const position = t("invest.carousel.position", { n: i + 1, total: count });
          return (
            <div
              key={slide.id}
              role="group"
              aria-roledescription="slide"
              aria-label={slide.label ? `${position}: ${slide.label}` : position}
              aria-hidden={!active}
              inert={!active}
              data-active={active ? "" : undefined}
              className={s.slide}
            >
              {slide.kind === "custom" ? (
                <div className="h-full">{slide.render({ active })}</div>
              ) : (
                <StandardSlideView slide={slide} eager={i === 0} />
              )}
            </div>
          );
        })}
      </div>

      {count > 1 && (
        <div className={s.controls}>
          <div className={`-ml-1 ${s.bars}`}>
            {shown.map((slide: PromoSlide, i: number) => (
              <button
                key={slide.id}
                type="button"
                className={s.barBtn}
                aria-label={t("invest.carousel.goTo", { n: i + 1 })}
                aria-current={i === index ? "true" : undefined}
                onClick={() => userGo(i)}
              >
                <span className={s.bar}>
                  {i < index && <span className={s.barFull} />}
                  {i === index &&
                    (running ? (
                      <span key={`run-${index}`} className={s.barFill} style={{ animationDuration: `${interval}ms` }} />
                    ) : (
                      <span className={s.barFull} />
                    ))}
                </span>
              </button>
            ))}
          </div>
          <div className="-mr-2 flex items-center gap-1">
            <span className={s.counter} aria-hidden="true">
              {index + 1} / {count}
            </span>
            {canPlay && (
              <button
                type="button"
                className={s.ctrlBtn}
                onClick={() => setStopped(true)}
                aria-label={t("invest.carousel.pause")}
              >
                <Svg d={PAUSE} className="h-4 w-4" />
              </button>
            )}
            <button type="button" className={`${s.ctrlBtn} !hidden sm:!inline-flex`} onClick={() => userGo(index - 1)} aria-label={t("invest.carousel.prev")}>
              <Svg d={CHEVRON_LEFT} className="h-4.5 w-4.5" />
            </button>
            <button type="button" className={`${s.ctrlBtn} !hidden sm:!inline-flex`} onClick={() => userGo(index + 1)} aria-label={t("invest.carousel.next")}>
              <Svg d={CHEVRON_RIGHT} className="h-4.5 w-4.5" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
