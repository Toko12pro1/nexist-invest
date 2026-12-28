"use client";

import Link from "next/link";
import { Fragment, useEffect, useState, type ReactNode } from "react";
import NexisLogo from "@/components/brand/NexisLogo";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import ThemeToggle from "@/components/ThemeToggle";
import { useT } from "@/i18n/LanguageProvider";
import { createClient } from "@/lib/supabase/client";

/**
 * OWNER: replace this line with the operating company's legal identity
 * (registered name, RCCM number, registered address). It is shown on both
 * legal pages, in every language. Never publish invented details.
 */
export const COMPANY_IDENTITY = "[Raison sociale, RCCM, adresse — à compléter]";

/**
 * One block of a section, by key suffix under `legal.<doc>.sections.<id>.`:
 *   "p1"          a paragraph
 *   ["l1", "l2"]  a bullet list
 *   "@identity"   the company identity line above
 *   "@support"    the support contact set by the admin (Admin → Settings)
 *   "@limits"     a link to the responsible-gambling limits page
 * Strings may contain **bold** segments.
 */
export type LegalBlock = string | string[];
export type LegalSection = { id: string; blocks: LegalBlock[] };

type LegalDocumentProps = {
  doc: "privacy" | "risks";
  sections: LegalSection[];
  /** Optional highlighted box between the intro and the table of contents. */
  callout?: { titleKey: string; bodyKey: string };
};

const linkClass =
  "rounded-sm font-medium text-emerald-700 underline decoration-emerald-600/30 underline-offset-2 hover:text-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600";

/** Renders `**bold**` segments; everything else is plain text. */
function inline(text: string): ReactNode {
  const parts = text.split("**");
  if (parts.length < 3) return text;
  return parts.map((part: string, i: number) =>
    i % 2 === 1 ? (
      <strong key={i} className="font-semibold text-metal-900">
        {part}
      </strong>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    )
  );
}

export default function LegalDocument({ doc, sections, callout }: LegalDocumentProps) {
  const t = useT();
  const [supportContact, setSupportContact] = useState("");

  // Same public setting the landing footer and the login help read.
  useEffect(() => {
    let cancelled = false;
    try {
      createClient()
        .from("site_settings")
        .select("value")
        .eq("key", "support_contact")
        .maybeSingle()
        .then(({ data }: { data: { value?: unknown } | null }) => {
          if (!cancelled) setSupportContact(String(data?.value ?? "").trim());
        });
    } catch {
      // Supabase not configured: the fallback sentence is shown instead.
    }
    return () => {
      cancelled = true;
    };
  }, []);

  const base = `legal.${doc}`;
  const other = doc === "privacy" ? "risks" : "privacy";

  function renderBlock(sectionId: string, block: LegalBlock, index: number): ReactNode {
    const prefix = `${base}.sections.${sectionId}.`;

    if (Array.isArray(block)) {
      return (
        <ul key={index} className="mt-4 list-disc space-y-2.5 pl-5 marker:text-metal-400">
          {block.map((key: string) => (
            <li key={key} className="pl-1">
              {inline(t(prefix + key))}
            </li>
          ))}
        </ul>
      );
    }

    if (block === "@identity") {
      return (
        <p
          key={index}
          className="mt-4 rounded-xl border border-dashed border-amber-400 bg-amber-50 px-4 py-3 font-medium text-amber-900"
        >
          {COMPANY_IDENTITY}
        </p>
      );
    }

    if (block === "@support") {
      return supportContact ? (
        <div key={index} className="mt-4 rounded-xl bg-metal-50 px-4 py-3 ring-1 ring-metal-100">
          <div className="text-xs font-semibold uppercase tracking-[0.14em] text-metal-500">
            {t("legal.common.supportTitle")}
          </div>
          <p className="mt-1 whitespace-pre-line font-medium text-metal-900">{supportContact}</p>
        </div>
      ) : (
        <p key={index} className="mt-4">
          {t("legal.common.supportFallback")}
        </p>
      );
    }

    if (block === "@limits") {
      return (
        <p key={index} className="mt-4">
          <Link href="/limits" className={linkClass}>
            {t("legal.common.limitsLink")}
          </Link>
        </p>
      );
    }

    return (
      <p key={index} className="mt-4">
        {inline(t(prefix + block))}
      </p>
    );
  }

  return (
    <div className="theme-light theme-public min-h-screen">
      <header className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-5 sm:px-6">
        <Link
          href="/"
          aria-label={t("legal.common.homeAria")}
          className="inline-block rounded-lg focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-600/25"
        >
          <NexisLogo tone="graphite" className="w-32 sm:w-36" />
        </Link>
        {/* Same controls, same order as the landing header; always visible (no menu here). */}
        <div className="flex items-center gap-2 sm:gap-3">
          <LanguageSwitcher />
          <ThemeToggle />
        </div>
      </header>

      <main className="mx-auto w-full max-w-[70ch] px-4 pb-20 pt-8 sm:pt-12">
        <p className="l-eyebrow">{t("legal.common.eyebrow")}</p>
        <h1 className="mt-3 text-3xl font-semibold leading-tight tracking-tight text-metal-900 sm:text-4xl">
          {t(`${base}.title`)}
        </h1>
        <p className="mt-3 text-sm text-metal-500">{t("legal.common.lastUpdated")}</p>
        <p className="mt-6 text-[1.0625rem] leading-relaxed text-metal-700">{inline(t(`${base}.intro`))}</p>

        {callout && (
          <div className="mt-8 rounded-2xl border border-amber-200 bg-amber-50 p-5 sm:p-6">
            <h2 className="text-base font-semibold text-amber-950">{t(callout.titleKey)}</h2>
            <p className="mt-2 leading-relaxed text-amber-900">{inline(t(callout.bodyKey))}</p>
          </div>
        )}

        <nav aria-label={t("legal.common.tocTitle")} className="l-card mt-8 p-5 sm:p-6">
          <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-metal-500">
            {t("legal.common.tocTitle")}
          </h2>
          <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm marker:text-metal-400">
            {sections.map((section: LegalSection) => (
              <li key={section.id} className="pl-1">
                <a href={`#${section.id}`} className={linkClass}>
                  {t(`${base}.sections.${section.id}.title`)}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <div className="mt-4 text-[0.98rem] leading-relaxed text-metal-700">
          {sections.map((section: LegalSection, i: number) => (
            <section key={section.id} id={section.id} aria-labelledby={`${section.id}-title`} className="scroll-mt-6 pt-10">
              <h2 id={`${section.id}-title`} className="text-xl font-semibold tracking-tight text-metal-900">
                <span className="mr-2 tabular-nums text-metal-400">{i + 1}.</span>
                {t(`${base}.sections.${section.id}.title`)}
              </h2>
              {section.blocks.map((block: LegalBlock, index: number) => renderBlock(section.id, block, index))}
            </section>
          ))}
        </div>

        <div className="mt-14 flex flex-col gap-3 border-t border-metal-200 pt-6 text-sm sm:flex-row sm:items-center sm:justify-between">
          <Link href={`/legal/${other}`} className={linkClass}>
            {t(`legal.common.${other}Link`)}
          </Link>
          <Link href="/" className={linkClass}>
            {t("legal.common.backHome")}
          </Link>
        </div>
      </main>
    </div>
  );
}
