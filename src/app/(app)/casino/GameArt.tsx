"use client";

import { useEffect, useId, useMemo, useRef, type ReactNode } from "react";
import s from "./gameart.module.css";

export type GameSlug = "dice" | "coinflip" | "mines" | "roulette" | "wheel";

export const GAME_SLUGS: GameSlug[] = ["dice", "coinflip", "mines", "roulette", "wheel"];

type Variant = "cover" | "badge";
type Pt = [number, number];
type Box = readonly [number, number, number, number];
type ArtProps = { id: string; v: Variant };

/** Art units: covers are 3:4 posters (300 × 400), badges are square (100 × 100). */
const STAGE: Record<Variant, Pt> = { cover: [300, 400], badge: [100, 100] };
/** Idle loops run this much faster while the art is active. */
const BOOST = 2.6;

/* ------------------------------------------------------------------ */
/* Geometry helpers (pure, run once at module load).                   */
/* ------------------------------------------------------------------ */

const DEG = Math.PI / 180;
const r2 = (n: number) => Math.round(n * 100) / 100;
const pct = (n: number) => `${Math.round(n * 100000) / 1000}%`;

function polar(cx: number, cy: number, r: number, deg: number): Pt {
  return [r2(cx + r * Math.cos(deg * DEG)), r2(cy + r * Math.sin(deg * DEG))];
}

/** Ring segment between two angles (degrees, 0 = 3 o'clock, clockwise). */
function wedge(cx: number, cy: number, rOut: number, rIn: number, a0: number, a1: number): string {
  const [x0, y0] = polar(cx, cy, rOut, a0);
  const [x1, y1] = polar(cx, cy, rOut, a1);
  if (rIn <= 0) return `M${cx} ${cy}L${x0} ${y0}A${rOut} ${rOut} 0 0 1 ${x1} ${y1}Z`;
  const [x2, y2] = polar(cx, cy, rIn, a1);
  const [x3, y3] = polar(cx, cy, rIn, a0);
  return `M${x0} ${y0}A${rOut} ${rOut} 0 0 1 ${x1} ${y1}L${x2} ${y2}A${rIn} ${rIn} 0 0 0 ${x3} ${y3}Z`;
}

/** Radial lines (frets, separators) as one path. */
function spokes(cx: number, cy: number, rOut: number, rIn: number, count: number, offset: number): string {
  let d = "";
  for (let i = 0; i < count; i++) {
    const a = offset + (i * 360) / count;
    const [x0, y0] = polar(cx, cy, rIn, a);
    const [x1, y1] = polar(cx, cy, rOut, a);
    d += `M${x0} ${y0}L${x1} ${y1}`;
  }
  return d;
}

/** Thin light rays from a centre, as one path. */
function rays(cx: number, cy: number, r: number, count: number, width: number): string {
  let d = "";
  for (let i = 0; i < count; i++) {
    const a = (i * 360) / count;
    const [x1, y1] = polar(cx, cy, r, a - width / 2);
    const [x2, y2] = polar(cx, cy, r, a + width / 2);
    d += `M${cx} ${cy}L${x1} ${y1}L${x2} ${y2}Z`;
  }
  return d;
}

/** Four-point star with soft concave sides (glints, ornaments). */
function star4(cx: number, cy: number, r: number, waist = 0.16): string {
  const w = r * waist;
  const p = (x: number, y: number) => `${r2(x)} ${r2(y)}`;
  return (
    `M${p(cx, cy - r)}Q${p(cx + w, cy - w)} ${p(cx + r, cy)}Q${p(cx + w, cy + w)} ${p(cx, cy + r)}` +
    `Q${p(cx - w, cy + w)} ${p(cx - r, cy)}Q${p(cx - w, cy - w)} ${p(cx, cy - r)}Z`
  );
}

/** Points on a circle (bulbs, beads). */
function ringPoints(cx: number, cy: number, r: number, count: number, offset = 0): Pt[] {
  return Array.from({ length: count }, (_, i) => polar(cx, cy, r, offset + (i * 360) / count));
}

/* ---------- Dice: an orthographic view of a rotated cube ---------- */

type V3 = [number, number, number];
type DieFace = { m: string; value: number; shade: number; top: boolean };
type DieGeo = { cx: number; cy: number; size: number; hull: string; faces: DieFace[] };

const PIPS: Record<number, Pt[]> = {
  1: [[0.5, 0.5]],
  2: [[0.28, 0.28], [0.72, 0.72]],
  3: [[0.28, 0.28], [0.5, 0.5], [0.72, 0.72]],
  4: [[0.28, 0.28], [0.72, 0.28], [0.28, 0.72], [0.72, 0.72]],
  5: [[0.28, 0.28], [0.72, 0.28], [0.5, 0.5], [0.28, 0.72], [0.72, 0.72]],
  6: [[0.28, 0.26], [0.28, 0.5], [0.28, 0.74], [0.72, 0.26], [0.72, 0.5], [0.72, 0.74]],
};

function convexHull(points: Pt[]): Pt[] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const build = (list: Pt[]) => {
    const out: Pt[] = [];
    for (const pt of list) {
      while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], pt) <= 0) out.pop();
      out.push(pt);
    }
    out.pop();
    return out;
  };
  return [...build(p), ...build([...p].reverse())];
}

/**
 * A die of edge `size` centred at (cx, cy), turned by yaw/pitch/roll (degrees).
 * `values` are the pips on the +x, +y, +z faces (opposite faces add up to 7).
 * Each visible face gets an affine matrix mapping the unit square onto it, so pips are
 * drawn as circles in face space and come out as correctly foreshortened ellipses.
 */
function dieGeo(cx: number, cy: number, size: number, yaw: number, pitch: number, roll: number, values: V3): DieGeo {
  const [cy0, sy0] = [Math.cos(yaw * DEG), Math.sin(yaw * DEG)];
  const [cp, sp] = [Math.cos(pitch * DEG), Math.sin(pitch * DEG)];
  const [cr, sr] = [Math.cos(roll * DEG), Math.sin(roll * DEG)];
  const rot = ([x, y, z]: V3): V3 => {
    const x1 = x * cy0 + z * sy0;
    const z1 = -x * sy0 + z * cy0;
    const y2 = y * cp - z1 * sp;
    const z2 = y * sp + z1 * cp;
    return [x1 * cr - y2 * sr, x1 * sr + y2 * cr, z2];
  };
  const axes: V3[] = [rot([1, 0, 0]), rot([0, 1, 0]), rot([0, 0, 1])];
  const len = Math.hypot(-0.45, 0.8, 0.55);
  const light: V3 = [-0.45 / len, 0.8 / len, 0.55 / len];
  const faces: DieFace[] = [];
  for (let i = 0; i < 3; i++) {
    for (const sign of [1, -1]) {
      const n: V3 = [axes[i][0] * sign, axes[i][1] * sign, axes[i][2] * sign];
      if (n[2] <= 0.03) continue;
      const u = axes[(i + 1) % 3];
      const w = axes[(i + 2) % 3];
      const o: V3 = [(n[0] - u[0] - w[0]) / 2, (n[1] - u[1] - w[1]) / 2, (n[2] - u[2] - w[2]) / 2];
      const m = `matrix(${r2(size * u[0])} ${r2(-size * u[1])} ${r2(size * w[0])} ${r2(-size * w[1])} ${r2(cx + size * o[0])} ${r2(cy - size * o[1])})`;
      const lit = n[0] * light[0] + n[1] * light[1] + n[2] * light[2];
      faces.push({
        m,
        value: sign > 0 ? values[i] : 7 - values[i],
        shade: r2(Math.min(0.42, Math.max(0, 0.46 * (0.96 - lit)))),
        top: n[1] > 0.5,
      });
    }
  }
  const corners: Pt[] = [];
  for (const x of [-0.5, 0.5])
    for (const y of [-0.5, 0.5])
      for (const z of [-0.5, 0.5]) {
        const [px, py] = rot([x, y, z]);
        corners.push([r2(cx + px * size), r2(cy - py * size)]);
      }
  const hull = convexHull(corners).map((pt) => pt.join(",")).join(" ");
  return { cx, cy, size, hull, faces };
}

