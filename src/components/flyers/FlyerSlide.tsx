"use client";

import { useId, type CSSProperties, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import s from "./FlyerSlide.module.css";
import {
  inkOn,
  isHexColor,
  isSafeInternalHref,
  presetOf,
  resolveFlyerImage,
  type FlyerContent,
  type FlyerDesign,
} from "./flyer-model";

/* ---------- Motifs: one per preset, drawn in the accent colour (currentColor) ---------- */

const SPARKLE = "M0 -10 C 1 -2 2 -1 10 0 C 2 1 1 2 0 10 C -1 2 -2 1 -10 0 C -2 -1 -1 -2 0 -10 Z";

function Motif({ design }: { design: FlyerDesign }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const fade = `fl-fade-${uid}`;
  const orb = `fl-orb-${uid}`;
  const halo = `fl-halo-${uid}`;

  const defs = (
    <defs>
      <linearGradient id={fade} x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="currentColor" stopOpacity="0" />
        <stop offset="0.55" stopColor="currentColor" stopOpacity="0.7" />
        <stop offset="1" stopColor="currentColor" stopOpacity="0" />
      </linearGradient>
      <radialGradient id={orb} cx="0.35" cy="0.3" r="0.75">
        <stop offset="0" stopColor="#fff" stopOpacity="0.85" />
        <stop offset="0.35" stopColor="currentColor" stopOpacity="0.75" />
        <stop offset="1" stopColor="currentColor" stopOpacity="0.08" />
      </radialGradient>
      <radialGradient id={halo} cx="0.5" cy="0.5" r="0.5">
        <stop offset="0" stopColor="currentColor" stopOpacity="0.35" />
        <stop offset="1" stopColor="currentColor" stopOpacity="0" />
      </radialGradient>
    </defs>
  );

  switch (design) {
    case "emerald":
      return (
        <svg className={s.motif} viewBox="0 0 200 200" aria-hidden="true" focusable="false">
          {defs}
          <path className={`${s.anim} ${s.ribbonA}`} d="M6 138 C 58 84, 118 156, 196 92" fill="none" stroke={`url(#${fade})`} strokeWidth="26" strokeLinecap="round" opacity="0.55" />
          <path className={`${s.anim} ${s.ribbonB}`} d="M14 100 C 66 52, 126 112, 198 58" fill="none" stroke={`url(#${fade})`} strokeWidth="12" strokeLinecap="round" opacity="0.45" />
        </svg>
      );
    case "gold":
      return (
        <svg className={s.motif} viewBox="0 0 200 200" aria-hidden="true" focusable="false">
          {defs}
          <circle cx="112" cy="92" r="70" fill={`url(#${halo})`} />
          <g transform="translate(112 92) scale(4.6)">
            <path className={`${s.anim} ${s.sparkle}`} d={SPARKLE} fill="currentColor" opacity="0.9" />
          </g>
          <g transform="translate(52 148) scale(2)">
            <path className={`${s.anim} ${s.sparkle} ${s.sparkle2}`} d={SPARKLE} fill="currentColor" opacity="0.75" />
          </g>
          <g transform="translate(170 154) scale(1.3)">
            <path className={`${s.anim} ${s.sparkle} ${s.sparkle3}`} d={SPARKLE} fill="currentColor" opacity="0.7" />
          </g>
        </svg>
      );
    case "sapphire":
      return (
        <svg className={s.motif} viewBox="0 0 200 200" aria-hidden="true" focusable="false">
          {defs}
          <circle cx="100" cy="100" r="74" fill="none" stroke="currentColor" strokeOpacity="0.22" strokeWidth="1" />
          <circle cx="100" cy="100" r="36" fill={`url(#${orb})`} />
          <g className={s.orbit}>
            <circle cx="174" cy="100" r="4.5" fill="currentColor" />
          </g>
        </svg>
      );
    case "crimson":
      return (
        <svg className={s.motif} viewBox="0 0 200 200" aria-hidden="true" focusable="false">
          {defs}
          <circle cx="100" cy="100" r="34" fill={`url(#${halo})`} />
          <circle className={s.ring} cx="100" cy="100" r="92" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <circle className={`${s.ring} ${s.ring2}`} cx="100" cy="100" r="92" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <circle className={`${s.ring} ${s.ring3}`} cx="100" cy="100" r="92" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <circle cx="100" cy="100" r="9" fill="currentColor" opacity="0.9" />
        </svg>
      );
    case "violet":
      return (
        <svg className={s.motif} viewBox="0 0 200 200" aria-hidden="true" focusable="false">
          {defs}
          <circle cx="100" cy="100" r="72" fill="none" stroke="currentColor" strokeOpacity="0.14" strokeWidth="3" />
          <g className={s.neon}>
            <circle cx="100" cy="100" r="72" fill="none" stroke={`url(#${fade})`} strokeWidth="3" strokeLinecap="round" />
          </g>
          <circle cx="100" cy="100" r="52" fill={`url(#${halo})`} />
        </svg>
      );
    case "solar":
      return (
        <svg className={s.motif} viewBox="0 40 200 160" aria-hidden="true" focusable="false">
          {defs}
          <g className={s.rays} stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.55">
            {[-75, -50, -25, 0, 25, 50, 75].map((deg: number) => {
              const a = ((deg - 90) * Math.PI) / 180;
              return (
                <line
                  key={deg}
                  x1={100 + Math.cos(a) * 72}
                  y1={200 + Math.sin(a) * 72}
                  x2={100 + Math.cos(a) * (deg % 50 === 0 ? 112 : 100)}
                  y2={200 + Math.sin(a) * (deg % 50 === 0 ? 112 : 100)}
                />
              );
            })}
          </g>
          <circle cx="100" cy="200" r="58" fill={`url(#${orb})`} />
        </svg>
      );
  }
}

function Chevron() {
  return (
    <svg className={s.ctaIcon} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
    </svg>
  );
}

/**
 * One flyer, filling its box (the carousel slide, or the admin preview frame).
 * Text on the left (title, optional subtitle, at most one button); one motif or a
 * photo on the right. The box should provide the rounded corners (overflow hidden).
 */
export default function FlyerSlide({
  flyer,
  active = true,
  eager = false,
  interactive = true,
  imageUrl,
  size,
  className = "",
}: {
  flyer: FlyerContent;
  /** The slide on screen: motion runs only then. */
  active?: boolean;
  /** Load the photo eagerly (first slides). */
  eager?: boolean;
  /** False in the admin preview: the button is drawn but does not navigate. */
  interactive?: boolean;
  /** Preview of a file not uploaded yet (blob: URL); overrides image_path. */
  imageUrl?: string | null;
  /** "phone" pins the 390 px layout whatever the screen width (admin preview). */
  size?: "phone";
  className?: string;
}) {
  const preset = presetOf(flyer.design);
  const accent = isHexColor(flyer.accent) ? flyer.accent : preset.accent;
  const resolved = resolveFlyerImage(flyer.image_path);
  const photo: { src: string; optimize: boolean } | null = imageUrl
    ? { src: imageUrl, optimize: false }
    : resolved
      ? { src: resolved.src, optimize: resolved.kind === "site" }
      : null;
  const ctaLabel = flyer.cta_label?.trim() ?? "";
  const hasCta = ctaLabel.length > 0 && isSafeInternalHref(flyer.cta_href);

  const style = { "--fl-accent": accent, "--fl-ink": inkOn(accent) } as CSSProperties;

  const ctaInner: ReactNode = (
    <>
      {ctaLabel}
      <Chevron />
    </>
  );

  return (
    <div
      className={`${s.flyer} ${className}`}
      style={style}
      data-design={preset.key}
      data-active={active ? "" : undefined}
      data-photo={photo ? "" : undefined}
      data-size={size}
    >
      <span className={s.glow} aria-hidden="true" />

      {photo ? (
        <div className={s.photo} aria-hidden="true">
          <Image
            src={photo.src}
            alt=""
            fill
            sizes="(min-width: 1024px) 34rem, (min-width: 640px) 48vw, 60vw"
            loading={eager ? "eager" : "lazy"}
            unoptimized={!photo.optimize}
            className={s.photoImg}
          />
          <span className={s.photoShade} />
        </div>
      ) : (
        <div className={s.art} aria-hidden="true" style={preset.key === "solar" ? { alignItems: "end" } : undefined}>
          <Motif design={preset.key} />
        </div>
      )}

      <div className={s.copy}>
        <h2 className={`${s.title} ${preset.display ? s.titleDisplay : ""}`} data-flyer-part="title">
          {flyer.title}
        </h2>
        {flyer.subtitle && (
          <p className={s.subtitle} data-flyer-part="subtitle">
            {flyer.subtitle}
          </p>
        )}
        {hasCta &&
          (interactive ? (
            <Link href={flyer.cta_href as string} className={s.cta}>
              {ctaInner}
            </Link>
          ) : (
            <span className={s.cta} aria-hidden="true">
              {ctaInner}
            </span>
          ))}
      </div>
    </div>
  );
}
