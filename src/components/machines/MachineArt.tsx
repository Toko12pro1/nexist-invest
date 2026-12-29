"use client";

import { useEffect, useId, useRef, type CSSProperties, type ReactNode } from "react";
import Image from "next/image";
import {
  MACHINE_CATEGORIES,
  categoryVars,
  type MachineCategory,
} from "@/lib/machine-visuals";
import s from "./visuals.module.css";

/*
 * Original vector artwork for the machine sectors. Every scene is drawn in a
 * 320 × 160 box and fills its panel (slice), with the subject on the right so a
 * label can sit top-left. Only a few parts move (blades, rays, water, a flame),
 * with transform/opacity, and only while the panel is on screen.
 */

const LIGHT = "#FFFFFF";

/** Faint concentric arcs from the top-left corner: depth behind the label. */
function Rings() {
  return (
    <g fill="none" stroke={LIGHT} strokeOpacity={0.12}>
      <circle cx="0" cy="0" r="62" />
      <circle cx="0" cy="0" r="104" />
      <circle cx="0" cy="0" r="146" />
    </g>
  );
}

/* ---------- Solar ---------- */

type Pt = [number, number];

function SolarPanel({ x, y, fill }: { x: number; y: number; fill: string }) {
  // Panel in perspective: top edge (54, -11), side edge (13, 26).
  const pt = (a: number, b: number): Pt => [x + 54 * a + 13 * b, y - 11 * a + 26 * b];
  const str = (p: Pt): string => `${p[0].toFixed(1)},${p[1].toFixed(1)}`;
  const quad = (a0: number, b0: number, a1: number, b1: number): string =>
    [pt(a0, b0), pt(a1, b0), pt(a1, b1), pt(a0, b1)].map(str).join(" ");
  const legA = pt(0.12, 1);
  const legB = pt(0.88, 1);
  return (
    <g>
      <path
        d={`M${str(legA)} v15 M${str(legB)} v11`}
        stroke="#431407"
        strokeOpacity={0.55}
        strokeWidth={2.4}
        strokeLinecap="round"
      />
      <polygon points={quad(0, 0, 1, 1)} fill={`url(#${fill})`} stroke="#F1F5F9" strokeWidth={1.4} strokeLinejoin="round" />
      <g stroke="#93C5FD" strokeOpacity={0.5} strokeWidth={0.9}>
        {[0.25, 0.5, 0.75].map((a: number) => {
          const p0 = pt(a, 0);
          const p1 = pt(a, 1);
          return <line key={`a${a}`} x1={p0[0]} y1={p0[1]} x2={p1[0]} y2={p1[1]} />;
        })}
        {(() => {
          const p0 = pt(0, 0.5);
          const p1 = pt(1, 0.5);
          return <line x1={p0[0]} y1={p0[1]} x2={p1[0]} y2={p1[1]} />;
        })()}
      </g>
      {/* Sky reflected on the glass. */}
      <polygon points={[pt(0, 0), pt(0.42, 0), pt(0.22, 1), pt(0, 1)].map(str).join(" ")} fill={LIGHT} opacity={0.13} />
    </g>
  );
}

