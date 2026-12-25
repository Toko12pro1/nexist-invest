"use client";

import { useT } from "@/i18n/LanguageProvider";

export default function SkipLink({ href = "#main" }: { href?: string }) {
  const t = useT();
  return (
    <a
      href={href}
      className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-metal-900 focus:shadow-lg focus:ring-2 focus:ring-emerald-600"
    >
      {t("common.a11y.skipToContent")}
    </a>
  );
}
