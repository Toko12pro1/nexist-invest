"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { useT } from "@/i18n/LanguageProvider";
import styles from "./NewYearRibbon.module.css";

/* Seasonal New Year 2027 ribbon above the public header. It scrolls away with the page
   (the sticky header then takes the top), so it never covers the header.

   To remove it after the season: delete this file and NewYearRibbon.module.css, the
   <NewYearRibbon /> line in Header.tsx and the landing.newYear keys. Until then it
   renders nothing outside 20 Dec 2026 – 15 Jan 2027 (visitor's local time).

   Messages are plain, true statements only: no returns, bonuses, codes or promises. */

const SEASON_START = new Date(2026, 11, 20).getTime();
const SEASON_END = new Date(2027, 0, 16).getTime(); // shown through 15 January 2027
const DISMISS_KEY = "nexis.newYear2027.dismissed";
const HIDE_ATTR = "data-nx-newyear-off";
/** Marquee speed in px per second, the same whatever the language or screen width. */
const SPEED = 42;

const MESSAGES = ["greeting", "deposits", "ledger", "languages"] as const;
type MessageKey = (typeof MESSAGES)[number];

/* Runs while the HTML is parsed, before first paint: hides the ribbon when it is out of
   season or was closed this session, so a reload never shows it and then shifts the page. */
const GATE_SCRIPT = `(function(){try{var n=Date.now(),o=n<new Date(2026,11,20).getTime()||n>=new Date(2027,0,16).getTime();if(!o){try{o=sessionStorage.getItem("${DISMISS_KEY}")==="1"}catch(e){}}if(o)document.documentElement.setAttribute("${HIDE_ATTR}","")}catch(e){}})();`;

/* ---------- Visibility store (season + dismissed for this session) ---------- */

let dismissedInMemory = false; // storage may be blocked; closing must still work
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function isVisible(): boolean {
  const now = Date.now();
  if (now < SEASON_START || now >= SEASON_END || dismissedInMemory) return false;
  try {
    return window.sessionStorage.getItem(DISMISS_KEY) !== "1";
  } catch {
    return true;
  }
}

// Server HTML always contains the ribbon; GATE_SCRIPT hides it before paint when needed.
const visibleOnServer = (): boolean => true;

function dismiss(): void {
  dismissedInMemory = true;
  try {
    window.sessionStorage.setItem(DISMISS_KEY, "1");
  } catch {
    // Private mode or blocked storage: closed for this page view only.
  }
  listeners.forEach((listener: () => void) => listener());
}

const noopSubscribe = () => () => {};

/* ---------- Decorations (positions in % of the width, px from the top) ---------- */

type Burst = { x: string; y: number; color: string; delay: number; wide?: boolean };
const BURSTS: Burst[] = [
  { x: "24%", y: 15, color: "#F7C85A", delay: 0 },
  { x: "58%", y: 28, color: "#34D399", delay: 2.5 },
  { x: "84%", y: 14, color: "#FBDA8B", delay: 5, wide: true },
];

type Twinkle = { x: string; y: number; size: number; duration: number; delay: number; wide?: boolean };
const TWINKLES: Twinkle[] = [
  { x: "3%", y: 7, size: 6, duration: 3.6, delay: 0.3 },
  { x: "41%", y: 32, size: 5, duration: 4.2, delay: 1.4 },
  { x: "71%", y: 8, size: 7, duration: 3.9, delay: 2.2, wide: true },
  { x: "96%", y: 30, size: 5, duration: 4.6, delay: 3.1, wide: true },
];

type Ember = { x: string; delay: number; wide?: boolean };
const EMBERS: Ember[] = [
  { x: "14%", delay: 0.6 },
  { x: "49%", delay: 2.9 },
  { x: "78%", delay: 4.8, wide: true },
];

const RAY_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315];

const round = (value: number): number => Math.round(value * 100) / 100;

function vars(values: Record<string, string>): CSSProperties {
  return values as CSSProperties;
}

/** Eight rays and eight dots around the centre, scaled up by CSS to look like a burst. */
function BurstShape() {
  return (
    <svg viewBox="-14 -14 28 28" className={styles.burstShape} fill="none">
      {RAY_ANGLES.map((deg: number) => {
        const rad = (deg * Math.PI) / 180;
        const mid = rad + Math.PI / 8;
        return (
          <g key={deg}>
            <line
              x1={round(Math.sin(rad) * 6)}
              y1={round(-Math.cos(rad) * 6)}
              x2={round(Math.sin(rad) * 12)}
              y2={round(-Math.cos(rad) * 12)}
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
            <circle cx={round(Math.sin(mid) * 9)} cy={round(-Math.cos(mid) * 9)} r="0.9" fill="currentColor" />
          </g>
        );
      })}
    </svg>
  );
}

function Star() {
  return (
    <svg viewBox="0 0 10 10" className={styles.star} aria-hidden="true">
      <path d="M5 0 6.1 3.9 10 5 6.1 6.1 5 10 3.9 6.1 0 5 3.9 3.9Z" fill="currentColor" />
    </svg>
  );
}