function SolarScene({ uid }: { uid: string }) {
  const panel = `${uid}-panel`;
  const rays = Array.from({ length: 12 }, (_: unknown, i: number) => {
    const a = (i * Math.PI) / 6;
    return (
      <line
        key={i}
        x1={236 + Math.cos(a) * 25}
        y1={50 + Math.sin(a) * 25}
        x2={236 + Math.cos(a) * 32}
        y2={50 + Math.sin(a) * 32}
      />
    );
  });
  return (
    <>
      <defs>
        <linearGradient id={panel} x1="0" y1="0" x2="0.35" y2="1">
          <stop offset="0" stopColor="#3554C8" />
          <stop offset="1" stopColor="#0F1B3D" />
        </linearGradient>
      </defs>
      <Rings />
      <g className={`${s.anim} ${s.breathe}`}>
        <circle cx="236" cy="50" r="46" fill={LIGHT} opacity={0.12} />
        <circle cx="236" cy="50" r="33" fill={LIGHT} opacity={0.16} />
      </g>
      <g className={`${s.anim} ${s.breathe}`} style={{ animationDelay: "-2.7s" }} stroke="#FFF7DB" strokeWidth={2.6} strokeLinecap="round">
        {rays}
      </g>
      <circle cx="236" cy="50" r="18" fill="#FFF8E1" />
      <path d="M0 122 C 60 108 120 112 180 120 S 280 108 320 114 V160 H0 Z" fill="#7C2D12" opacity={0.2} />
      <SolarPanel x={110} y={114} fill={panel} />
      <SolarPanel x={170} y={102} fill={panel} />
      <SolarPanel x={230} y={90} fill={panel} />
      <path d="M0 147 C 80 139 200 142 320 135 V160 H0 Z" fill="#7C2D12" opacity={0.38} />
    </>
  );
}

/* ---------- Wind ---------- */

function Blade({ angle }: { angle: number }) {
  return <path d="M-1.4 -3 C -4.6 -15 -3.4 -32 0 -44 C 2.6 -32 3.6 -15 1.6 -3 Z" transform={`rotate(${angle})`} />;
}

function Turbine({
  x,
  y,
  scale,
  tower,
  opacity = 1,
  spinClass,
  delay = "0s",
}: {
  x: number;
  y: number;
  scale: number;
  tower: number;
  opacity?: number;
  spinClass: string;
  delay?: string;
}) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`} opacity={opacity}>
      <polygon points={`-2.4,2 2.4,2 4.6,${tower} -4.6,${tower}`} fill="#F8FAFC" />
      <rect x="-6" y="-4" width="13" height="7.5" rx="3.6" fill="#F1F5F9" />
      <g className={`${s.anim} ${spinClass}`} style={{ animationDelay: delay }} fill={LIGHT}>
        {/* Invisible ring: centres the rotation box on the hub. */}
        <circle r="44" fill="none" />
        <Blade angle={0} />
        <Blade angle={120} />
        <Blade angle={240} />
      </g>
      <circle r="4.2" fill="#E2E8F0" stroke="#CBD5E1" strokeWidth={1} />
    </g>
  );
}

function Cloud({ x, y, k = 1 }: { x: number; y: number; k?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${k})`}>
      <circle cx="0" cy="0" r="9" />
      <circle cx="13" cy="-6" r="12" />
      <circle cx="28" cy="0" r="8.5" />
      <rect x="-9" y="0" width="45" height="9" rx="4.5" />
    </g>
  );
}

function WindScene() {
  return (
    <>
      <Rings />
      <g className={`${s.anim} ${s.drift}`} fill={LIGHT} opacity={0.42}>
        <Cloud x={70} y={46} />
        <Cloud x={150} y={26} k={0.7} />
      </g>
      <path d="M0 118 C 70 98 140 106 200 114 S 290 100 320 104 V160 H0 Z" fill="#0C4A6E" opacity={0.22} />
      <Turbine x={118} y={86} scale={0.42} tower={110} opacity={0.6} spinClass={s.spinFast} delay="-3s" />
      <Turbine x={172} y={70} scale={0.62} tower={108} opacity={0.82} spinClass={s.spin} delay="-6s" />
      <path d="M0 136 C 90 122 210 128 320 118 V160 H0 Z" fill="#082F49" opacity={0.3} />
      <Turbine x={242} y={46} scale={1} tower={98} spinClass={s.spin} />
      <path d="M0 150 C 110 143 230 146 320 140 V160 H0 Z" fill="#082F49" opacity={0.3} />
    </>
  );
}

/* ---------- Hydro ---------- */

function wavePath(y: number): string {
  let d = `M-40 ${y}`;
  for (let x = -40; x < 360; x += 40) d += " q10 -4 20 0 q10 4 20 0";
  return d;
}

