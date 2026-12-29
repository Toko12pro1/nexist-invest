"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FocusEvent as ReactFocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { createClient } from "@/lib/supabase/client";
import { useT } from "@/i18n/LanguageProvider";
import { formatDate } from "@/lib/utils";
import { asAnnouncementKind, type AnnouncementKind } from "./kinds";
import styles from "./AnnouncementTicker.module.css";

/**
 * Announcement ticker ("flyer bar") at the top of the logged-in app: announcements
 * scroll right to left one after another; tap one to read it in full.
 *
 * - Data: announcements with show_in_ticker, highest priority first, then newest
 *   (migration 0015). Row visibility (published, not expired, audience) is enforced
 *   by the announcements_select policy; the same publish/expiry filters are repeated
 *   in the query because an admin's policy returns every row. Until 0015 is applied
 *   the new columns do not exist, so the query falls back to the old columns.
 * - Motion: one Web Animation translating a duplicated track by one copy's width, so
 *   the loop is seamless; its duration is width / SPEED, so the speed is the same for
 *   short and long texts. It runs on the compositor (transform only) and pauses on
 *   hover, keyboard focus, touch, the pause button, an open announcement, or when the
 *   strip is scrolled out of view. A finger or mouse can drag it sideways.
 * - prefers-reduced-motion: nothing moves; one announcement at a time with
 *   previous / next buttons.
 * - Renders nothing while loading or when there is nothing to show (no empty strip).
 *   When every announcement is dismissible, × hides the strip for the browser
 *   session until a new announcement arrives.
 */

type TickerItem = {
  id: string;
  title: string;
  body: string;
  kind: AnnouncementKind;
  publish_at: string;
  expires_at: string | null;
  dismissible: boolean;
};

/** Scroll speed, px per second, whatever the length of the texts. */
const SPEED = 50;
const REFRESH_MS = 5 * 60_000;
/** After a touch, the strip waits this long before moving again. */
const TOUCH_RESUME_MS = 1800;
/** A pointer that moves less than this is a tap, not a drag. */
const DRAG_THRESHOLD_PX = 6;
/** Room left of a keyboard-focused item when it is brought into view (the edge fade is 24px). */
const FOCUS_INSET_PX = 28;
const DISMISS_KEY = "nx-ticker-dismissed";

function toItem(row: Record<string, unknown>): TickerItem {
  return {
    id: String(row.id),
    title: String(row.title ?? ""),
    body: String(row.body ?? ""),
    kind: asAnnouncementKind(row.kind),
    publish_at: String(row.publish_at ?? ""),
    expires_at: typeof row.expires_at === "string" ? row.expires_at : null,
    dismissible: row.dismissible !== false,
  };
}

async function fetchTickerItems(): Promise<TickerItem[]> {
  const supabase = createClient();
  const nowIso = new Date().toISOString();
  const full = await supabase
    .from("announcements")
    .select("id, title, body, kind, priority, publish_at, expires_at, dismissible")
    .eq("show_in_ticker", true)
    .lte("publish_at", nowIso)
    .or(`expires_at.is.null,expires_at.gt.${nowIso}`)
    .order("priority", { ascending: false })
    .order("publish_at", { ascending: false })
    .limit(10);
  if (!full.error) return (full.data || []).map((row: Record<string, unknown>) => toItem(row));

  // Database without migration 0015: old columns only. The old policy does not apply
  // the audience, so machine-holder announcements stay off the strip until then.
  const legacy = await supabase
    .from("announcements")
    .select("id, title, body, publish_at, dismissible")
    .lte("publish_at", nowIso)
    .eq("audience", "all")
    .order("publish_at", { ascending: false })
    .limit(10);
  if (legacy.error) return [];
  return (legacy.data || []).map((row: Record<string, unknown>) => toItem(row));
}

function sameItems(a: TickerItem[], b: TickerItem[]): boolean {
  return a.length === b.length && a.every((item: TickerItem, i: number) => JSON.stringify(item) === JSON.stringify(b[i]));
}

function animationTime(anim: Animation): number {
  const value = Number(anim.currentTime ?? 0);
  return Number.isFinite(value) ? value : 0;
}

/* ---------------------------------------------------------------- icons ---- */

