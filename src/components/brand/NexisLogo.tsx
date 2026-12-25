"use client";

import { useId } from "react";
import styles from "./NexisLogo.module.css";

type Tone = "graphite" | "silver";

const METAL: Record<Tone, [string, string, string]> = {
  graphite: ["#8E98A4", "#5F6B78", "#2F3843"], // on light backgrounds
  silver: ["#FFFFFF", "#CDD3DA", "#97A2AD"], // on dark backgrounds
};

// Letter x-positions are measured from Cinzel 600 at 100 units (see the X slot between E and I).
const SWOOSH =
  "M146 160 L176 160 Q172.3 159.8 172 155.5 L235.5 72.8 C244 64 251 52 248 42 C246 37 243 34 240 32 " +
  "C243 40 240 54 228.5 67.2 L155.2 155.5 Q154.5 159.8 146 160 Z";
const SWOOSH_SPINE = "M160 163 L233 70 C243 58 249 46 240 28";
const HAIRLINE = "M153.5 88 L221.5 160";

type NexisLogoProps = {
  tone?: Tone;
  /** Play the intro: letters rise, the X swoosh draws itself, the INVEST rules extend, a sheen sweeps across. */
  animate?: boolean;
  showInvest?: boolean;
  className?: string;
};

export default function NexisLogo({ tone = "graphite", animate = false, showInvest = true, className = "" }: NexisLogoProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const metal = `nx-metal-${uid}`;
  const clip = `nx-clip-${uid}`;
  const mask = `nx-mask-${uid}`;
  const sheen = `nx-sheen-${uid}`;
  const [top, mid, bottom] = METAL[tone];
  const a = (cls: string) => (animate ? cls : "");

  const glyphs = (
    <>
      <text className={`${styles.letter} ${a(styles.rise)}`} style={{ animationDelay: "0ms" }} x="0" y="160">N</text>
      <text className={`${styles.letter} ${a(styles.rise)}`} style={{ animationDelay: "90ms" }} x="88.3" y="160">E</text>
      <text className={`${styles.letter} ${a(styles.rise)}`} style={{ animationDelay: "270ms" }} x="228.3" y="160">I</text>
      <text className={`${styles.letter} ${a(styles.rise)}`} style={{ animationDelay: "360ms" }} x="269.3" y="160">S</text>
    </>
  );

  return (
    <svg
      viewBox={showInvest ? "-6 22 336 194" : "-6 22 336 146"}
      className={`${styles.logo} ${className}`}
      data-tone={tone}
      role="img"
      aria-label="Nexis Invest"
      xmlns="http://www.w3.org/2000/svg"
    >
      <title>Nexis Invest</title>
      <defs>
        <linearGradient id={metal} x1="0" y1="88" x2="0" y2="212" gradientUnits="userSpaceOnUse">
          {/* Classes let dark mode re-tint a graphite logo to silver (NexisLogo.module.css). */}
          <stop className={styles.stopTop} offset="0" stopColor={top} />
          <stop className={styles.stopMid} offset="0.45" stopColor={mid} />
          <stop className={styles.stopBottom} offset="1" stopColor={bottom} />
        </linearGradient>
        <linearGradient id={sheen} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop className={styles.sheenStop} offset="0.5" stopColor="#fff" stopOpacity="0.85" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <clipPath id={clip}>
          <text className={styles.letter} x="0" y="160">N</text>
          <text className={styles.letter} x="88.3" y="160">E</text>
          <text className={styles.letter} x="228.3" y="160">I</text>
          <text className={styles.letter} x="269.3" y="160">S</text>
          <path d={SWOOSH} />
          {showInvest && <text className={styles.invest} x="164" y="207" textAnchor="middle">INVEST</text>}
        </clipPath>
        {animate && (
          <mask id={mask} maskUnits="userSpaceOnUse" x="130" y="20" width="130" height="150">
            <path d={SWOOSH_SPINE} className={styles.drawSpine} pathLength={1} stroke="#fff" strokeWidth="32" fill="none" strokeLinecap="round" />
          </mask>
        )}
      </defs>

      <g fill={`url(#${metal})`}>
        {glyphs}

        <path
          d={HAIRLINE}
          className={a(styles.drawLine)}
          pathLength={1}
          stroke={`url(#${metal})`}
          strokeWidth="4.6"
          fill="none"
        />
        <path d={SWOOSH} mask={animate ? `url(#${mask})` : undefined} />

        {showInvest && (
          <>
            <text className={`${styles.invest} ${a(styles.rise)}`} style={{ animationDelay: "900ms" }} x="164" y="207" textAnchor="middle">
              INVEST
            </text>
            <rect className={a(styles.ruleLeft)} x="0" y="193.4" width="72" height="2.2" />
            <rect className={a(styles.ruleRight)} x="252" y="193.4" width="72" height="2.2" />
          </>
        )}
      </g>

      {animate && (
        <g clipPath={`url(#${clip})`} aria-hidden="true">
          <rect className={styles.sheen} x="-90" y="20" width="60" height="200" fill={`url(#${sheen})`} />
        </g>
      )}
    </svg>
  );
}