function HydroScene({ uid }: { uid: string }) {
  const face = `${uid}-dam`;
  const spill = `${uid}-spill`;
  // Spillway streams: narrow at the crest, fanning out towards the foot of the dam.
  const streams = [204, 227, 250];
  return (
    <>
      <defs>
        <linearGradient id={face} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#D5E6F3" />
          <stop offset="1" stopColor="#8DB6D8" />
        </linearGradient>
        <clipPath id={spill}>
          {streams.map((sx: number) => (
            <path key={sx} d={`M${sx - 4} 58 H${sx + 4} L${sx + 7} 125 H${sx - 7} Z`} />
          ))}
        </clipPath>
      </defs>
      <Rings />
      <path d="M0 96 L36 72 L70 88 L112 54 L150 78 L196 44 L244 70 L284 50 L320 62 V160 H0 Z" fill="#1E3A8A" opacity={0.28} />
      {/* Reservoir held behind the crest. */}
      <path d="M134 64 Q226 42 316 58 Q226 51 134 68 Z" fill="#BAE6FD" opacity={0.85} />
      {/* Arch dam between two rock abutments. */}
      <path d="M156 64 Q227 53 298 61 L290 126 Q227 119 164 126 Z" fill={`url(#${face})`} />
      <g fill="none" stroke="#60A5FA" strokeOpacity={0.4} strokeWidth={1}>
        <path d="M159 86 Q227 76 295 83" />
        <path d="M162 106 Q227 97 292 104" />
      </g>
      <path d="M100 160 L126 104 L146 70 L160 62 L170 126 L176 160 Z" fill="#172554" opacity={0.55} />
      <path d="M294 60 L306 56 L320 70 V160 H282 L290 126 Z" fill="#172554" opacity={0.55} />
      <g clipPath={`url(#${spill})`}>
        <rect x="190" y="50" width="80" height="80" fill="#F8FCFF" />
        {/* Vertical streaks sliding down: falling water. */}
        <g className={`${s.anim} ${s.fall}`} fill="#38BDF8" opacity={0.5}>
          {streams.flatMap((sx: number) =>
            Array.from({ length: 6 }, (_: unknown, i: number) =>
              [-3, 0, 3].map((k: number) => (
                <rect key={`${sx}-${i}-${k}`} x={sx + k * (1 + i * 0.12) - 0.6} y={42 + i * 16 + (k + 3) * 1.6} width="1.2" height="9" rx="0.6" />
              ))
            )
          )}
        </g>
      </g>
      <path d="M152 63 Q227 51 302 60" fill="none" stroke={LIGHT} strokeWidth={3.5} strokeLinecap="round" />
      <path d="M0 124 Q160 113 320 124 V160 H0 Z" fill="#0B2F6B" opacity={0.55} />
      <g fill={LIGHT} opacity={0.65}>
        {streams.map((sx: number) => (
          <ellipse key={sx} cx={sx} cy="124" rx="12" ry="3.4" />
        ))}
      </g>
      <g fill="none" stroke={LIGHT} strokeLinecap="round">
        <path className={`${s.anim} ${s.flow}`} d={wavePath(137)} strokeOpacity={0.5} strokeWidth={1.6} />
        <path className={`${s.anim} ${s.flowSlow}`} d={wavePath(149)} strokeOpacity={0.3} strokeWidth={1.4} />
      </g>
    </>
  );
}

/* ---------- Biogas ---------- */

function Leaf({ transform, opacity }: { transform: string; opacity: number }) {
  return (
    <g transform={transform} opacity={opacity}>
      <path d="M0 0 C 18 -15 46 -15 64 0 C 46 15 18 15 0 0 Z" fill={LIGHT} />
      <path d="M4 0 H58" stroke="#047857" strokeOpacity={0.35} strokeWidth={1.4} />
    </g>
  );
}