const DICE = {
  coverA: dieGeo(116, 186, 64, 34, 27, -9, [3, 5, 1]),
  coverB: dieGeo(206, 110, 44, -40, 33, 18, [2, 6, 4]),
  badge: dieGeo(50, 51, 42, 32, 27, -9, [3, 5, 1]),
};

/* ---------- Roulette: European single-zero order ---------- */

const POCKETS = 37;
function rouletteHead(cx: number, cy: number, rOut: number, rIn: number) {
  const step = 360 / POCKETS;
  return {
    pockets: Array.from({ length: POCKETS }, (_, i) => {
      const a0 = -90 - step / 2 + i * step;
      return { d: wedge(cx, cy, rOut, rIn, a0, a0 + step), fill: i === 0 ? "#0c8c4c" : i % 2 ? "#c0142c" : "#16181d" };
    }),
    frets: spokes(cx, cy, rOut, rIn, POCKETS, -90 - step / 2),
  };
}
const ROULETTE = { cover: rouletteHead(150, 170, 90, 66), badge: rouletteHead(50, 50, 37, 26) };

/* ---------- Money wheel ---------- */

const WHEEL_COLORS = ["#c81e4a", "#dc9a05", "#1d4ed8", "#05835c"];
function moneyWheel(cx: number, cy: number, r: number, count: number) {
  const step = 360 / count;
  return {
    segments: Array.from({ length: count }, (_, i) => {
      const a0 = -90 - step / 2 + i * step;
      return { d: wedge(cx, cy, r, 0, a0, a0 + step), fill: WHEEL_COLORS[i % WHEEL_COLORS.length], mid: a0 + step / 2 };
    }),
    separators: spokes(cx, cy, r, r * 0.22, count, -90 - step / 2),
    step,
  };
}
const WHEEL = { cover: moneyWheel(150, 178, 92, 16), badge: moneyWheel(50, 54, 35, 12) };

/* ------------------------------------------------------------------ */
/* Building blocks                                                     */
/* ------------------------------------------------------------------ */

const ref = (id: string) => (name: string) => `url(#${id}-${name})`;

function place(v: Variant, [x, y, w, h]: Box) {
  const [W, H] = STAGE[v];
  return { left: pct(x / W), top: pct(y / H), width: pct(w / W), height: pct(h / H) };
}

/** Static backdrop covering the stage. Its <defs> hold the gradients every layer refers to. */
function Backdrop({ v, children }: { v: Variant; children: ReactNode }) {
  const [w, h] = STAGE[v];
  return (
    <svg className={s.bg} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none">
      {children}
    </svg>
  );
}

/**
 * One piece of the poster on its own compositor layer, drawn in stage units: the box is the
 * piece's bounding box and also the SVG viewBox, so coordinates stay global.
 */
function Layer({
  v,
  box,
  className = "",
  inner,
  boost = false,
  children,
  after,
}: {
  v: Variant;
  box: Box;
  className?: string;
  /** Wrap the drawing in a second layer with this class (e.g. a tumble on top of a float). */
  inner?: string;
  boost?: boolean;
  children: ReactNode;
  after?: ReactNode;
}) {
  const svg = (
    <svg viewBox={box.map(r2).join(" ")} preserveAspectRatio="none">
      {children}
    </svg>
  );
  return (
    <div className={`${s.layer} ${className}`} style={place(v, box)} data-boost={boost ? "" : undefined}>
      {inner ? <div className={`${s.fill} ${inner}`}>{svg}</div> : svg}
      {after}
    </div>
  );
}

function Glow({ v, box }: { v: Variant; box: Box }) {
  return <div className={s.glow} style={{ ...place(v, box), right: "auto", bottom: "auto" }} />;
}

const TWINKLE_DELAY = ["", s.twinkle2, s.twinkle3];

function Twinkle({ id, v, x, y, r, delay = 0, color = "#ffffff" }: { id: string; v: Variant; x: number; y: number; r: number; delay?: number; color?: string }) {
  const box: Box = [x - r * 1.7, y - r * 1.7, r * 3.4, r * 3.4];
  return (
    <Layer v={v} box={box} className={`${s.twinkle} ${TWINKLE_DELAY[delay] ?? ""}`} boost>
      <circle cx={x} cy={y} r={r * 1.6} fill={`url(#${id}-spark)`} />
      <path d={star4(x, y, r)} fill={color} />
    </Layer>
  );
}

