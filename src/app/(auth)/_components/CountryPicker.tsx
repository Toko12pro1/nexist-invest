"use client";

import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent, type MouseEvent } from "react";
import { useT } from "@/i18n/LanguageProvider";
import { COUNTRIES, type Country } from "@/lib/phone";
import styles from "./authMotion.module.css";

type CountryPickerProps = {
  /** Id of the trigger button; the listbox and options derive their ids from it. */
  id: string;
  country: Country;
  onChange: (country: Country) => void;
  /** Translated country name. */
  getName: (country: Country) => string;
  /** Countries to offer (sign-up passes the admin-enabled ones). Defaults to all. */
  countries?: Country[];
};

/** Real flag image: Windows cannot render flag emoji. */
function Flag({ iso }: { iso: string }) {
  return (
    <img
      src={`/flags/${iso.toLowerCase()}.svg`}
      width={20}
      height={15}
      alt=""
      className="h-[15px] w-5 shrink-0 rounded-[2px] object-cover ring-1 ring-black/10"
      loading="lazy"
    />
  );
}

/** Combining accents (U+0300 to U+036F) left over after NFD normalisation. */
const COMBINING_MARKS = new RegExp(`[${String.fromCharCode(0x300)}-${String.fromCharCode(0x36f)}]`, "g");

/** Lowercase, accents removed, so "cote" finds "Côte d'Ivoire". */
function normalize(text: string): string {
  return text.normalize("NFD").replace(COMBINING_MARKS, "").toLowerCase().trim();
}

/**
 * Dial-code picker: a button that opens a searchable listbox.
 * Keyboard: arrows move, Enter picks, Escape closes and returns focus to the button.
 */
export default function CountryPicker({ id, country, onChange, getName, countries }: CountryPickerProps) {
  const all: Country[] = countries && countries.length > 0 ? countries : COUNTRIES;
  const t = useT();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = `${id}-listbox`;
  const optionId = (c: Country) => `${id}-option-${c.iso}`;

  const q = normalize(query);
  const digits = q.replace(/\D/g, "");
  const options = q
    ? all.filter(
        (c: Country) =>
          normalize(getName(c)).includes(q) ||
          normalize(c.name).includes(q) ||
          c.iso.toLowerCase() === q ||
          (digits.length > 0 && c.dial.startsWith(digits))
      )
    : all;
  const activeOption: Country | undefined = options[active];

  function openList() {
    setQuery("");
    setActive(Math.max(0, all.findIndex((c: Country) => c.iso === country.iso)));
    setOpen(true);
  }

  function close(returnFocus: boolean) {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  }

  function choose(c: Country) {
    onChange(c);
    close(true);
  }

  // Focus the search box as the popover opens.
  useEffect(() => {
    if (open) searchRef.current?.focus({ preventScroll: true });
  }, [open]);

  // Close on a press anywhere outside the picker.
  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  // Keep the active option visible inside the scroll list (never scrolls the page).
  useEffect(() => {
    if (!open) return;
    const list = listRef.current;
    const item = list?.children[active] as HTMLElement | undefined;
    if (!list || !item) return;
    if (item.offsetTop < list.scrollTop) list.scrollTop = item.offsetTop;
    else if (item.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight)
      list.scrollTop = item.offsetTop + item.offsetHeight - list.clientHeight;
  }, [active, open, query]);

  function onTriggerKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      openList();
    }
  }

  function onSearchKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    const count = options.length;
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        if (count) setActive((i: number) => (i + 1) % count);
        break;
      case "ArrowUp":
        e.preventDefault();
        if (count) setActive((i: number) => (i - 1 + count) % count);
        break;
      case "Enter":
        // Never submit the surrounding form from here.
        e.preventDefault();
        if (activeOption) choose(activeOption);
        break;
      case "Escape":
        e.preventDefault();
        e.stopPropagation();
        close(true);
        break;
      case "Tab":
        setOpen(false);
        break;
    }
  }

  return (
    <div ref={rootRef} className="relative flex">
      <button
        ref={triggerRef}
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={t("auth.picker.trigger", { country: getName(country), dial: country.dial })}
        onClick={() => (open ? close(false) : openList())}
        onKeyDown={onTriggerKeyDown}
        className="flex min-h-12 items-center gap-2 rounded-l-[11px] pl-3.5 pr-2.5 text-metal-900 transition-colors duration-150 hover:bg-metal-50 focus-visible:bg-metal-50 focus-visible:outline-none"
      >
        <Flag iso={country.iso} />
        <span className="text-[0.95rem] font-medium tabular-nums">+{country.dial}</span>
        <svg
          className={`h-4 w-4 text-metal-400 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
          aria-hidden="true"
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
        </svg>
      </button>

      <div
        data-open={open}
        className={`${styles.popover} nx-popover absolute left-0 top-full z-30 mt-2 w-[min(20rem,calc(100vw-2.5rem))] overflow-hidden rounded-2xl border border-metal-200 bg-white shadow-xl shadow-metal-900/15`}
      >
        <div className="border-b border-metal-100 p-2">
          <div className="relative">
            <svg
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-metal-400"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
              aria-hidden="true"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
            </svg>
            {/* text-base (16px) stops iOS zooming the page on focus. */}
            <input
              ref={searchRef}
              type="text"
              role="combobox"
              aria-expanded={open}
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={open && activeOption ? optionId(activeOption) : undefined}
              aria-label={t("auth.picker.search")}
              placeholder={t("auth.picker.search")}
              value={query}
              onChange={(e: ChangeEvent<HTMLInputElement>) => {
                setQuery(e.target.value);
                setActive(0);
              }}
              onKeyDown={onSearchKeyDown}
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              className="min-h-11 w-full rounded-lg border border-metal-200 bg-metal-50 pl-9 pr-3 text-base text-metal-900 placeholder:text-sm placeholder:text-metal-400 transition-colors duration-150 focus:border-emerald-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600/15"
            />
          </div>
        </div>

        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          aria-label={t("auth.picker.list")}
          className="relative max-h-64 overflow-y-auto overscroll-contain py-1"
        >
          {options.map((c: Country, i: number) => {
            const selected = c.iso === country.iso;
            return (
              <li
                key={c.iso}
                id={optionId(c)}
                role="option"
                aria-selected={selected}
                onPointerMove={() => {
                  if (i !== active) setActive(i);
                }}
                // Keep focus in the search box so the list stays keyboard-driven.
                onMouseDown={(e: MouseEvent<HTMLLIElement>) => e.preventDefault()}
                onClick={() => choose(c)}
                className={`flex min-h-11 cursor-pointer items-center gap-3 px-3 text-sm transition-colors duration-100 ${
                  i === active ? "bg-metal-50" : ""
                } ${selected ? "font-semibold text-metal-900" : "text-metal-700"}`}
              >
                <Flag iso={c.iso} />
                <span className="min-w-0 flex-1 truncate">{getName(c)}</span>
                <span className="tabular-nums text-metal-500">+{c.dial}</span>
                <svg
                  className={`h-4 w-4 shrink-0 ${selected ? "text-emerald-600" : "invisible"}`}
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2.2}
                  aria-hidden="true"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                </svg>
              </li>
            );
          })}
        </ul>
        {options.length === 0 && (
          <p role="status" className="px-3 pb-4 pt-2 text-sm text-metal-500">
            {t("auth.picker.noResults")}
          </p>
        )}
      </div>
    </div>
  );
}