function Svg({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

function MegaphoneIcon() {
  return (
    <Svg>
      <path d="M10.34 15.84c-.688-.06-1.386-.09-2.09-.09H7.5a4.5 4.5 0 110-9h.75c.704 0 1.402-.03 2.09-.09m0 9.18c.253.962.584 1.892.985 2.783.247.55.06 1.21-.463 1.511l-.657.38c-.551.318-1.26.117-1.527-.461a20.845 20.845 0 01-1.44-4.282m3.102.069a18.03 18.03 0 01-.59-4.59c0-1.586.205-3.124.59-4.59m0 9.18a23.848 23.848 0 018.835 2.535M10.34 6.66a23.847 23.847 0 008.835-2.535m0 0A23.74 23.74 0 0018.795 3m.38 1.125a23.91 23.91 0 011.014 5.395m-1.014 8.855c-.118.38-.245.754-.38 1.125m.38-1.125a23.91 23.91 0 001.014-5.395m0-3.46c.495.413.811 1.035.811 1.73 0 .695-.316 1.317-.811 1.73m0-3.46a24.347 24.347 0 010 3.46" />
    </Svg>
  );
}

function PauseIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <rect x="6.5" y="5" width="3.6" height="14" rx="1.2" />
      <rect x="13.9" y="5" width="3.6" height="14" rx="1.2" />
    </svg>
  );
}

function PlayIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M8 5.6c0-.8.86-1.3 1.56-.9l9.1 5.5a1 1 0 010 1.7l-9.1 5.5A1.05 1.05 0 018 16.5V5.6z" />
    </svg>
  );
}

function ChevronIcon({ dir }: { dir: "left" | "right" }) {
  return <Svg>{dir === "left" ? <path d="M15 5l-7 7 7 7" /> : <path d="M9 5l7 7-7 7" />}</Svg>;
}

function CloseIcon() {
  return <Svg><path d="M6 18L18 6M6 6l12 12" /></Svg>;
}

function SparkleIcon() {
  return (
    <svg className={styles.sparkle} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 1.5l2.6 7.9 7.9 2.6-7.9 2.6L12 22.5l-2.6-7.9L1.5 12l7.9-2.6L12 1.5z" />
    </svg>
  );
}

function KindChip({ kind, label }: { kind: AnnouncementKind; label: string }) {
  return (
    <span className={`${styles.k} ${styles.chip}`} data-kind={kind}>
      {kind === "festive" ? <SparkleIcon /> : <span className={styles.chipDot} aria-hidden="true" />}
      {label}
    </span>
  );
}

/* --------------------------------------------------------------- dialog ---- */

function AnnouncementDialog({ item, onClose }: { item: TickerItem; onClose: () => void }) {
  const t = useT();
  const titleId = useId();
  const bodyId = useId();
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    closeRef.current?.focus({ preventScroll: true });
    const root = document.documentElement;
    const previousOverflow = root.style.overflow;
    root.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      root.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  // Keep Tab inside the dialog.
  function trapTab(e: ReactKeyboardEvent<HTMLDivElement>) {
    if (e.key !== "Tab") return;
    const nodes = sheetRef.current?.querySelectorAll<HTMLElement>("button, [href], [tabindex]:not([tabindex='-1'])");
    if (!nodes || nodes.length === 0) return;
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || active === sheetRef.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  }

  const kindLabel = t(`app.ticker.kind.${item.kind}`);
  let meta = item.publish_at ? t("app.ticker.published", { date: formatDate(item.publish_at) }) : "";
  if (item.expires_at) meta += `${meta ? " · " : ""}${t("app.ticker.until", { date: formatDate(item.expires_at) })}`;

  return (
    <div
      className={styles.scrim}
      role="presentation"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        tabIndex={-1}
        data-kind={item.kind}
        className={`${styles.k} ${styles.sheet}`}
        onKeyDown={trapTab}
      >
        <span className={styles.grabber} aria-hidden="true" />
        <div className={styles.sheetHead}>
          <span className={styles.sheetIcon} aria-hidden="true"><MegaphoneIcon /></span>
          <div className={styles.sheetMetaWrap}>
            <KindChip kind={item.kind} label={kindLabel} />
            {meta && <span className={styles.sheetMeta}>{meta}</span>}
          </div>
          <button ref={closeRef} type="button" className={styles.ctrl} onClick={onClose} aria-label={t("common.action.close")}>
            <CloseIcon />
          </button>
        </div>
        <h2 id={titleId} className={styles.sheetTitle}>{item.title}</h2>
        <p id={bodyId} className={styles.sheetBody}>{item.body}</p>
        <div className={styles.sheetFoot}>
          <button type="button" onClick={onClose} className="btn-secondary w-full">
            {t("common.action.close")}
          </button>
        </div>
      </div>
    </div>
  );
}