export default function NewYearRibbon() {
  const t = useT();
  const visible = useSyncExternalStore(subscribe, isVisible, visibleOnServer);
  // false during the server render and hydration, true afterwards: the gate script is only
  // needed in the server HTML (scripts added on the client never run).
  const hydrated = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const [closing, setClosing] = useState(false);
  const rootRef = useRef<HTMLElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const groupRef = useRef<HTMLUListElement>(null);

  // Keep the marquee at a steady speed: duration = width of one copy / SPEED.
  useEffect(() => {
    const track = trackRef.current;
    const group = groupRef.current;
    if (!visible || !track || !group) return;
    const apply = () => {
      const seconds = Math.max(12, group.offsetWidth / SPEED);
      track.style.setProperty("--nx-ny-duration", `${seconds.toFixed(1)}s`);
    };
    apply();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(apply);
    observer.observe(group);
    return () => observer.disconnect();
  }, [visible]);

  // Pause every animation while the ribbon is scrolled out of view (battery on phones).
  useEffect(() => {
    const root = rootRef.current;
    if (!visible || !root || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries: IntersectionObserverEntry[]) => {
      const entry = entries[entries.length - 1];
      if (entry) root.toggleAttribute("data-idle", !entry.isIntersecting);
    });
    observer.observe(root);
    return () => observer.disconnect();
  }, [visible]);

  if (!visible) return null;

  const close = () => {
    const root = rootRef.current;
    // Keyboard users keep their place: focus moves to the header's first link.
    const hadFocus = !!root && root.contains(document.activeElement);
    const next = root?.nextElementSibling?.querySelector<HTMLElement>("a[href], button") ?? null;
    setClosing(true);
    let reduce = false;
    try {
      reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch {
      reduce = false;
    }
    window.setTimeout(
      () => {
        dismiss();
        if (hadFocus) next?.focus();
      },
      reduce ? 0 : 180
    );
  };

  const items = MESSAGES.map((key: MessageKey) => (
    <li key={key} className={styles.message}>
      <Star />
      <span className={key === "greeting" ? styles.accent : undefined}>{t(`landing.newYear.${key}`)}</span>
    </li>
  ));

  return (
    <>
      {!hydrated && <script dangerouslySetInnerHTML={{ __html: GATE_SCRIPT }} />}
      <aside
        ref={rootRef}
        aria-label={t("landing.newYear.aria")}
        className={styles.ribbon}
        data-closing={closing ? "" : undefined}
      >
        <div className={styles.sky} aria-hidden="true">
          {BURSTS.map((burst: Burst) => (
            <span
              key={burst.x}
              className={`${styles.burst} ${burst.wide ? styles.wideOnly : ""}`}
              style={vars({
                left: burst.x,
                top: `${burst.y}px`,
                "--nx-ny-color": burst.color,
                "--nx-ny-delay": `${burst.delay}s`,
              })}
            >
              <span className={styles.rocket} />
              <BurstShape />
            </span>
          ))}
          {TWINKLES.map((star: Twinkle) => (
            <span
              key={star.x}
              className={`${styles.twinkle} ${star.wide ? styles.wideOnly : ""}`}
              style={vars({
                left: star.x,
                top: `${star.y}px`,
                "--nx-ny-size": `${star.size}px`,
                "--nx-ny-duration": `${star.duration}s`,
                "--nx-ny-delay": `${star.delay}s`,
              })}
            />
          ))}
          {EMBERS.map((ember: Ember) => (
            <span
              key={ember.x}
              className={`${styles.ember} ${ember.wide ? styles.wideOnly : ""}`}
              style={vars({ left: ember.x, "--nx-ny-delay": `${ember.delay}s` })}
            />
          ))}
        </div>

        <div className={styles.inner}>
          <span className={styles.year} aria-hidden="true">
            <span className={styles.yearInner}>
              <span className={styles.yearText}>2027</span>
              <span className={styles.glint}>
                <span className={styles.glintText}>2027</span>
              </span>
            </span>
          </span>

          <div className={styles.marquee}>
            <div ref={trackRef} className={styles.track}>
              <ul ref={groupRef} className={styles.group}>
                {items}
              </ul>
              <ul className={styles.group} aria-hidden="true">
                {items}
              </ul>
            </div>
          </div>

          <p className={styles.still}>
            <span className={styles.stillShort}>{t("landing.newYear.short")}</span>
            <span className={styles.stillLong}>{t("landing.newYear.greeting")}</span>
          </p>

          <Link href="/register" className={styles.cta}>
            {t("landing.newYear.cta")}
            <svg viewBox="0 0 16 16" className={styles.ctaArrow} aria-hidden="true" fill="none">
              <path d="M3 8h9m-3.5-3.5L12 8l-3.5 3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </Link>

          <button type="button" className={styles.close} onClick={close} aria-label={t("landing.newYear.dismiss")}>
            <svg viewBox="0 0 16 16" className={styles.closeIcon} aria-hidden="true" fill="none">
              <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </aside>
    </>
  );
}