function BiogasScene({ uid }: { uid: string }) {
  const dome = `${uid}-dome`;
  return (
    <>
      <defs>
        <linearGradient id={dome} x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0" stopColor="#F0FDF4" />
          <stop offset="1" stopColor="#9EE8C8" />
        </linearGradient>
      </defs>
      <Rings />
      <Leaf transform="translate(30 112) rotate(-38) scale(1.5)" opacity={0.15} />
      <Leaf transform="translate(92 134) rotate(-64) scale(1.05)" opacity={0.12} />
      <path d="M0 134 C 100 126 220 130 320 124 V160 H0 Z" fill="#064E3B" opacity={0.42} />
      <path d="M162 132 A 52 46 0 0 1 266 132 Z" fill={`url(#${dome})`} />
      <g fill="none" stroke="#10B981" strokeOpacity={0.35} strokeWidth={1.2}>
        <path d="M180 132 A 34 44 0 0 1 248 132" />
        <path d="M197 132 A 17 45 0 0 1 231 132" />
        <path d="M168 112 Q214 100 260 112" />
      </g>
      <rect x="156" y="129" width="116" height="9" rx="3" fill="#D1FAE5" />
      <rect x="209" y="80" width="10" height="8" rx="2" fill="#ECFDF5" />
      <path d="M202 120 C 200 108 207 99 218 97 C 218 108 212 117 202 120 Z" fill="#10B981" />
      <path d="M202 120 L212 104" stroke="#ECFDF5" strokeWidth={1.2} strokeLinecap="round" />
      <path d="M262 112 H290 V93" fill="none" stroke="#ECFDF5" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
      <rect x="284" y="86" width="12" height="6" rx="2" fill="#D1FAE5" />
      <circle className={`${s.anim} ${s.breathe}`} cx="290" cy="72" r="17" fill="#FDE68A" fillOpacity={0.3} />
      <g className={`${s.anim} ${s.originBottom} ${s.flicker}`}>
        <path d="M290 86 C 281 80 282 68 290 56 C 293 64 300 70 298 78 C 297 83 294 86 290 86 Z" fill="#FBBF24" />
        <path d="M290 86 C 286 82 286 75 290 69 C 292 74 295 78 294 82 C 293 85 291 86 290 86 Z" fill="#FFF7D6" />
      </g>
    </>
  );
}

/* ---------- Bitcoin mining ---------- */

