"use client";

import { useState, type ReactNode } from "react";
import { useT } from "@/i18n/LanguageProvider";
import { COUNTRIES, DEFAULT_COUNTRY, flagEmoji, type Country } from "@/lib/phone";

/**
 * Translated country name for the dial-code picker. `t()` returns the key when a
 * locale has no entry, so fall back to the English name from `src/lib/phone.ts`.
 */
function countryName(t: ReturnType<typeof useT>, country: Country): string {
  const key = `auth.countries.${country.iso}`;
  const translated = t(key);
  return translated === key ? country.name : translated;
}

export function FieldError({ id, children }: { id: string; children?: ReactNode }) {
  if (!children) return null;
  return (
    <p id={id} className="mt-1.5 flex items-start gap-1.5 text-sm text-red-700">
      <svg className="mt-0.5 h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" />
      </svg>
      <span>{children}</span>
    </p>
  );
}

export function FormAlert({ tone = "error", children }: { tone?: "error" | "warning"; children: ReactNode }) {
  const styles =
    tone === "error"
      ? "border-red-200 bg-red-50 text-red-800"
      : "border-amber-200 bg-amber-50 text-amber-900";
  return (
    <div role="alert" className={`mb-6 flex items-start gap-3 rounded-xl border p-3.5 text-sm leading-relaxed ${styles}`}>
      <svg className="mt-0.5 h-5 w-5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
      </svg>
      <div>{children}</div>
    </div>
  );
}

export function Spinner() {
  return <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true" />;
}

type PhoneFieldProps = {
  id: string;
  label: string;
  country: Country;
  onCountryChange: (country: Country) => void;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
  autoFocus?: boolean;
};

/** Country code picker + national number, styled as one input. */
export function PhoneField({ id, label, country, onCountryChange, value, onChange, error, hint, autoFocus }: PhoneFieldProps) {
  const t = useT();
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const describedBy = [error ? errorId : null, hint && !error ? hintId : null].filter(Boolean).join(" ") || undefined;

  return (
    <div>
      <label htmlFor={id} className="l-label">{label}</label>
      <div
        className={`flex min-h-12 overflow-hidden rounded-xl border bg-white shadow-sm shadow-metal-900/5 transition duration-150 focus-within:ring-4 ${
          error
            ? "border-red-400 focus-within:border-red-500 focus-within:ring-red-500/15"
            : "border-metal-200 focus-within:border-emerald-600 focus-within:ring-emerald-600/15"
        }`}
      >
        <div className="relative flex shrink-0 border-r border-metal-200">
          <select
            id={`${id}-country`}
            aria-label={t("auth.field.countryCode")}
            value={country.iso}
            onChange={(e) => onCountryChange(COUNTRIES.find((c) => c.iso === e.target.value) ?? DEFAULT_COUNTRY)}
            className="peer absolute inset-0 h-full w-full cursor-pointer opacity-0"
          >
            {COUNTRIES.map((c: Country) => (
              <option key={c.iso} value={c.iso}>
                {flagEmoji(c.iso)} {countryName(t, c)} (+{c.dial})
              </option>
            ))}
          </select>
          <span
            className="pointer-events-none flex items-center gap-1.5 pl-3.5 pr-2.5 text-metal-900 peer-focus-visible:bg-metal-50"
            aria-hidden="true"
          >
            <span className="text-lg leading-none">{flagEmoji(country.iso)}</span>
            <span className="text-[0.95rem] font-medium tabular-nums">+{country.dial}</span>
            <svg className="h-4 w-4 text-metal-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
            </svg>
          </span>
        </div>
        <input
          id={id}
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={country.iso === "CM" ? "6 90 12 34 56" : t("common.field.phone")}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          autoFocus={autoFocus}
          className="min-w-0 flex-1 bg-transparent px-3.5 py-3 text-metal-900 placeholder:text-metal-400 focus:outline-none tabular-nums"
        />
      </div>
      {hint && !error && <p id={hintId} className="mt-1.5 text-sm text-metal-500">{hint}</p>}
      <FieldError id={errorId}>{error}</FieldError>
    </div>
  );
}

type PasswordFieldProps = {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: "current-password" | "new-password";
  error?: string;
  hint?: string;
  placeholder?: string;
  labelAside?: ReactNode;
};

export function PasswordField({ id, label, value, onChange, autoComplete, error, hint, placeholder, labelAside }: PasswordFieldProps) {
  const t = useT();
  const [visible, setVisible] = useState(false);
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const describedBy = [error ? errorId : null, hint && !error ? hintId : null].filter(Boolean).join(" ") || undefined;

  return (
    <div>
      <div className="flex items-end justify-between gap-3">
        <label htmlFor={id} className="l-label">{label}</label>
        {labelAside}
      </div>
      <div className="relative">
        <input
          id={id}
          type={visible ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          placeholder={placeholder}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={`l-input min-h-12 pr-14 ${error ? "border-red-400 focus:border-red-500 focus:ring-red-500/15" : ""}`}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? t("auth.field.hidePassword") : t("auth.field.showPassword")}
          aria-pressed={visible}
          className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-xl text-metal-500 transition-colors hover:text-metal-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-600"
        >
          {visible ? (
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6} aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M3.98 8.223A10.477 10.477 0 001.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.45 10.45 0 0112 4.5c4.756 0 8.773 3.162 10.065 7.498a10.523 10.523 0 01-4.293 5.774M6.228 6.228L3 3m3.228 3.228l3.65 3.65m7.894 7.894L21 21m-3.228-3.228l-3.65-3.65m0 0a3 3 0 10-4.243-4.243m4.242 4.242L9.88 9.88" />
            </svg>
          ) : (
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6} aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
          )}
        </button>
      </div>
      {hint && !error && <p id={hintId} className="mt-1.5 text-sm text-metal-500">{hint}</p>}
      <FieldError id={errorId}>{error}</FieldError>
    </div>
  );
}
