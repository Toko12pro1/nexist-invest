"use client";

import type { CSSProperties } from "react";
import { useT } from "@/i18n/LanguageProvider";
import styles from "./authMotion.module.css";

/* Small "lamps" that give the sign-in and sign-up forms live feedback.
   Lit lamps carry the global class `nx-lamp-on`, so a theme can strengthen the glow. */

export type ProgressLampItem = { key: string; label: string; done: boolean };

/** Sign-up: one lamp per requirement, lit emerald the moment it is met. */
export function ProgressLamps({ items }: { items: ProgressLampItem[] }) {
  const t = useT();

  return (
    <ul
      aria-label={t("auth.lamps.progressLabel")}
      className="grid grid-cols-4 gap-1 rounded-2xl border border-metal-200 bg-white/80 px-1.5 py-3 shadow-sm shadow-metal-900/5"
    >
      {items.map((item: ProgressLampItem) => (
        <li key={item.key} className="flex min-w-0 flex-col items-center gap-2">
          <span
            role="img"
            aria-label={t(item.done ? "auth.lamps.done" : "auth.lamps.todo", { label: item.label })}
            data-on={item.done}
            className={`${styles.lamp} h-3 w-3`}
          >
            <span aria-hidden="true" className={`${styles.halo} text-emerald-400`} />
            <span aria-hidden="true" className={`${styles.bulb} ${item.done ? "nx-lamp-on bg-emerald-500" : "bg-metal-200"}`} />
          </span>
          <span
            aria-hidden="true"
            className={`max-w-full truncate px-0.5 text-[11px] font-medium leading-tight transition-colors duration-300 ${
              item.done ? "text-emerald-700" : "text-metal-500"
            }`}
          >
            {item.label}
          </span>
        </li>
      ))}
    </ul>
  );
}

export type StatusLampState = "idle" | "typing" | "ready" | "error" | "submitting";

type StatusLampProps = {
  state: StatusLampState;
  /** 0 to 1: how much of the form is filled, so the typing glow brightens. */
  level?: number;
  /** Changes on every keystroke to replay a short flare. */
  tick?: number;
};

/** Sign-in: one larger status light beside the title. */
export function StatusLamp({ state, level = 0, tick = 0 }: StatusLampProps) {
  const t = useT();
  const bulb =
    state === "idle"
      ? "bg-metal-300"
      : state === "error"
        ? "bg-amber-500"
        : state === "typing"
          ? "bg-emerald-400"
          : "bg-emerald-500";
  const lit = state === "typing" || state === "ready" || state === "submitting";

  return (
    <span
      role="img"
      aria-label={t(`auth.lamps.status.${state}`)}
      data-state={state}
      style={{ "--lamp-level": Math.max(0, Math.min(1, level)) } as CSSProperties}
      className={`${styles.status} border border-metal-200 bg-gradient-to-b from-white to-metal-100 shadow-sm shadow-metal-900/10`}
    >
      <span aria-hidden="true" className={`${styles.statusHalo} ${styles.haloSilver} text-metal-400`} />
      <span aria-hidden="true" className={`${styles.statusHalo} ${styles.haloEmerald} text-emerald-400`} />
      <span aria-hidden="true" className={`${styles.statusHalo} ${styles.haloAmber} text-amber-400`} />
      {state === "typing" && tick > 0 && <span key={tick} aria-hidden="true" className={`${styles.flick} text-emerald-300`} />}
      <span aria-hidden="true" className={`${styles.statusBulb} ${bulb} ${lit ? "nx-lamp-on" : ""}`} />
    </span>
  );
}

/**
 * 0 = empty, 1 = weak (or shorter than `min`), 2 = fair, 3 = strong.
 * Steps: at least `min` characters; mixed case or a digit; 12+ characters or a symbol.
 */
export function passwordStrength(password: string, min: number): 0 | 1 | 2 | 3 {
  if (!password) return 0;
  if (password.length < min) return 1;
  const mixed = (/[a-z]/.test(password) && /[A-Z]/.test(password)) || /\d/.test(password);
  const long = password.length >= 12 || /[^A-Za-z0-9]/.test(password);
  return (1 + (mixed ? 1 : 0) + (long ? 1 : 0)) as 1 | 2 | 3;
}

const SEGMENT_TONE = { 1: "bg-red-500", 2: "bg-amber-500", 3: "bg-emerald-500" } as const;
const WORD_TONE = { 1: "text-red-700", 2: "text-amber-700", 3: "text-emerald-700" } as const;

/** Three-segment strength bar: red, then amber, then emerald. */
export function PasswordStrength({ password, min }: { password: string; min: number }) {
  const t = useT();
  const level = passwordStrength(password, min);
  const word =
    level === 0
      ? ""
      : password.length < min
        ? t("auth.lamps.strength.short")
        : t(`auth.lamps.strength.l${level}`);

  return (
    <div className="mt-2 flex items-center gap-3">
      <div className="flex flex-1 gap-1.5" aria-hidden="true">
        {[1, 2, 3].map((segment: number) => {
          const on = level >= segment;
          return (
            <span
              key={segment}
              className={`h-1.5 flex-1 rounded-full transition-colors duration-300 ${
                on && level > 0 ? SEGMENT_TONE[level as 1 | 2 | 3] : "bg-metal-200"
              } ${on && level === 3 ? "nx-lamp-on" : ""}`}
            />
          );
        })}
      </div>
      <span
        aria-hidden="true"
        className={`min-w-[5.5rem] shrink-0 whitespace-nowrap text-right text-xs font-medium transition-colors duration-300 ${
          level > 0 ? WORD_TONE[level as 1 | 2 | 3] : "text-metal-400"
        }`}
      >
        {word}
      </span>
      <span className="sr-only" aria-live="polite">
        {word ? t("auth.lamps.strength.aria", { level: word }) : ""}
      </span>
    </div>
  );
}