function MiningScene({ uid }: { uid: string }) {
  const coin = `${uid}-coin`;
  const units = [44, 68, 92, 116];
  return (
    <>
      <defs>
        <linearGradient id={coin} x1="0.15" y1="0" x2="0.85" y2="1">
          <stop offset="0" stopColor="#FFE9A8" />
          <stop offset="0.5" stopColor="#F7931A" />
          <stop offset="1" stopColor="#B45309" />
        </linearGradient>
      </defs>
      <Rings />
      <path d="M0 134 H320 V160 H0 Z" fill="#000" opacity={0.22} />
      <g stroke="#FDBA74" strokeOpacity={0.12}>
        <line x1="150" y1="134" x2="40" y2="160" />
        <line x1="150" y1="134" x2="260" y2="160" />
      </g>
      <circle className={`${s.anim} ${s.breathe}`} cx="120" cy="82" r="62" fill="#FDBA74" fillOpacity={0.14} />
      <path d="M150 84 C 170 84 170 53 190 53" fill="none" stroke="#FDBA74" strokeOpacity={0.4} strokeDasharray="3 4" />
      <path d="M150 92 C 172 92 168 125 190 125" fill="none" stroke="#FDBA74" strokeOpacity={0.3} strokeDasharray="3 4" />
      {units.map((uy: number, i: number) => (
        <g key={uy}>
          <rect x="190" y={uy} width="112" height="18" rx="4" fill="#0C0A09" fillOpacity={0.8} stroke="#FDBA74" strokeOpacity={0.35} />
          <g stroke="#57534E" strokeWidth={2} strokeLinecap="round">
            {Array.from({ length: 7 }, (_: unknown, k: number) => (
              <line key={k} x1={200 + k * 5} y1={uy + 5} x2={200 + k * 5} y2={uy + 13} />
            ))}
          </g>
          <circle className={`${s.anim} ${s.blink}`} style={{ animationDelay: `${-i * 1.3}s` }} cx="246" cy={uy + 9} r="2" fill="#4ADE80" />
          <circle className={`${s.anim} ${s.blink}`} style={{ animationDelay: `${-i * 0.7 - 2}s` }} cx="254" cy={uy + 9} r="2" fill="#FBBF24" />
          <circle cx="284" cy={uy + 9} r="6.2" fill="none" stroke="#A8A29E" strokeOpacity={0.7} />
          <path d={`M280 ${uy + 9} H288 M284 ${uy + 5} V${uy + 13}`} stroke="#A8A29E" strokeOpacity={0.55} />
        </g>
      ))}
      <ellipse cx="120" cy="134" rx="24" ry="4" fill="#000" opacity={0.3} />
      <g className={`${s.anim} ${s.float}`}>
        <g transform="translate(120 84)">
          <circle r="30" fill={`url(#${coin})`} />
          <circle r="29.2" fill="none" stroke="#FDE68A" strokeOpacity={0.8} strokeWidth={1.4} />
          <circle r="23" fill="none" stroke="#7C2D12" strokeOpacity={0.35} />
          <g transform="translate(-1.5 0)" fill="none" stroke="#7C2D12" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round">
            <path d="M-6 -11 V11 M-6 -11 H2 C 8.5 -11 8.5 -0.5 2 -0.5 H-6 M-6 -0.5 H3.5 C 10.5 -0.5 10.5 11 3.5 11 H-6" />
            <path d="M-2.5 -15 V-11 M2 -15 V-11 M-2.5 11 V15 M2 11 V15" strokeWidth={2.4} />
          </g>
          <ellipse cx="-12" cy="-15" rx="9" ry="4.5" transform="rotate(-35 -12 -15)" fill={LIGHT} opacity={0.45} />
        </g>
      </g>
    </>
  );
}

/* ---------- Agriculture ---------- */

function Sprout({ x, y, k, delay }: { x: number; y: number; k: number; delay: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${k})`}>
      <g className={`${s.anim} ${s.originBottom} ${s.sway}`} style={{ animationDelay: delay }}>
        <path d="M0 0 V-36" stroke="#ECFCCB" strokeWidth={3} strokeLinecap="round" />
        <path d="M0 -16 C -15 -18 -22 -30 -21 -40 C -9 -38 -1 -29 0 -16 Z" fill="#ECFCCB" />
        <path d="M0 -26 C 14 -30 22 -42 21 -50 C 8 -48 0 -40 0 -26 Z" fill="#F7FEE7" />
      </g>
    </g>
  );
}

function AgricultureScene({ uid }: { uid: string }) {
  const field = `${uid}-field`;
  const fieldPath = "M0 116 C 100 100 220 104 320 110 V160 H0 Z";
  return (
    <>
      <defs>
        <clipPath id={field}>
          <path d={fieldPath} />
        </clipPath>
      </defs>
      <Rings />
      <circle className={`${s.anim} ${s.breathe}`} cx="262" cy="40" r="27" fill={LIGHT} fillOpacity={0.2} />
      <circle cx="262" cy="40" r="14" fill="#FEFCE8" />
      <path d="M0 98 C 70 82 150 90 220 96 S 296 86 320 88 V160 H0 Z" fill="#3F6212" opacity={0.28} />
      <path d={fieldPath} fill="#365314" opacity={0.5} />
      <g clipPath={`url(#${field})`} stroke="#D9F99D" strokeOpacity={0.3} strokeWidth={2}>
        {Array.from({ length: 10 }, (_: unknown, i: number) => (
          <line key={i} x1={-40 + i * 44} y1="164" x2={110 + i * 12} y2="100" />
        ))}
      </g>
      <path d="M0 148 C 120 141 220 143 320 139 V160 H0 Z" fill="#1A2E05" opacity={0.38} />
      <Sprout x={204} y={150} k={0.78} delay="-1.2s" />
      <Sprout x={242} y={152} k={1} delay="0s" />
      <Sprout x={282} y={149} k={0.88} delay="-2.6s" />
    </>
  );
}