/** Gradients shared by every poster. */
function CommonDefs({ id }: { id: string }) {
  return (
    <>
      <radialGradient id={`${id}-vig`} cx="0.5" cy="0.42" r="0.75">
        <stop offset="0.52" stopColor="#000" stopOpacity="0" />
        <stop offset="1" stopColor="#000" stopOpacity="0.62" />
      </radialGradient>
      <radialGradient id={`${id}-spark`}>
        <stop offset="0" stopColor="#fff" stopOpacity="0.85" />
        <stop offset="0.3" stopColor="#fff" stopOpacity="0.22" />
        <stop offset="1" stopColor="#fff" stopOpacity="0" />
      </radialGradient>
      <radialGradient id={`${id}-bokeh`}>
        <stop offset="0" stopColor="#fff" stopOpacity="0.26" />
        <stop offset="0.65" stopColor="#fff" stopOpacity="0.07" />
        <stop offset="1" stopColor="#fff" stopOpacity="0" />
      </radialGradient>
      <radialGradient id={`${id}-shadow`}>
        <stop offset="0" stopColor="#000" stopOpacity="0.62" />
        <stop offset="0.55" stopColor="#000" stopOpacity="0.26" />
        <stop offset="1" stopColor="#000" stopOpacity="0" />
      </radialGradient>
      <radialGradient id={`${id}-gloss`}>
        <stop offset="0" stopColor="#fff" stopOpacity="0.8" />
        <stop offset="1" stopColor="#fff" stopOpacity="0" />
      </radialGradient>
      <linearGradient id={`${id}-gold`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#fff6cf" />
        <stop offset="0.3" stopColor="#f3c552" />
        <stop offset="0.62" stopColor="#a86f17" />
        <stop offset="0.85" stopColor="#f6d888" />
        <stop offset="1" stopColor="#8c5710" />
      </linearGradient>
    </>
  );
}

function Bokeh({ id, dots }: { id: string; dots: [number, number, number][] }) {
  return (
    <>
      {dots.map(([x, y, r]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r={r} fill={`url(#${id}-bokeh)`} />
      ))}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Dice                                                                */
/* ------------------------------------------------------------------ */

function Die({ id, g, clip }: { id: string; g: DieGeo; clip: string }) {
  const u = ref(id);
  const pad = g.size * 0.95;
  return (
    <g>
      <defs>
        <clipPath id={clip}>
          <polygon points={g.hull} />
        </clipPath>
      </defs>
      {/* Silhouette with rounded corners: shows through as the bevelled edges between faces. */}
      <polygon points={g.hull} fill={u("bevel")} stroke={u("bevel")} strokeWidth={r2(g.size * 0.08)} strokeLinejoin="round" />
      {g.faces.map((f) => (
        <g key={f.m} transform={f.m}>
          <rect x="0.055" y="0.055" width="0.89" height="0.89" rx="0.17" fill={u("ivory")} />
          {f.shade > 0 && <rect x="0.055" y="0.055" width="0.89" height="0.89" rx="0.17" fill="#3e2f14" opacity={f.shade} />}
          {PIPS[f.value].map(([px, py]) => (
            <circle key={`${px}-${py}`} cx={px} cy={py} r={f.value === 1 ? 0.14 : 0.086} fill={u("pip")} />
          ))}
          {f.top && <ellipse cx="0.34" cy="0.3" rx="0.26" ry="0.14" fill={u("gloss")} opacity="0.9" />}
        </g>
      ))}
      {/* Light bounced from the felt (bottom) and a cool rim light (top left). */}
      <g clipPath={`url(#${clip})`}>
        <rect x={r2(g.cx - pad)} y={r2(g.cy - pad)} width={r2(pad * 2)} height={r2(pad * 2)} fill={u("bounce")} />
        <rect x={r2(g.cx - pad)} y={r2(g.cy - pad)} width={r2(pad * 2)} height={r2(pad * 2)} fill={u("sheen")} />
      </g>
    </g>
  );
}

function DiceDefs({ id }: { id: string }) {
  return (
    <defs>
      <CommonDefs id={id} />
      <linearGradient id={`${id}-bg`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#0f8f77" />
        <stop offset="0.45" stopColor="#05543f" />
        <stop offset="1" stopColor="#021a15" />
      </linearGradient>
      <radialGradient id={`${id}-light`}>
        <stop offset="0" stopColor="#5eead4" stopOpacity="0.5" />
        <stop offset="0.6" stopColor="#2dd4bf" stopOpacity="0.12" />
        <stop offset="1" stopColor="#2dd4bf" stopOpacity="0" />
      </radialGradient>
      <radialGradient id={`${id}-felt`}>
        <stop offset="0" stopColor="#6ee7b7" stopOpacity="0.3" />
        <stop offset="1" stopColor="#6ee7b7" stopOpacity="0" />
      </radialGradient>
      <pattern id={`${id}-pat`} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(38)">
        <path d="M0 0V7" stroke="#ccfbf1" strokeOpacity="0.06" strokeWidth="1.2" />
      </pattern>
      <linearGradient id={`${id}-ivory`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#fffefa" />
        <stop offset="0.55" stopColor="#f6f0e2" />
        <stop offset="1" stopColor="#e3d8c0" />
      </linearGradient>
      <linearGradient id={`${id}-bevel`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#fffdf6" />
        <stop offset="0.5" stopColor="#e2d7bf" />
        <stop offset="1" stopColor="#9d8d6e" />
      </linearGradient>
      <radialGradient id={`${id}-pip`} fx="0.36" fy="0.3">
        <stop offset="0" stopColor="#01241b" />
        <stop offset="0.62" stopColor="#065f46" />
        <stop offset="1" stopColor="#14a87e" />
      </radialGradient>
      <linearGradient id={`${id}-bounce`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0.5" stopColor="#34d399" stopOpacity="0" />
        <stop offset="1" stopColor="#10b981" stopOpacity="0.32" />
      </linearGradient>
      <linearGradient id={`${id}-sheen`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#ffffff" stopOpacity="0.4" />
        <stop offset="0.32" stopColor="#ffffff" stopOpacity="0" />
      </linearGradient>
    </defs>
  );
}

function DiceArt({ id, v }: ArtProps) {
  const u = ref(id);
  if (v === "badge") {
    const g = DICE.badge;
    return (
      <>
        <Backdrop v={v}>
          <DiceDefs id={id} />
          <rect width="100" height="100" fill={u("bg")} />
          <circle cx="50" cy="44" r="52" fill={u("light")} />
          <rect width="100" height="100" fill={u("vig")} />
        </Backdrop>
        <Glow v={v} box={[4, 2, 92, 92]} />
        <Layer v={v} box={[28, 83, 48, 12]} className={s.shadow} boost>
          <ellipse cx="52" cy="89" rx="22" ry="4" fill={u("shadow")} />
        </Layer>
        <Layer v={v} box={[g.cx - 40, g.cy - 40, 80, 80]} className={s.float} boost>
          <Die id={id} g={g} clip={`${id}-cd`} />
        </Layer>
      </>
    );
  }
  const A = DICE.coverA;
  const B = DICE.coverB;
  return (
    <>
      <Backdrop v={v}>
        <DiceDefs id={id} />
        <rect width="300" height="400" fill={u("bg")} />
        <rect width="300" height="400" fill={u("pat")} />
        <ellipse cx="150" cy="158" rx="180" ry="160" fill={u("light")} />
        <ellipse cx="150" cy="258" rx="160" ry="38" fill={u("felt")} />
        <Bokeh id={id} dots={[[44, 72, 22], [266, 214, 30], [36, 262, 13], [252, 40, 11], [92, 30, 7]]} />
        <rect width="300" height="400" fill={u("vig")} />
      </Backdrop>
      <Glow v={v} box={[0, 20, 300, 300]} />
      <Layer v={v} box={[170, 247, 72, 18]} className={`${s.shadowSlow} ${s.floatDelay}`} boost>
        <ellipse cx="206" cy="256" rx="32" ry="6" fill={u("shadow")} />
      </Layer>
      <Layer v={v} box={[62, 238, 120, 30]} className={s.shadow} boost>
        <ellipse cx="122" cy="253" rx="56" ry="10" fill={u("shadow")} />
      </Layer>
      <Layer v={v} box={[B.cx - 44, B.cy - 44, 88, 88]} className={`${s.floatSlow} ${s.floatDelay}`} inner={s.tumble} boost>
        <Die id={id} g={B} clip={`${id}-cb`} />
      </Layer>
      <Layer v={v} box={[A.cx - 62, A.cy - 62, 124, 124]} className={s.float} boost>
        <Die id={id} g={A} clip={`${id}-ca`} />
      </Layer>
      <Twinkle id={id} v={v} x={150} y={136} r={9} />
      <Twinkle id={id} v={v} x={240} y={80} r={7} delay={1} />
      <Twinkle id={id} v={v} x={58} y={128} r={6} delay={2} color="#d1fae5" />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Coin flip                                                           */
/* ------------------------------------------------------------------ */

const DISPLAY_FONT = { fontFamily: "var(--font-display), Georgia, serif", fontWeight: 700 } as const;

function CoinFace({ id, cx, cy, R, side, lite }: { id: string; cx: number; cy: number; R: number; side: "heads" | "tails"; lite: boolean }) {
  const u = ref(id);
  const starPts = Array.from({ length: 16 }, (_, i) => polar(cx, cy, i % 2 ? R * 0.15 : R * 0.33, -90 + i * 22.5).join(",")).join(" ");
  return (
    <g>
      <circle cx={cx} cy={cy} r={R} fill={u("rim")} />
      {!lite && (
        <circle
          cx={cx}
          cy={cy}
          r={r2(R * 0.955)}
          fill="none"
          stroke="#6b3d06"
          strokeOpacity="0.5"
          strokeWidth={r2(R * 0.05)}
          strokeDasharray={`${r2(R * 0.02)} ${r2(R * 0.026)}`}
        />
      )}
      <circle cx={cx} cy={cy} r={r2(R * 0.89)} fill={u("bevel")} />
      <circle cx={cx} cy={cy} r={r2(R * 0.84)} fill={u("field")} />
      {!lite && (
        <circle
          cx={cx}
          cy={cy}
          r={r2(R * 0.76)}
          fill="none"
          stroke="#fff4cf"
          strokeOpacity="0.7"
          strokeWidth={r2(R * 0.03)}
          strokeLinecap="round"
          strokeDasharray={`0.01 ${r2(R * 0.075)}`}
        />
      )}
      <circle cx={cx} cy={cy} r={r2(R * 0.69)} fill="none" stroke="#8a520c" strokeOpacity="0.4" strokeWidth={r2(R * 0.014)} />
      {side === "heads" ? (
        <g style={DISPLAY_FONT} fontSize={r2(R * 1.06)} textAnchor="middle">
          <text x={r2(cx + R * 0.03)} y={r2(cy + R * 0.4)} fill="#5c3104" fillOpacity="0.75">N</text>
          <text x={r2(cx - R * 0.02)} y={r2(cy + R * 0.35)} fill="#fff8dc" fillOpacity="0.85">N</text>
          <text x={cx} y={r2(cy + R * 0.37)} fill={u("emboss")}>N</text>
        </g>
      ) : (
        <g>
          <circle cx={cx} cy={cy} r={r2(R * 0.46)} fill="none" stroke="#8a520c" strokeOpacity="0.35" strokeWidth={r2(R * 0.012)} />
          <path d={spokes(cx, cy, R * 0.62, R * 0.4, 24, 0)} stroke="#9a5f0f" strokeOpacity="0.45" strokeWidth={r2(R * 0.016)} />
          <polygon points={starPts} fill="#5c3104" fillOpacity="0.65" transform={`translate(${r2(R * 0.03)} ${r2(R * 0.035)})`} />
          <polygon points={starPts} fill="#fff8dc" fillOpacity="0.85" transform={`translate(${r2(-R * 0.018)} ${r2(-R * 0.022)})`} />
          <polygon points={starPts} fill={u("emboss")} />
          <circle cx={cx} cy={cy} r={r2(R * 0.07)} fill="#fff4cc" />
        </g>
      )}
      <ellipse cx={r2(cx - R * 0.3)} cy={r2(cy - R * 0.36)} rx={r2(R * 0.5)} ry={r2(R * 0.26)} fill={u("gloss")} opacity="0.55" transform={`rotate(-32 ${r2(cx - R * 0.3)} ${r2(cy - R * 0.36)})`} />
    </g>
  );
}

function CoinArt({ id, v }: ArtProps) {
  const u = ref(id);
  const badge = v === "badge";
  const [W, H] = STAGE[v];
  const cx = badge ? 50 : 150;
  const cy = badge ? 50 : 164;
  const R = badge ? 33 : 80;
  const T = R * 0.17; // edge thickness; matches the 4.25% offsets in the keyframes
  const face: Box = [cx - R, cy - R, 2 * R, 2 * R];
  const turn = s.coinTurn;
  return (
    <>
      <Backdrop v={v}>
        <defs>
          <CommonDefs id={id} />
          <linearGradient id={`${id}-bg`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#c26a0e" />
            <stop offset="0.42" stopColor="#702d06" />
            <stop offset="1" stopColor="#1f0d03" />
          </linearGradient>
          <radialGradient id={`${id}-light`}>
            <stop offset="0" stopColor="#ffd978" stopOpacity="0.6" />
            <stop offset="0.5" stopColor="#f59e0b" stopOpacity="0.16" />
            <stop offset="1" stopColor="#f59e0b" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${id}-ray`}>
            <stop offset="0" stopColor="#fff1c1" stopOpacity="0.5" />
            <stop offset="0.3" stopColor="#ffe08a" stopOpacity="0.2" />
            <stop offset="0.75" stopColor="#ffd56b" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`${id}-rim`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#fff5d0" />
            <stop offset="0.28" stopColor="#f6c453" />
            <stop offset="0.56" stopColor="#b9771c" />
            <stop offset="0.8" stopColor="#fbe19a" />
            <stop offset="1" stopColor="#8f530d" />
          </linearGradient>
          <linearGradient id={`${id}-bevel`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#8f530d" />
            <stop offset="0.5" stopColor="#e2a843" />
            <stop offset="1" stopColor="#fff0bf" />
          </linearGradient>
          <radialGradient id={`${id}-field`} cx="0.38" cy="0.32" r="0.78">
            <stop offset="0" stopColor="#fff3c6" />
            <stop offset="0.35" stopColor="#f8cd62" />
            <stop offset="0.75" stopColor="#df982b" />
            <stop offset="1" stopColor="#a8620f" />
          </radialGradient>
          <linearGradient id={`${id}-emboss`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#fff4cc" />
            <stop offset="0.5" stopColor="#efb94b" />
            <stop offset="1" stopColor="#b4721a" />
          </linearGradient>
          <linearGradient id={`${id}-edge`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#b07017" />
            <stop offset="1" stopColor="#5a3405" />
          </linearGradient>
          <linearGradient id={`${id}-band`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#4e2c04" />
            <stop offset="0.42" stopColor="#c98d2b" />
            <stop offset="0.55" stopColor="#f3c86a" />
            <stop offset="1" stopColor="#4e2c04" />
          </linearGradient>
          <pattern id={`${id}-reed`} width="8" height={r2(R * 0.052)} patternUnits="userSpaceOnUse">
            <rect width="8" height={r2(R * 0.022)} fill="#2a1702" fillOpacity="0.42" />
          </pattern>
        </defs>
        <rect width={W} height={H} fill={u("bg")} />
        <circle cx={cx} cy={cy} r={R * 2.3} fill={u("light")} />
        {!badge && <Bokeh id={id} dots={[[40, 60, 18], [262, 236, 26], [48, 270, 12], [258, 52, 9], [214, 22, 6]]} />}
        <rect width={W} height={H} fill={u("vig")} />
      </Backdrop>
      <Layer v={v} box={[cx - R * 2.8, cy - R * 2.8, R * 5.6, R * 5.6]} className={s.spinSlow} boost>
        <path d={rays(cx, cy, R * 2.8, 18, 7)} fill={u("ray")} />
      </Layer>
      <Glow v={v} box={[cx - R * 1.9, cy - R * 1.9, R * 3.8, R * 3.8]} />
      <Layer v={v} box={[cx - R, cy + R * 1.22, R * 2, R * 0.3]} className={s.shadow} boost>
        <ellipse cx={cx} cy={r2(cy + R * 1.37)} rx={r2(R * 0.78)} ry={r2(R * 0.12)} fill={u("shadow")} />
      </Layer>
      <div className={`${s.fill} ${s.bob}`} data-boost="">
        {!badge && (
          <Layer v={v} box={face} className={`${turn} ${s.coinHidden}`} boost>
            <circle cx={cx} cy={cy} r={R} fill={u("edge")} />
          </Layer>
        )}
        <Layer v={v} box={[cx - T / 2, cy - R, T, 2 * R]} className={`${turn} ${s.coinBand}`} boost>
          <rect x={r2(cx - T / 2)} y={cy - R} width={r2(T)} height={2 * R} rx={r2(T / 2)} fill={u("band")} />
          <rect x={r2(cx - T / 2)} y={cy - R} width={r2(T)} height={2 * R} rx={r2(T / 2)} fill={u("reed")} />
        </Layer>
        <Layer v={v} box={face} className={`${turn} ${s.coinHeads}`} boost after={badge ? null : <div className={`${turn} ${s.coinShade}`} data-boost="" />}>
          <CoinFace id={id} cx={cx} cy={cy} R={R} side="heads" lite={badge} />
        </Layer>
        <Layer v={v} box={face} className={`${turn} ${s.coinTails}`} boost after={badge ? null : <div className={`${turn} ${s.coinShade}`} data-boost="" />}>
          <CoinFace id={id} cx={cx} cy={cy} R={R} side="tails" lite={badge} />
        </Layer>
      </div>
      {!badge && (
        <>
          <Twinkle id={id} v={v} x={cx + R * 0.68} y={cy - R * 0.72} r={10} />
          <Twinkle id={id} v={v} x={cx - R * 1.18} y={cy - R * 0.62} r={7} delay={1} color="#fff3c4" />
          <Twinkle id={id} v={v} x={cx + R * 1.22} y={cy + R * 0.5} r={6} delay={2} />
        </>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Mines                                                               */
/* ------------------------------------------------------------------ */

type GemKind = "sapphire" | "emerald";
const GEM_COLORS: Record<GemKind, string[]> = {
  //          crownL     crownC     crownR     pavL       pavCL      pavCR      pavR       glow
  sapphire: ["#7dd3fc", "#e0f2fe", "#38bdf8", "#0ea5e9", "#38bdf8", "#0369a1", "#075985", "#38bdf8"],
  emerald: ["#6ee7b7", "#ecfdf5", "#34d399", "#10b981", "#34d399", "#047857", "#065f46", "#34d399"],
};

/** A brilliant-cut gem seen from the side; (x, y) is the culet (bottom point). */
function Gem({ kind, x, y, k }: { kind: GemKind; x: number; y: number; k: number }) {
  const c = GEM_COLORS[kind];
  const t = `translate(${r2(x)} ${r2(y - 27 * k)}) scale(${k})`;
  return (
    <g transform={t}>
      <path d="M-23 0L-12-14L-5-14L-9 0Z" fill={c[0]} />
      <path d="M-9 0L-5-14L5-14L9 0Z" fill={c[1]} />
      <path d="M9 0L5-14L12-14L23 0Z" fill={c[2]} />
      <path d="M-23 0L-9 0L0 27Z" fill={c[3]} />
      <path d="M-9 0L0 0L0 27Z" fill={c[4]} />
      <path d="M0 0L9 0L0 27Z" fill={c[5]} />
      <path d="M9 0L23 0L0 27Z" fill={c[6]} />
      <path d="M-5.5-12.5L-1.5-12.5L-6-1.5L-8-1.5Z" fill="#fff" opacity="0.7" />
      <path d="M-23 0L23 0" stroke="#fff" strokeOpacity="0.55" strokeWidth="0.8" />
      <path d="M-12-14L12-14" stroke="#fff" strokeOpacity="0.9" strokeWidth="1" />
      <path d="M-23 0L-12-14L12-14L23 0L0 27Z" fill="none" stroke="#f0f9ff" strokeOpacity="0.45" strokeWidth="0.8" strokeLinejoin="round" />
    </g>
  );
}

/** The mine: a dark sphere with spikes and a red light. (x, y) is its centre. */
function Mine({ id, x, y, k }: { id: string; x: number; y: number; k: number }) {
  const u = ref(id);
  return (
    <g transform={`translate(${r2(x)} ${r2(y)}) scale(${k})`}>
      {Array.from({ length: 8 }, (_, i) => (
        <rect key={i} x="-2.4" y="-19" width="4.8" height="9" rx="1.6" fill="#3b4656" transform={`rotate(${i * 45})`} />
      ))}
      {Array.from({ length: 8 }, (_, i) => (
        <circle key={i} cx="0" cy="-19" r="2.2" fill="#556173" transform={`rotate(${i * 45})`} />
      ))}
      <circle r="13.5" fill={u("mine")} />
      <circle r="13.5" fill="none" stroke="#f87171" strokeOpacity="0.55" strokeWidth="1.2" strokeDasharray="20 65" transform="rotate(60)" />
      <ellipse cx="-4.5" cy="-5.5" rx="5" ry="3.2" fill="#fff" opacity="0.35" transform="rotate(-35 -4.5 -5.5)" />
      <circle cx="4.5" cy="-4" r="2.4" fill="#ff6b6b" />
      <circle cx="4.5" cy="-4" r="1" fill="#fff" opacity="0.9" />
    </g>
  );
}

const BOARD = { cx: 150, cy: 198, pitch: 44, size: 38 };
/** Board (bx, by) to screen: turned 45 degrees and flattened, like a table seen from above. */
function boardPt(bx: number, by: number): Pt {
  return [r2(BOARD.cx + (bx - by) * 0.7071), r2(BOARD.cy + (bx + by) * 0.396)];
}
const BOARD_MATRIX = `matrix(0.7071 0.396 -0.7071 0.396 ${BOARD.cx} ${BOARD.cy})`;
type TileKind = "closed" | GemKind | "mine";
const TILE_KIND: Record<string, TileKind> = { "0-0": "sapphire", "1-2": "sapphire", "2-0": "emerald", "2-2": "mine" };
const TILES = Array.from({ length: 16 }, (_, i) => {
  const r = Math.floor(i / 4);
  const c = i % 4;
  const bx = -66 + c * BOARD.pitch;
  const by = -66 + r * BOARD.pitch;
  return { key: `${r}-${c}`, bx, by, at: boardPt(bx, by), kind: TILE_KIND[`${r}-${c}`] ?? ("closed" as TileKind) };
});

function MinesArt({ id, v }: ArtProps) {
  const u = ref(id);
  const defs = (
    <defs>
      <CommonDefs id={id} />
      <linearGradient id={`${id}-bg`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#0f4f80" />
        <stop offset="0.45" stopColor="#0a2352" />
        <stop offset="1" stopColor="#040817" />
      </linearGradient>
      <radialGradient id={`${id}-light`}>
        <stop offset="0" stopColor="#38bdf8" stopOpacity="0.42" />
        <stop offset="0.6" stopColor="#0ea5e9" stopOpacity="0.1" />
        <stop offset="1" stopColor="#0ea5e9" stopOpacity="0" />
      </radialGradient>
      <linearGradient id={`${id}-beam`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#bae6fd" stopOpacity="0.22" />
        <stop offset="1" stopColor="#bae6fd" stopOpacity="0" />
      </linearGradient>
      <pattern id={`${id}-dots`} width="12" height="12" patternUnits="userSpaceOnUse">
        <circle cx="6" cy="6" r="0.9" fill="#bae6fd" fillOpacity="0.12" />
      </pattern>
      <linearGradient id={`${id}-tile`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#35618f" />
        <stop offset="0.5" stopColor="#1d3d66" />
        <stop offset="1" stopColor="#12294a" />
      </linearGradient>
      <linearGradient id={`${id}-open`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#030b1a" />
        <stop offset="1" stopColor="#0b2140" />
      </linearGradient>
      <radialGradient id={`${id}-gsapphire`}>
        <stop offset="0" stopColor="#7dd3fc" stopOpacity="0.85" />
        <stop offset="1" stopColor="#38bdf8" stopOpacity="0" />
      </radialGradient>
      <radialGradient id={`${id}-gemerald`}>
        <stop offset="0" stopColor="#6ee7b7" stopOpacity="0.85" />
        <stop offset="1" stopColor="#34d399" stopOpacity="0" />
      </radialGradient>
      <radialGradient id={`${id}-gred`}>
        <stop offset="0" stopColor="#ff5a5a" stopOpacity="0.95" />
        <stop offset="0.45" stopColor="#ef4444" stopOpacity="0.4" />
        <stop offset="1" stopColor="#ef4444" stopOpacity="0" />
      </radialGradient>
      <radialGradient id={`${id}-mine`} cx="0.5" cy="0.5" r="0.5" fx="0.34" fy="0.3">
        <stop offset="0" stopColor="#7b8798" />
        <stop offset="0.5" stopColor="#222c3b" />
        <stop offset="1" stopColor="#05070d" />
      </radialGradient>
      <linearGradient id={`${id}-fog`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#081a3a" stopOpacity="0.55" />
        <stop offset="0.45" stopColor="#081a3a" stopOpacity="0" />
      </linearGradient>
    </defs>
  );

  if (v === "badge") {
    return (
      <>
        <Backdrop v={v}>
          {defs}
          <rect width="100" height="100" fill={u("bg")} />
          <circle cx="50" cy="48" r="50" fill={u("light")} />
          <g transform="matrix(0.7071 0.396 -0.7071 0.396 50 80)">
            <rect x="-24" y="-24" width="48" height="48" rx="8" fill="#050d1e" transform="translate(4 8)" />
            <rect x="-24" y="-24" width="48" height="48" rx="8" fill={u("open")} />
          </g>
          <ellipse cx="50" cy="78" rx="26" ry="10" fill={u("gsapphire")} />
          <rect width="100" height="100" fill={u("vig")} />
        </Backdrop>
        <Glow v={v} box={[6, 4, 88, 88]} />
        <Layer v={v} box={[14, 14, 72, 72]} className={s.float} boost>
          <Gem kind="sapphire" x={50} y={72} k={1.46} />
        </Layer>
        <Twinkle id={id} v={v} x={70} y={26} r={7} />
      </>
    );
  }

  const gems = TILES.filter((tile) => tile.kind === "sapphire" || tile.kind === "emerald");
  const main = TILES.find((tile) => tile.key === "1-2");
  const mine = TILES.find((tile) => tile.kind === "mine");
  const tileRect = (key: string, fill: string) => (
    <rect key={key} x={-BOARD.size / 2} y={-BOARD.size / 2} width={BOARD.size} height={BOARD.size} rx="7" fill={fill} />
  );
  return (
    <>
      <Backdrop v={v}>
        {defs}
        <rect width="300" height="400" fill={u("bg")} />
        <rect width="300" height="400" fill={u("dots")} />
        <path d="M118 0L182 0L262 300L38 300Z" fill={u("beam")} />
        <ellipse cx="150" cy="180" rx="170" ry="150" fill={u("light")} />
        <Bokeh id={id} dots={[[38, 64, 20], [270, 120, 16], [262, 300, 24], [30, 300, 12]]} />
        {/* Tile sides (thickness), then tops. */}
        <g transform="translate(0 7)">
          <g transform={BOARD_MATRIX}>
            {TILES.map((tile) => (
              <g key={tile.key} transform={`translate(${tile.bx} ${tile.by})`}>
                {tileRect(tile.key, "#061226")}
              </g>
            ))}
          </g>
        </g>
        <g transform={BOARD_MATRIX}>
          {TILES.map((tile) => (
            <g key={tile.key} transform={`translate(${tile.bx} ${tile.by})`}>
              {tile.kind === "closed" ? (
                <>
                  {tileRect("top", u("tile"))}
                  <rect x={-BOARD.size / 2 + 1} y={-BOARD.size / 2 + 1} width={BOARD.size - 2} height={BOARD.size - 2} rx="6.5" fill="none" stroke="#9cc9f5" strokeOpacity="0.16" strokeWidth="1.4" />
                </>
              ) : (
                <>
                  {tileRect("open", u("open"))}
                  <rect x={-BOARD.size / 2 + 1} y={-BOARD.size / 2 + 1} width={BOARD.size - 2} height={BOARD.size - 2} rx="6.5" fill="none" stroke={tile.kind === "mine" ? "#f87171" : tile.kind === "emerald" ? "#6ee7b7" : "#7dd3fc"} strokeOpacity="0.45" strokeWidth="1.2" />
                </>
              )}
            </g>
          ))}
        </g>
        {TILES.filter((tile) => tile.kind !== "closed").map((tile) => (
          <ellipse key={tile.key} cx={tile.at[0]} cy={tile.at[1]} rx="26" ry="13" fill={u(tile.kind === "emerald" ? "gemerald" : tile.kind === "mine" ? "gred" : "gsapphire")} />
        ))}
        <rect x="0" y="100" width="300" height="180" fill={u("fog")} />
        <rect width="300" height="400" fill={u("vig")} />
      </Backdrop>
      <Glow v={v} box={[10, 40, 280, 280]} />
      {mine && (
        <>
          <Layer v={v} box={[mine.at[0] - 54, mine.at[1] - 58, 108, 92]} className={s.pulse} boost>
            <ellipse cx={mine.at[0]} cy={mine.at[1] - 12} rx="52" ry="40" fill={u("gred")} />
          </Layer>
          <Layer v={v} box={[mine.at[0] - 30, mine.at[1] - 50, 60, 60]}>
            <Mine id={id} x={mine.at[0]} y={mine.at[1] - 20} k={1.2} />
          </Layer>
        </>
      )}
      <Layer v={v} box={[50, 96, 130, 96]} className={`${s.float} ${s.floatDelay}`} boost>
        {gems
          .filter((tile) => tile.key !== "1-2")
          .map((tile) => (
            <Gem key={tile.key} kind={tile.kind as GemKind} x={tile.at[0]} y={tile.at[1] - 5} k={tile.key === "0-0" ? 0.78 : 0.95} />
          ))}
      </Layer>
      {main && (
        <Layer v={v} box={[main.at[0] - 36, main.at[1] - 60, 72, 64]} className={s.float} boost>
          <Gem kind="sapphire" x={main.at[0]} y={main.at[1] - 6} k={1.18} />
        </Layer>
      )}
      {main && <Twinkle id={id} v={v} x={main.at[0] + 13} y={main.at[1] - 53} r={9} />}
      <Twinkle id={id} v={v} x={78} y={140} r={7} delay={1} color="#d1fae5" />
      <Twinkle id={id} v={v} x={162} y={110} r={6} delay={2} />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Roulette                                                            */
/* ------------------------------------------------------------------ */

function RouletteArt({ id, v }: ArtProps) {
  const u = ref(id);
  const badge = v === "badge";
  const [W, H] = STAGE[v];
  const cx = badge ? 50 : 150;
  const cy = badge ? 50 : 170;
  // radii: bowl, track outer, pockets outer (= track inner), pockets inner (cone), ball path
  const [rBowl, rTrack, rPocket, rCone, rBall] = badge ? [47, 41, 37, 26, 39] : [116, 100, 90, 66, 95];
  const head = badge ? ROULETTE.badge : ROULETTE.cover;
  const box: Box = [cx - rBowl, cy - rBowl, rBowl * 2, rBowl * 2];
  const vb = box.map(r2).join(" ");
  const tilt = badge ? 1 : 0.8;
  const k = rCone / 66; // turret scale
  const [ballX, ballY] = polar(cx, cy, rBall, -90);
  return (
    <>
      <Backdrop v={v}>
        <defs>
          <CommonDefs id={id} />
          <linearGradient id={`${id}-bg`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#a3143f" />
            <stop offset="0.48" stopColor="#4a0719" />
            <stop offset="1" stopColor="#0e0206" />
          </linearGradient>
          <radialGradient id={`${id}-light`}>
            <stop offset="0" stopColor="#fb7185" stopOpacity="0.45" />
            <stop offset="0.6" stopColor="#e11d48" stopOpacity="0.1" />
            <stop offset="1" stopColor="#e11d48" stopOpacity="0" />
          </radialGradient>
          <pattern id={`${id}-lattice`} width="18" height="18" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <path d="M0 0H18M0 0V18" stroke="#fcd34d" strokeOpacity="0.05" strokeWidth="1" />
          </pattern>
          <radialGradient id={`${id}-wood`} cx={cx} cy={cy} r={rBowl} gradientUnits="userSpaceOnUse">
            <stop offset="0.75" stopColor="#2a0709" />
            <stop offset="0.92" stopColor="#521315" />
            <stop offset="1" stopColor="#1a0405" />
          </radialGradient>
          <radialGradient id={`${id}-track`} cx={cx} cy={cy} r={rTrack} gradientUnits="userSpaceOnUse">
            <stop offset="0.85" stopColor="#0c0204" />
            <stop offset="1" stopColor="#30101a" />
          </radialGradient>
          <radialGradient id={`${id}-depth`} cx={cx} cy={cy} r={rPocket} gradientUnits="userSpaceOnUse">
            <stop offset="0.7" stopColor="#000" stopOpacity="0" />
            <stop offset="0.86" stopColor="#fff" stopOpacity="0.1" />
            <stop offset="1" stopColor="#000" stopOpacity="0.45" />
          </radialGradient>
          <radialGradient id={`${id}-cone`} cx="0.4" cy="0.34" r="0.7">
            <stop offset="0" stopColor="#a5532a" />
            <stop offset="0.5" stopColor="#5b1d0c" />
            <stop offset="1" stopColor="#270703" />
          </radialGradient>
          <radialGradient id={`${id}-ball`} cx="0.5" cy="0.5" r="0.5" fx="0.35" fy="0.3">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="0.6" stopColor="#e5e9f0" />
            <stop offset="1" stopColor="#8b95a5" />
          </radialGradient>
          <radialGradient id={`${id}-glare`}>
            <stop offset="0" stopColor="#fff" stopOpacity="0.22" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width={W} height={H} fill={u("bg")} />
        {!badge && <rect width={W} height={H} fill={u("lattice")} />}
        <circle cx={cx} cy={cy} r={rBowl * 1.6} fill={u("light")} />
        {!badge && (
          <>
            <Bokeh id={id} dots={[[36, 56, 18], [268, 64, 12], [270, 296, 24], [30, 286, 14]]} />
            <ellipse cx={cx} cy={cy + rBowl * tilt + 8} rx={rBowl * 1.02} ry="18" fill={u("shadow")} />
          </>
        )}
        <rect width={W} height={H} fill={u("vig")} />
      </Backdrop>
      <Glow v={v} box={[cx - rBowl * 1.25, cy - rBowl * 1.25, rBowl * 2.5, rBowl * 2.5]} />
      <div className={s.layer} style={{ ...place(v, box), transform: tilt === 1 ? undefined : `scaleY(${tilt})` }}>
        {/* Bowl: does not turn. */}
        <div className={s.fill}>
          <svg viewBox={vb} preserveAspectRatio="none">
            <circle cx={cx} cy={cy} r={rBowl} fill={u("wood")} />
            <circle cx={cx} cy={cy} r={rBowl - 0.8} fill="none" stroke={u("gold")} strokeWidth={badge ? 1.6 : 2.2} />
            <circle cx={cx} cy={cy} r={rTrack} fill={u("track")} />
            <circle cx={cx} cy={cy} r={rTrack} fill="none" stroke="#c99a3e" strokeOpacity="0.7" strokeWidth={badge ? 0.8 : 1.2} />
            {!badge &&
              ringPoints(cx, cy, (rBowl + rTrack) / 2, 8, -90 + 22.5).map(([x, y], i) => (
                <path key={i} d={`M${x} ${r2(y - 4)}L${r2(x + 2.4)} ${y}L${x} ${r2(y + 4)}L${r2(x - 2.4)} ${y}Z`} fill={u("gold")} transform={`rotate(${-90 + 22.5 + i * 45 + 90} ${x} ${y})`} />
              ))}
          </svg>
        </div>
        {/* Wheel head: pockets, frets, cone and turret turn together. */}
        <div className={`${s.fill} ${s.spin}`} data-boost="">
          <svg viewBox={vb} preserveAspectRatio="none">
            {head.pockets.map((p) => (
              <path key={p.d} d={p.d} fill={p.fill} />
            ))}
            <circle cx={cx} cy={cy} r={rPocket} fill={u("depth")} />
            <path d={head.frets} stroke="#e9c46a" strokeWidth={badge ? 0.6 : 0.9} />
            <circle cx={cx} cy={cy} r={rPocket} fill="none" stroke="#e9c46a" strokeWidth={badge ? 1 : 1.6} />
            <circle cx={cx} cy={cy} r={rCone} fill={u("cone")} stroke="#e9c46a" strokeWidth={badge ? 1 : 1.6} />
            {!badge && (
              <>
                <path d={spokes(cx, cy, rCone - 4, 18, 8, 22.5)} stroke="#e9c46a" strokeOpacity="0.35" strokeWidth="0.8" />
                <circle cx={cx} cy={cy} r={rCone * 0.48} fill="none" stroke="#e9c46a" strokeOpacity="0.45" strokeWidth="0.8" />
              </>
            )}
            <g transform={`translate(${cx} ${cy}) scale(${r2(k)}) rotate(45)`}>
              {[0, 90, 180, 270].map((a) => (
                <g key={a} transform={`rotate(${a})`}>
                  <rect x="-2.6" y="-34" width="5.2" height="26" rx="2.6" fill={u("gold")} />
                  <circle cx="0" cy="-35" r="5" fill={u("gold")} />
                  <circle cx="-1.4" cy="-36.4" r="1.6" fill="#fff" opacity="0.7" />
                </g>
              ))}
              <circle r="13" fill={u("gold")} />
              <circle r="7" fill="#f6d27a" stroke="#9a6514" strokeWidth="1" />
              <circle cx="-2.4" cy="-2.6" r="2.4" fill="#fff" opacity="0.75" />
            </g>
          </svg>
        </div>
        {/* Fixed light on the turning wheel. */}
        <div className={s.fill}>
          <svg viewBox={vb} preserveAspectRatio="none">
            <ellipse cx={r2(cx - rPocket * 0.32)} cy={r2(cy - rPocket * 0.42)} rx={r2(rPocket * 0.72)} ry={r2(rPocket * 0.36)} fill={u("glare")} transform={`rotate(-28 ${r2(cx - rPocket * 0.32)} ${r2(cy - rPocket * 0.42)})`} />
          </svg>
        </div>
        {/* The ball runs the other way round the track. */}
        <div className={`${s.fill} ${s.orbit}`} data-boost="">
          <svg viewBox={vb} preserveAspectRatio="none">
            <circle cx={ballX} cy={r2(ballY + (badge ? 0.8 : 1.6))} r={badge ? 3 : 5} fill="#000" opacity="0.35" />
            <circle cx={ballX} cy={ballY} r={badge ? 3 : 5} fill={u("ball")} />
          </svg>
        </div>
      </div>
      {!badge && (
        <>
          <Twinkle id={id} v={v} x={236} y={84} r={8} />
          <Twinkle id={id} v={v} x={58} y={112} r={6} delay={1} color="#fecdd3" />
          <Twinkle id={id} v={v} x={252} y={210} r={5} delay={2} />
        </>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Money wheel                                                         */
/* ------------------------------------------------------------------ */

function WheelArt({ id, v }: ArtProps) {
  const u = ref(id);
  const badge = v === "badge";
  const [W, H] = STAGE[v];
  const wheel = badge ? WHEEL.badge : WHEEL.cover;
  const cx = badge ? 50 : 150;
  const cy = badge ? 54 : 178;
  // radii: rim outer, rim inner (= segments), bulbs, hub
  const [rOut, rIn, rBulb, rHub] = badge ? [42, 35, 38.5, 8] : [106, 92, 99, 22];
  const bulbCount = badge ? 12 : 24;
  const bulbR = badge ? 1.9 : 3.4;
  const bulbs = ringPoints(cx, cy, rBulb, bulbCount, -90);
  const rimBox: Box = [cx - rOut - 8, cy - rOut - 8, (rOut + 8) * 2, (rOut + 8) * 2];
  const segBox: Box = [cx - rIn, cy - rIn, rIn * 2, rIn * 2];
  const bulbGroups = [0, 1, 2].map((g) => bulbs.filter((_, i) => i % 3 === g));
  const groupClass = [s.bulbs, `${s.bulbs} ${s.bulbs2}`, `${s.bulbs} ${s.bulbs3}`];
  const tip = cy - rIn + (badge ? 5 : 10);
  const pk = badge ? 0.42 : 1; // pointer scale
  return (
    <>
      <Backdrop v={v}>
        <defs>
          <CommonDefs id={id} />
          <linearGradient id={`${id}-bg`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#6d2fd6" />
            <stop offset="0.45" stopColor="#3a0d7a" />
            <stop offset="1" stopColor="#13052c" />
          </linearGradient>
          <radialGradient id={`${id}-light`}>
            <stop offset="0" stopColor="#c4b5fd" stopOpacity="0.5" />
            <stop offset="0.55" stopColor="#8b5cf6" stopOpacity="0.14" />
            <stop offset="1" stopColor="#8b5cf6" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${id}-ray`}>
            <stop offset="0" stopColor="#ede9fe" stopOpacity="0.42" />
            <stop offset="0.35" stopColor="#c4b5fd" stopOpacity="0.14" />
            <stop offset="0.8" stopColor="#c4b5fd" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${id}-segshade`} cx={cx} cy={cy} r={rIn} gradientUnits="userSpaceOnUse">
            <stop offset="0.2" stopColor="#fff" stopOpacity="0.3" />
            <stop offset="0.5" stopColor="#fff" stopOpacity="0.06" />
            <stop offset="0.78" stopColor="#000" stopOpacity="0" />
            <stop offset="1" stopColor="#000" stopOpacity="0.38" />
          </radialGradient>
          <radialGradient id={`${id}-bulboff`} fx="0.38" fy="0.34">
            <stop offset="0" stopColor="#fde68a" />
            <stop offset="1" stopColor="#92400e" />
          </radialGradient>
          <radialGradient id={`${id}-bulbon`}>
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="0.5" stopColor="#fff5c2" />
            <stop offset="1" stopColor="#fbbf24" />
          </radialGradient>
          <radialGradient id={`${id}-halo`}>
            <stop offset="0" stopColor="#fff7cc" stopOpacity="0.85" />
            <stop offset="0.4" stopColor="#fbbf24" stopOpacity="0.32" />
            <stop offset="1" stopColor="#fbbf24" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${id}-gem`} cx="0.5" cy="0.5" r="0.5" fx="0.36" fy="0.32">
            <stop offset="0" stopColor="#f5f3ff" />
            <stop offset="0.45" stopColor="#a78bfa" />
            <stop offset="1" stopColor="#4c1d95" />
          </radialGradient>
          <radialGradient id={`${id}-ruby`} cx="0.5" cy="0.5" r="0.5" fx="0.36" fy="0.32">
            <stop offset="0" stopColor="#ffe4e6" />
            <stop offset="0.45" stopColor="#f43f5e" />
            <stop offset="1" stopColor="#881337" />
          </radialGradient>
        </defs>
        <rect width={W} height={H} fill={u("bg")} />
        <path d={rays(cx, cy, badge ? 90 : 330, badge ? 12 : 20, badge ? 9 : 5.5)} fill={u("ray")} />
        <circle cx={cx} cy={cy} r={rOut * 1.7} fill={u("light")} />
        {!badge && (
          <>
            <Bokeh id={id} dots={[[34, 58, 18], [270, 70, 13], [268, 300, 26], [32, 300, 14]]} />
            <ellipse cx={cx} cy={cy + rOut + 18} rx={rOut * 0.95} ry="14" fill={u("shadow")} />
          </>
        )}
        <rect width={W} height={H} fill={u("vig")} />
      </Backdrop>
      <Glow v={v} box={[cx - rOut * 1.35, cy - rOut * 1.35, rOut * 2.7, rOut * 2.7]} />
      {/* Segments turn; everything else is fixed. */}
      <Layer v={v} box={segBox} className={s.spin} boost>
        {wheel.segments.map((seg) => (
          <path key={seg.d} d={seg.d} fill={seg.fill} />
        ))}
        <circle cx={cx} cy={cy} r={rIn} fill={u("segshade")} />
        <path d={wheel.separators} stroke="#f7d57e" strokeWidth={badge ? 0.9 : 1.6} />
        {!badge &&
          wheel.segments.map((seg) => {
            const [x, y] = polar(cx, cy, rIn * 0.68, seg.mid);
            return <path key={`s${seg.mid}`} d={star4(x, y, 6.5, 0.2)} fill="#fff" opacity="0.92" />;
          })}
        {!badge &&
          ringPoints(cx, cy, rIn - 5, wheel.segments.length, -90 - wheel.step / 2).map(([x, y]) => (
            <circle key={`p${x}-${y}`} cx={x} cy={y} r="2.4" fill={u("gold")} />
          ))}
      </Layer>
      <Layer v={v} box={rimBox}>
        <circle cx={cx} cy={cy} r={(rOut + rIn) / 2} fill="none" stroke={u("gold")} strokeWidth={rOut - rIn} />
        <circle cx={cx} cy={cy} r={rIn} fill="none" stroke="#4a2a03" strokeWidth={badge ? 1 : 1.6} />
        <circle cx={cx} cy={cy} r={rOut} fill="none" stroke="#3a2002" strokeWidth={badge ? 0.8 : 1.4} />
        {bulbs.map(([x, y]) => (
          <g key={`b${x}-${y}`}>
            <circle cx={x} cy={y} r={r2(bulbR * 1.3)} fill="#4a2c05" />
            <circle cx={x} cy={y} r={bulbR} fill={u("bulboff")} />
          </g>
        ))}
      </Layer>
      {bulbGroups.map((group, g) => (
        <Layer key={g} v={v} box={rimBox} className={groupClass[g]} boost>
          {group.map(([x, y]) => (
            <g key={`l${x}-${y}`}>
              <circle cx={x} cy={y} r={r2(bulbR * 2.4)} fill={u("halo")} />
              <circle cx={x} cy={y} r={bulbR} fill={u("bulbon")} />
            </g>
          ))}
        </Layer>
      ))}
      {/* Hub and pointer (fixed). */}
      <Layer v={v} box={rimBox}>
        <circle cx={cx} cy={cy} r={rHub} fill={u("gold")} />
        <circle cx={cx} cy={cy} r={r2(rHub * 0.64)} fill={u("gem")} stroke="#3b0764" strokeOpacity="0.5" strokeWidth={badge ? 0.5 : 1} />
        <circle cx={r2(cx - rHub * 0.2)} cy={r2(cy - rHub * 0.22)} r={r2(rHub * 0.16)} fill="#fff" opacity="0.8" />
        <g transform={`translate(${cx} ${r2(tip)}) scale(${pk})`}>
          <path d="M0 0L-12-24C-14-30-11-38 0-40C11-38 14-30 12-24Z" fill="#000" opacity="0.3" transform="translate(1.5 2.5)" />
          <path d="M0 0L-12-24C-14-30-11-38 0-40C11-38 14-30 12-24Z" fill={u("gold")} stroke="#7a4b0c" strokeWidth="1.2" strokeLinejoin="round" />
          <circle cx="0" cy="-28" r="5.6" fill={u("ruby")} stroke="#7a4b0c" strokeWidth="0.8" />
          <circle cx="-1.6" cy="-29.8" r="1.5" fill="#fff" opacity="0.85" />
        </g>
      </Layer>
      {!badge && (
        <>
          <Twinkle id={id} v={v} x={244} y={86} r={8} />
          <Twinkle id={id} v={v} x={54} y={120} r={6} delay={1} color="#ede9fe" />
          <Twinkle id={id} v={v} x={250} y={238} r={5} delay={2} />
        </>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */

const ART: Record<GameSlug, (props: ArtProps) => ReactNode> = {
  dice: DiceArt,
  coinflip: CoinArt,
  mines: MinesArt,
  roulette: RouletteArt,
  wheel: WheelArt,
};

/**
 * Artwork for a game. `cover` fills its parent (lobby tiles; the parent sets the size and
 * aspect ratio, the poster is cropped like object-fit: cover). `badge` is a small square for
 * page headers. `active` plays the livelier motion (tile hovered, round in progress).
 * Always decorative: aria-hidden.
 */
export default function GameArt({
  game,
  variant = "cover",
  active = false,
  className = "",
}: {
  game: GameSlug;
  variant?: "cover" | "badge";
  active?: boolean;
  className?: string;
}) {
  const id = `ga${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const root = useRef<HTMLDivElement | null>(null);

  // Speed the idle loops up (or back down) without restarting them: no jump in a turning wheel.
  useEffect(() => {
    const el = root.current;
    if (!el || typeof el.getAnimations !== "function") return;
    const frame = requestAnimationFrame(() => {
      for (const anim of el.getAnimations({ subtree: true })) {
        const target = anim.effect instanceof KeyframeEffect ? anim.effect.target : null;
        if (!target || !target.hasAttribute("data-boost")) continue;
        const rate = active ? BOOST : 1;
        if (typeof anim.updatePlaybackRate === "function") anim.updatePlaybackRate(rate);
        else anim.playbackRate = rate;
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [active]);

  // Hold still while scrolled out of view.
  useEffect(() => {
    const el = root.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        const last = entries[entries.length - 1];
        if (last) el.toggleAttribute("data-paused", !last.isIntersecting);
      },
      { rootMargin: "120px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const Art = ART[game] ?? ART.dice;
  // The drawing never depends on `active`, so toggling it only touches the root's attributes.
  const art = useMemo(() => <Art id={id} v={variant} />, [Art, id, variant]);
  const positioned = /(^|\s)(absolute|fixed|sticky|relative)(\s|$)/.test(className);
  const size = variant === "badge" ? "h-12 w-12 rounded-2xl" : "h-full w-full";
  return (
    <div
      ref={root}
      aria-hidden="true"
      data-game={game}
      data-active={active ? "" : undefined}
      className={`${s.root} ${positioned ? "" : "relative"} ${size} ${className}`}
    >
      <div className={`${s.stage} ${variant === "badge" ? s.square : ""}`}>
        {art}
      </div>
      <div className={s.sweep} />
      {variant === "badge" && <div className={s.edge} />}
    </div>
  );
}
