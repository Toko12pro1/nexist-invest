"use client";

import Link from "next/link";
import NexisLogo from "@/components/brand/NexisLogo";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import { useT } from "@/i18n/LanguageProvider";
import { PHOTO_CREDITS, type PhotoCredit } from "@/lib/photo-credits";

const linkClass =
  "rounded-sm text-sm text-metal-600 transition-colors hover:text-metal-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/40";

type FooterLink = { href: string; key: string };

/* Same targets as the header: "/#…" also works from /markets, and stays a same-page jump on the home page. */
const EXPLORE: FooterLink[] = [
  { href: "/#how-it-works", key: "common.nav.howItWorks" },
  { href: "/#machines", key: "common.nav.machines" },
  { href: "/#renewable-energy", key: "common.nav.renewableEnergy" },
  { href: "/markets", key: "common.nav.markets" },
  { href: "/#faq", key: "common.nav.faq" },
];

const ACCOUNT: FooterLink[] = [
  { href: "/register", key: "common.action.openAccount" },
  { href: "/login", key: "common.action.signIn" },
];

const LEGAL: FooterLink[] = [
  { href: "/legal/risks", key: "legal.common.risksLink" },
  { href: "/legal/privacy", key: "legal.common.privacyLink" },
];

/** supportContact is set by the admin in Settings; the Contact column stays hidden until then. */
export default function Footer({ supportContact = "" }: { supportContact?: string }) {
  const t = useT();
  const year = new Date().getFullYear();

  return (
    <footer className="border-t border-metal-100 bg-white">
      <div className="mx-auto max-w-7xl px-4 pb-10 pt-16 sm:px-6 lg:px-8">
        <div className="grid gap-12 md:grid-cols-12">
          <div className="md:col-span-4">
            <NexisLogo tone="graphite" className="w-[150px]" />
            <p className="mt-5 max-w-sm text-sm leading-relaxed text-metal-600">{t("landing.footer.blurb")}</p>
            <LanguageSwitcher className="mt-6 inline-block" />
          </div>

          <nav aria-label={t("landing.footer.navAria")} className="grid grid-cols-2 gap-8 sm:grid-cols-3 md:col-span-5">
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-metal-500">
                {t("landing.footer.explore")}
              </h2>
              <ul className="mt-4 space-y-3">
                {EXPLORE.map((link: FooterLink) => (
                  <li key={link.href}>
                    <a href={link.href} className={linkClass}>
                      {t(link.key)}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-metal-500">
                {t("landing.footer.account")}
              </h2>
              <ul className="mt-4 space-y-3">
                {ACCOUNT.map((link: FooterLink) => (
                  <li key={link.href}>
                    <Link href={link.href} className={linkClass}>
                      {t(link.key)}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-metal-500">
                {t("legal.common.footerTitle")}
              </h2>
              <ul className="mt-4 space-y-3">
                {LEGAL.map((link: FooterLink) => (
                  <li key={link.href}>
                    <Link href={link.href} className={linkClass}>
                      {t(link.key)}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </nav>

          {supportContact && (
            <div className="md:col-span-3">
              <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-metal-500">
                {t("landing.footer.contact")}
              </h2>
              <p className="mt-4 whitespace-pre-line text-sm leading-relaxed text-metal-600">{supportContact}</p>
            </div>
          )}
        </div>

        <div className="mt-14 rounded-2xl bg-metal-50 p-5 ring-1 ring-metal-100 sm:p-6">
          <h2 className="text-sm font-semibold text-metal-900">{t("landing.footer.riskTitle")}</h2>
          <p className="mt-2 text-xs leading-relaxed text-metal-600 sm:text-sm">{t("landing.footer.riskBody")}</p>
        </div>

        <div className="mt-10 flex flex-col gap-4 border-t border-metal-100 pt-6 text-xs text-metal-500 sm:flex-row sm:items-start sm:justify-between">
          <p>{t("landing.footer.copyright", { year })}</p>
          <p className="leading-relaxed sm:max-w-md sm:text-right">
            Photos (Wikimedia Commons):{" "}
            {PHOTO_CREDITS.map((credit: PhotoCredit, i: number) => (
              <span key={credit.file}>
                {i > 0 && ", "}
                <a
                  href={credit.sourceUrl}
                  title={credit.title}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-sm underline decoration-metal-300 underline-offset-2 hover:text-metal-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/40"
                >
                  {credit.author}
                </a>{" "}
                ({credit.license})
              </span>
            ))}
          </p>
        </div>
      </div>
    </footer>
  );
}