/* ---------- Real estate ---------- */

type Tower = { x: number; y: number; w: number; cols: number };

function RealEstateScene({ uid }: { uid: string }) {
  const facade = `${uid}-facade`;
  const ground = 150;
  const towers: Tower[] = [
    { x: 150, y: 82, w: 32, cols: 3 },
    { x: 188, y: 40, w: 44, cols: 4 },
    { x: 238, y: 66, w: 36, cols: 3 },
    { x: 280, y: 92, w: 30, cols: 3 },
  ];
  return (
    <>
      <defs>
        <linearGradient id={facade} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#F5F3FF" />
          <stop offset="1" stopColor="#C7D2FE" />
        </linearGradient>
      </defs>
      <Rings />
      <g fill={LIGHT} opacity={0.55}>
        <circle cx="140" cy="22" r="1.2" />
        <circle cx="176" cy="14" r="1" />
        <circle cx="268" cy="26" r="1.3" />
        <circle cx="304" cy="40" r="1" />
      </g>
      <g fill={LIGHT} opacity={0.13}>
        <rect x="128" y="92" width="20" height="58" />
        <rect x="226" y="54" width="18" height="96" />
        <rect x="296" y="62" width="24" height="88" />
      </g>
      <g stroke={LIGHT} strokeOpacity={0.42} strokeWidth={1.8} strokeLinecap="round" fill="none">
        <path d="M118 150 V52 M100 55 H172 M160 55 V78" />
        <path d="M118 62 L106 55 M118 62 L130 55" strokeWidth={1.2} />
      </g>
      <rect x="102" y="56" width="9" height="6" fill={LIGHT} opacity={0.42} />
      <path d="M210 40 V26" stroke={LIGHT} strokeWidth={1.6} strokeLinecap="round" />
      {towers.map((tw: Tower, ti: number) => {
        const rows = Math.floor((ground - tw.y - 10) / 12);
        const gap = (tw.w - tw.cols * 5) / (tw.cols + 1);
        return (
          <g key={tw.x}>
            <rect x={tw.x} y={tw.y} width={tw.w} height={ground - tw.y} rx="1.5" fill={`url(#${facade})`} />
            {Array.from({ length: rows }, (_: unknown, r: number) =>
              Array.from({ length: tw.cols }, (_unused: unknown, c: number) => {
                const lit = (r * 7 + c * 3 + ti * 5) % 6 === 0;
                return (
                  <rect
                    key={`${r}-${c}`}
                    x={tw.x + gap + c * (5 + gap)}
                    y={tw.y + 7 + r * 12}
                    width="5"
                    height="6.5"
                    rx="0.8"
                    fill={lit ? "#FCD34D" : "#6366F1"}
                    opacity={lit ? 1 : 0.32}
                    className={lit ? `${s.anim} ${s.blink}` : undefined}
                    style={lit ? { animationDelay: `${-((r + c + ti) % 4) * 1.1}s` } : undefined}
                  />
                );
              })
            )}
          </g>
        );
      })}
      <path d={`M0 ${ground} H320 V160 H0 Z`} fill="#1E1B4B" opacity={0.42} />
    </>
  );
}

/* ---------- Unknown sector ---------- */

function NeutralScene() {
  return (
    <>
      <Rings />
      <circle className={`${s.anim} ${s.breathe}`} cx="220" cy="80" r="52" fill={LIGHT} fillOpacity={0.14} />
      <g fill="none" stroke={LIGHT} strokeOpacity={0.7} strokeWidth={2} strokeLinejoin="round">
        <path d="M220 44 L252 62 V98 L220 116 L188 98 V62 Z" />
        <path d="M188 62 L220 80 L252 62 M220 80 V116" />
      </g>
    </>
  );
}

