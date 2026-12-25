import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";

/** useLayoutEffect in the browser, useEffect on the server (where neither runs). */
export const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

const noopSubscribe = (): (() => void) => () => {};
const onClient = (): boolean => true;
const onServer = (): boolean => false;

/**
 * True when this component was first rendered in the browser, false when it was
 * hydrated from server HTML. Server HTML has already been painted, so it must never
 * be hidden to replay an entrance (that would flash); client-created content has not
 * been painted yet and can start hidden.
 */
export function useCreatedOnClient(): boolean {
  const isClient = useSyncExternalStore(noopSubscribe, onClient, onServer);
  return useRef(isClient).current;
}

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

type Handler = (entry: IntersectionObserverEntry) => void;

const handlers = new WeakMap<Element, Handler>();
let shared: IntersectionObserver | null = null;

export function canObserve(): boolean {
  return typeof window !== "undefined" && "IntersectionObserver" in window;
}

/**
 * One IntersectionObserver for every scroll-triggered element on the page (cheaper
 * than one per element on low-end phones). Returns a function that stops watching.
 */
export function watchIntersection(el: Element, handler: Handler): () => void {
  if (!shared) {
    shared = new IntersectionObserver(
      (entries: IntersectionObserverEntry[]) => {
        for (const entry of entries) handlers.get(entry.target)?.(entry);
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0 }
    );
  }
  const observer = shared;
  handlers.set(el, handler);
  observer.observe(el);
  return () => {
    handlers.delete(el);
    observer.unobserve(el);
  };
}