/* --------------------------------------------------------------- ticker ---- */

export default function AnnouncementTicker() {
  const t = useT();
  const [items, setItems] = useState<TickerItem[]>([]);
  const [dismissedSig, setDismissedSig] = useState<string | null>(null);
  const [reduced, setReduced] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const [hovering, setHovering] = useState(false);
  const [focusWithin, setFocusWithin] = useState(false);
  const [touchHold, setTouchHold] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [offscreen, setOffscreen] = useState(false);
  const [openItem, setOpenItem] = useState<TickerItem | null>(null);
  const [index, setIndex] = useState(0);
  const [reps, setReps] = useState(1);

  const barRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const copyRef = useRef<HTMLDivElement | null>(null);
  const animRef = useRef<Animation | null>(null);
  const durationRef = useRef(0);
  const savedOffsetRef = useRef(0);
  const pausedRef = useRef(false);
  const dragRef = useRef<{ id: number; startX: number; lastX: number; moved: boolean; touch: boolean } | null>(null);
  const suppressClickRef = useRef(false);
  const touchTimerRef = useRef<number | undefined>(undefined);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  const sig = items.map((item: TickerItem) => item.id).join(",");
  const visible = items.length > 0 && dismissedSig !== sig;
  const canDismiss = items.length > 0 && items.every((item: TickerItem) => item.dismissible);
  const paused = userPaused || hovering || focusWithin || touchHold || dragging || offscreen || openItem !== null;

  // Load now, then every few minutes while the tab is visible (the layout, and so the
  // ticker, stays mounted across page changes).
  useEffect(() => {
    let alive = true;
    let lastLoad = 0;
    const load = () => {
      lastLoad = Date.now();
      fetchTickerItems()
        .then((next: TickerItem[]) => {
          if (alive) setItems((prev: TickerItem[]) => (sameItems(prev, next) ? prev : next));
        })
        .catch(() => {});
    };
    load();
    try {
      setDismissedSig(window.sessionStorage.getItem(DISMISS_KEY));
    } catch {
      // Storage blocked: dismissing just lasts until the page is reloaded.
    }
    const onVisibility = () => {
      if (document.visibilityState === "visible" && Date.now() - lastLoad > REFRESH_MS) load();
    };
    document.addEventListener("visibilitychange", onVisibility);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, REFRESH_MS);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", onVisibility);
      window.clearInterval(timer);
      window.clearTimeout(touchTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener?.("change", update);
    return () => mq.removeEventListener?.("change", update);
  }, []);

  // Out of view (scrolled past, the bar is not sticky): stop the animation entirely.
  useEffect(() => {
    if (!visible) return;
    const el = barRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((entries: IntersectionObserverEntry[]) => {
      const entry = entries[entries.length - 1];
      if (entry) setOffscreen(!entry.isIntersecting);
    });
    io.observe(el);
    return () => io.disconnect();
  }, [visible]);

  // Declared before the animation effect so a freshly built animation sees the current state.
  useEffect(() => {
    pausedRef.current = paused;
    const anim = animRef.current;
    if (!anim) return;
    if (paused) anim.pause();
    else anim.play();
  }, [paused]);

  // Build the marquee: copy A holds the announcements `reps` times, enough to be at least
  // as wide as the window; copy B repeats copy A, so translating by copy A's width loops
  // without a seam. Rebuilt when the window or the text width changes (fonts, language).
  useEffect(() => {
    if (reduced || !visible) return;
    const viewport = viewportRef.current;
    const track = trackRef.current;
    const copy = copyRef.current;
    if (!viewport || !track || !copy || typeof track.animate !== "function") return;

    let width = 0;
    const build = () => {
      const w = copy.getBoundingClientRect().width;
      if (w <= 0) return;
      const needed = Math.max(1, Math.ceil(viewport.clientWidth / (w / reps)));
      if (needed !== reps) {
        setReps(needed);
        return;
      }
      if (animRef.current && Math.abs(w - width) < 0.5) return;
      if (animRef.current) {
        savedOffsetRef.current = (animationTime(animRef.current) / 1000) * SPEED;
        animRef.current.cancel();
      }
      width = w;
      const duration = (w / SPEED) * 1000;
      const anim = track.animate(
        [{ transform: "translate3d(0, 0, 0)" }, { transform: `translate3d(${-w}px, 0, 0)` }],
        { duration, iterations: Infinity, easing: "linear" }
      );
      anim.currentTime = (((savedOffsetRef.current % w) + w) % w / SPEED) * 1000;
      animRef.current = anim;
      durationRef.current = duration;
      if (pausedRef.current) anim.pause();
    };

    build();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => build());
    ro?.observe(viewport);
    ro?.observe(copy);
    return () => {
      ro?.disconnect();
      const anim = animRef.current;
      if (anim) {
        savedOffsetRef.current = (animationTime(anim) / 1000) * SPEED;
        anim.cancel();
      }
      animRef.current = null;
    };
  }, [reduced, visible, sig, reps]);

  /** Move the strip by px (positive = content goes left), wrapping around the loop. */
  const shiftBy = useCallback((px: number) => {
    const anim = animRef.current;
    const duration = durationRef.current;
    if (!anim || !duration) return;
    const next = animationTime(anim) + (px / SPEED) * 1000;
    anim.currentTime = ((next % duration) + duration) % duration;
  }, []);

  /* ---- pointer: hover pauses (mouse), touch holds, drag scrubs ---- */

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const touch = e.pointerType !== "mouse";
    dragRef.current = { id: e.pointerId, startX: e.clientX, lastX: e.clientX, moved: false, touch };
    if (touch) {
      window.clearTimeout(touchTimerRef.current);
      setTouchHold(true);
    }
  }

  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.id !== e.pointerId) return;
    if (!drag.moved) {
      if (Math.abs(e.clientX - drag.startX) < DRAG_THRESHOLD_PX) return;
      drag.moved = true;
      setDragging(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Pointer already gone; the drag simply ends.
      }
    }
    shiftBy(drag.lastX - e.clientX);
    drag.lastX = e.clientX;
  }

  function endPointer(e: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.id !== e.pointerId) return;
    dragRef.current = null;
    if (drag.moved) {
      // The click that follows a drag must not open an announcement.
      suppressClickRef.current = true;
      window.setTimeout(() => { suppressClickRef.current = false; }, 0);
      setDragging(false);
    }
    if (drag.touch) {
      window.clearTimeout(touchTimerRef.current);
      touchTimerRef.current = window.setTimeout(() => setTouchHold(false), TOUCH_RESUME_MS);
    }
  }

  /* ---- keyboard focus: pause and bring the focused announcement into view ---- */

  function onFocusIn(e: ReactFocusEvent<HTMLDivElement>) {
    const el = e.target as HTMLElement;
    let keyboard = true;
    try {
      keyboard = el.matches(":focus-visible");
    } catch {
      // Old browser without :focus-visible: treat as keyboard focus.
    }
    if (!keyboard) return;
    setFocusWithin(true);
    const anim = animRef.current;
    const duration = durationRef.current;
    if (anim && duration && el.offsetParent === trackRef.current) {
      const x = Math.max(0, el.offsetLeft - FOCUS_INSET_PX);
      anim.currentTime = (((x / SPEED) * 1000) % duration + duration) % duration;
    }
  }

  function onFocusOut(e: ReactFocusEvent<HTMLDivElement>) {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocusWithin(false);
  }

  /* ---- open / close / dismiss ---- */

  function openFrom(target: HTMLElement, item: TickerItem) {
    if (suppressClickRef.current) return;
    returnFocusRef.current = target;
    setOpenItem(item);
  }

  const closeDialog = useCallback(() => {
    setOpenItem(null);
    const target = returnFocusRef.current;
    window.requestAnimationFrame(() => target?.focus({ preventScroll: true }));
  }, []);

  function dismiss() {
    try {
      window.sessionStorage.setItem(DISMISS_KEY, sig);
    } catch {
      // Storage blocked: hidden until the page is reloaded.
    }
    setDismissedSig(sig);
  }

  if (!visible) return null;

  const current = items[Math.min(index, items.length - 1)];
  const leadKind = reduced ? current.kind : items[0].kind;
  const kindLabel = (kind: AnnouncementKind) => t(`app.ticker.kind.${kind}`);

  const renderSet = (key: number, hidden: boolean) => (
    <span key={key} className={styles.set} aria-hidden={hidden || undefined}>
      {items.map((item: TickerItem) => (
        <span key={item.id} className={styles.cell}>
          <button
            type="button"
            tabIndex={hidden ? -1 : undefined}
            className={styles.item}
            onClick={(e) => openFrom(e.currentTarget, item)}
          >
            <KindChip kind={item.kind} label={kindLabel(item.kind)} />
            <span className={styles.title}>{item.title}</span>
          </button>
          <span className={styles.sep} aria-hidden="true" />
        </span>
      ))}
    </span>
  );

  return (
    <>
      <div
        ref={barRef}
        role="region"
        aria-label={t("app.ticker.label")}
        data-kind={leadKind}
        className={`${styles.k} ${styles.bar}`}
      >
        <div className={styles.badge}>
          <span className={styles.badgeIcon} aria-hidden="true"><MegaphoneIcon /></span>
          <span className={styles.badgeLabel}>{t("app.ticker.label")}</span>
          <span className={styles.badgeDivider} aria-hidden="true" />
        </div>

        {reduced ? (
          <div className={styles.single} aria-live="polite">
            <button type="button" className={styles.item} onClick={(e) => openFrom(e.currentTarget, current)}>
              <KindChip kind={current.kind} label={kindLabel(current.kind)} />
              <span className={styles.title}>{current.title}</span>
            </button>
          </div>
        ) : (
          <div
            ref={viewportRef}
            className={`${styles.viewport} ${dragging ? styles.dragging : ""}`}
            onPointerEnter={(e) => { if (e.pointerType === "mouse") setHovering(true); }}
            onPointerLeave={(e) => { if (e.pointerType === "mouse") setHovering(false); }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endPointer}
            onPointerCancel={endPointer}
            onFocus={onFocusIn}
            onBlur={onFocusOut}
          >
            <div ref={trackRef} className={styles.track}>
              <div ref={copyRef} className={styles.copy}>
                {Array.from({ length: reps }, (_: unknown, r: number) => renderSet(r, r > 0))}
              </div>
              <div className={styles.copy} aria-hidden="true">
                {Array.from({ length: reps }, (_: unknown, r: number) => renderSet(reps + r, true))}
              </div>
            </div>
          </div>
        )}

        <div className={styles.controls}>
          {reduced ? (
            items.length > 1 && (
              <>
                <span className={styles.counter}>
                  {t("app.ticker.counter", { current: Math.min(index, items.length - 1) + 1, total: items.length })}
                </span>
                <button
                  type="button"
                  className={styles.ctrl}
                  aria-label={t("app.ticker.previous")}
                  onClick={() => setIndex((i: number) => (Math.min(i, items.length - 1) - 1 + items.length) % items.length)}
                >
                  <ChevronIcon dir="left" />
                </button>
                <button
                  type="button"
                  className={styles.ctrl}
                  aria-label={t("app.ticker.next")}
                  onClick={() => setIndex((i: number) => (Math.min(i, items.length - 1) + 1) % items.length)}
                >
                  <ChevronIcon dir="right" />
                </button>
              </>
            )
          ) : (
            <button
              type="button"
              className={styles.ctrl}
              aria-label={userPaused ? t("app.ticker.play") : t("app.ticker.pause")}
              onClick={() => setUserPaused((p: boolean) => !p)}
            >
              {userPaused ? <PlayIcon /> : <PauseIcon />}
            </button>
          )}
          {canDismiss && (
            <button type="button" className={styles.ctrl} aria-label={t("app.ticker.dismiss")} onClick={dismiss}>
              <CloseIcon />
            </button>
          )}
        </div>
      </div>

      {openItem && <AnnouncementDialog item={openItem} onClose={closeDialog} />}
    </>
  );
}