function Scene({ category, uid }: { category: MachineCategory | null; uid: string }) {
  switch (category) {
    case "solar":
      return <SolarScene uid={uid} />;
    case "wind":
      return <WindScene />;
    case "hydro":
      return <HydroScene uid={uid} />;
    case "biogas":
      return <BiogasScene uid={uid} />;
    case "mining":
      return <MiningScene uid={uid} />;
    case "agriculture":
      return <AgricultureScene uid={uid} />;
    case "real_estate":
      return <RealEstateScene uid={uid} />;
    default:
      return <NeutralScene />;
  }
}

/**
 * The sector's art panel: gradient, illustration and (when `motion`) a little life
 * while it is on screen. Size it with `className` (e.g. an aspect ratio). `children`
 * are laid over the art (a label, a close button).
 */
export function MachineArt({
  category,
  motion = true,
  photo = false,
  photoSizes = "(min-width: 1024px) 360px, (min-width: 640px) 50vw, 100vw",
  className = "",
  style,
  children,
}: {
  category: MachineCategory | null;
  motion?: boolean;
  /** Use the sector photo (public/images/machine-<sector>.jpg, credited in src/lib/photo-credits.ts) under a colour wash. */
  photo?: boolean;
  /** `sizes` for the photo, so phones download a small version. */
  photoSizes?: string;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const uid = `nxa${useId().replace(/[^a-zA-Z0-9]/g, "")}`;

  useEffect(() => {
    const el = ref.current;
    if (!motion || !el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries: IntersectionObserverEntry[]) => {
        for (const entry of entries) el.toggleAttribute("data-live", entry.isIntersecting);
      },
      { threshold: 0.15 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [motion]);

  return (
    <div ref={ref} className={`${s.art} ${className}`} style={{ ...categoryVars(category), ...style }}>
      {photo && category ? (
        <>
          <Image src={`/images/machine-${category}.jpg`} alt="" fill sizes={photoSizes} className="object-cover" />
          {/* Photo + colour: the sector gradient washes over the photo. */}
          <span aria-hidden="true" className={s.photoTint} />
          <svg className={s.artSvg} viewBox="0 0 320 160" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
            <Rings />
          </svg>
          <span aria-hidden="true" className={`${s.photoEmblem} ${s.anim} ${s.float}`}>
            <CategoryIcon category={category} className="h-6 w-6" />
          </span>
        </>
      ) : (
        <svg className={s.artSvg} viewBox="0 0 320 160" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
          <Scene category={category} uid={uid} />
        </svg>
      )}
      {children}
    </div>
  );
}

/* ---------- Icons and emblems ---------- */

/** Line icon per sector (24 × 24, currentColor). Unknown sectors get a cube. */
export function CategoryIcon({ category, className = "w-5 h-5" }: { category: MachineCategory | null; className?: string }) {
  const common = {
    className,
    fill: "none",
    viewBox: "0 0 24 24",
    stroke: "currentColor",
    strokeWidth: 1.7,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    focusable: false,
  };
  switch (category) {
    case "solar":
      return (
        <svg {...common}>
          <path d="M12 3v2.25m6.364.386l-1.591 1.591M21 12h-2.25m-.386 6.364l-1.591-1.591M12 18.75V21m-4.773-4.227l-1.591 1.591M5.25 12H3m4.227-4.773L5.636 5.636M15.75 12a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0z" />
        </svg>
      );
    case "wind":
      return (
        <svg {...common}>
          <path d="M12 10.5V21M9.5 21h5" />
          <circle cx="12" cy="9" r="1.4" />
          <path d="M12 7.6c-.6-1.9-.5-3.6.2-5.1.9 1.6.9 3.3-.2 5.1zM13.2 9.7c1.9.4 3.4 1.3 4.4 2.6-1.8.3-3.4-.4-4.4-2.6zM10.8 9.7c-1.3 1.5-2.8 2.3-4.6 2.5.8-1.6 2.3-2.5 4.6-2.5z" />
        </svg>
      );
    case "hydro":
      return (
        <svg {...common}>
          <path d="M12 3.5c-2.9 3.7-6 7.1-6 10.5a6 6 0 0012 0c0-3.4-3.1-6.8-6-10.5z" />
          <path d="M9 14.5a3 3 0 003 3" />
        </svg>
      );
    case "biogas":
      return (
        <svg {...common}>
          <path d="M4.5 19.5C4.5 11.2 9.6 5.2 19.5 4.5c-.6 9.9-6.6 15-15 15z" />
          <path d="M4.5 19.5L13 11" />
        </svg>
      );
    case "mining":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.25" />
          <path d="M10 7.75v8.5M10 7.75h3a2 2 0 010 4h-3m0 0h3.5a2.1 2.1 0 010 4.25H10M11 6.25v1.5m2 -1.5v1.5M11 16.25v1.5m2-1.5v1.5" strokeWidth={1.5} />
        </svg>
      );
    case "agriculture":
      return (
        <svg {...common}>
          <path d="M12 21V10" />
          <path d="M12 13C12 9 9 6.5 5 6.5c0 4 3 6.5 7 6.5z" />
          <path d="M12 10c0-3.5 2.5-6 6.5-6 0 3.5-2.5 6-6.5 6z" />
          <path d="M7.5 21h9" />
        </svg>
      );
    case "real_estate":
      return (
        <svg {...common}>
          <path d="M3.75 21h16.5M5.25 21V8.25L11.25 4.5V21M11.25 9.75h7.5V21" />
          <path d="M7.75 10.5h1M7.75 13.5h1M7.75 16.5h1M14.25 13.5h1.5M14.25 16.5h1.5" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <path d="M12 3l7.5 4.25v8.5L12 20l-7.5-4.25v-8.5z" />
          <path d="M4.5 7.25L12 11.5l7.5-4.25M12 11.5V20" />
        </svg>
      );
  }
}

/** Gradient tile with the sector's white icon. Size it with `className` (default 40 px). */
export function CategoryEmblem({
  category,
  className = "h-10 w-10 rounded-xl",
  iconClassName = "h-5 w-5",
}: {
  category: MachineCategory | null;
  className?: string;
  iconClassName?: string;
}) {
  return (
    <span aria-hidden="true" className={`${s.emblem} ${className}`} style={categoryVars(category)}>
      <CategoryIcon category={category} className={iconClassName} />
    </span>
  );
}

/**
 * Empty-state illustration: every sector's emblem on an arc around a core tile,
 * bobbing gently (HTML transforms, still under reduced motion).
 */
export function CategoryOrbit({ core }: { core?: ReactNode }) {
  const count = MACHINE_CATEGORIES.length;
  return (
    <div aria-hidden="true" className={s.orbit}>
      <span className={s.orbitRing} style={{ width: "13.5rem", height: "13.5rem" }} />
      <span className={s.orbitRing} style={{ width: "8.5rem", height: "8.5rem", opacity: 0.7 }} />
      {MACHINE_CATEGORIES.map((category: MachineCategory, i: number) => {
        const angle = Math.PI + (Math.PI * (i + 0.5)) / count;
        const left = 50 + Math.cos(angle) * 45;
        const top = 100 + Math.sin(angle) * 79;
        return (
          <span key={category} className={s.orbitItem} style={{ left: `${left}%`, top: `${top}%` }}>
            <span className={`block ${s.orbitBob}`} style={{ animationDelay: `${-i * 0.7}s` }}>
              <span
                className={`${s.emblem} h-9 w-9 rounded-xl`}
                style={categoryVars(category)}
              >
                <CategoryIcon category={category} className="h-4.5 w-4.5" />
              </span>
            </span>
          </span>
        );
      })}
      {core && <span className={s.orbitCore}>{core}</span>}
    </div>
  );
}

export { s as visuals };
