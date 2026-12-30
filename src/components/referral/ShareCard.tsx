"use client";

import { useEffect, useRef, useState } from "react";
import { useT } from "@/i18n/LanguageProvider";
import { ICONS, Icon, ToneTile } from "./parts";
import r from "./referral.module.css";

type CopyTarget = "link" | "code";
type CopyState = { target: CopyTarget; ok: boolean } | null;

/** Clipboard API where allowed, else the old textarea trick (older Android browsers). */
async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the fallback */
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "-1000px";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    area.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

/**
 * Copy button inside a well. `compact`: icon only on phones (the label stays for
 * assistive tech), so a long link keeps the width it needs; labelled from sm up.
 */
function CopyButton({ label, copied, onClick, compact = false }: { label: string; copied: boolean; onClick: () => void; compact?: boolean }) {
  const t = useT();
  const text = copied ? t("referral.common.copied") : label;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={compact ? text : undefined}
      className={`inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-xl text-sm font-semibold ring-1 transition duration-150 ease-out active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
        compact ? "px-0 sm:px-3.5" : "px-3.5"
      } ${copied ? "bg-emerald-50 text-emerald-800 ring-emerald-600/25" : "bg-white text-metal-800 ring-metal-200 hover:bg-metal-50 hover:ring-metal-300"}`}
    >
      <Icon d={copied ? ICONS.check : ICONS.copy} className="h-4.5 w-4.5" strokeWidth={copied ? 2.2 : 1.7} />
      <span className={compact ? "hidden sm:inline" : undefined} aria-hidden={compact ? true : undefined}>
        {text}
      </span>
    </button>
  );
}

/**
 * The personal invitation link (and, for ambassadors, the code): copy buttons,
 * WhatsApp share and the phone's own share sheet when the browser has one.
 */
export default function ShareCard({
  title,
  hint,
  link,
  message,
  code,
}: {
  title: string;
  hint: string;
  link: string;
  /** Text sent before the link (WhatsApp, share sheet). */
  message: string;
  /** Shown with its own copy button (ambassadors only; customers see only the link). */
  code?: string | null;
}) {
  const t = useT();
  const [copy, setCopy] = useState<CopyState>(null);
  const [canShare, setCanShare] = useState(false);
  const timer = useRef<number | null>(null);

  // Decided after mount, so the server HTML and the first client render agree.
  useEffect(() => {
    setCanShare(typeof navigator !== "undefined" && typeof navigator.share === "function");
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, []);

  async function onCopy(target: CopyTarget, text: string) {
    const ok = await copyText(text);
    setCopy({ target, ok });
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopy(null), ok ? 2200 : 6000);
  }

  async function onShare() {
    try {
      await navigator.share({ title: t("referral.common.shareTitle"), text: message, url: link });
    } catch {
      /* closed by the user, or not allowed: nothing to report */
    }
  }

  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(`${message}\n${link}`)}`;
  const shownLink = link.replace(/^https?:\/\//, "");
  const status = copy
    ? copy.ok
      ? t(copy.target === "code" ? "referral.common.codeCopied" : "referral.common.linkCopied")
      : t("referral.common.copyFailed")
    : "";

  return (
    <section aria-labelledby="share-title" className="card !p-5 sm:!p-6">
      <div className="mb-4 flex items-start gap-3">
        <ToneTile tone="emerald" icon={ICONS.share} className="h-10 w-10 rounded-xl" />
        <div className="min-w-0">
          <h2 id="share-title" className="text-sm font-semibold text-metal-900">
            {title}
          </h2>
          <p className="mt-0.5 text-sm leading-relaxed text-metal-600">{hint}</p>
        </div>
      </div>

      <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-metal-500">{t("referral.common.linkLabel")}</p>
      <div className={`flex items-center gap-2 p-1.5 pl-3.5 ${r.linkWell}`}>
        <Icon d={ICONS.link} className="h-4 w-4 shrink-0 text-metal-400" />
        <span className="min-w-0 flex-1 select-all break-all py-1.5 text-sm font-medium leading-snug text-metal-900">{shownLink}</span>
        <CopyButton compact label={t("referral.common.copyLink")} copied={copy?.target === "link" && copy.ok} onClick={() => onCopy("link", link)} />
      </div>

      {code && (
        <>
          <p className="mb-1.5 mt-4 text-xs font-semibold uppercase tracking-wider text-metal-500">{t("referral.common.codeLabel")}</p>
          <div className={`flex items-center gap-2 p-1.5 pl-4 ${r.linkWell}`}>
            <span className="min-w-0 flex-1 select-all break-all font-mono text-lg font-semibold tracking-[0.12em] text-metal-900">{code}</span>
            <CopyButton label={t("referral.common.copyCode")} copied={copy?.target === "code" && copy.ok} onClick={() => onCopy("code", code)} />
          </div>
        </>
      )}

      <div className={`mt-4 grid gap-2.5 ${canShare ? "grid-cols-2" : "grid-cols-1"}`}>
        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={t("referral.common.whatsappLabel")}
          className="btn-primary text-sm !px-4 !py-2.5"
        >
          <Icon d={ICONS.chat} className="h-4.5 w-4.5" />
          {t("referral.common.whatsapp")}
        </a>
        {canShare && (
          <button type="button" onClick={onShare} className="btn-secondary text-sm !px-4 !py-2.5">
            <Icon d={ICONS.share} className="h-4.5 w-4.5" />
            {t("referral.common.share")}
          </button>
        )}
      </div>

      {/* Visible on phones too, where the link's copy button shows only an icon. */}
      <p
        role="status"
        aria-live="polite"
        className={copy ? `mt-3 flex items-center gap-1.5 text-sm font-medium ${copy.ok ? "text-emerald-700" : "text-red-700"}` : "sr-only"}
      >
        {copy?.ok && <Icon d={ICONS.check} className="h-4 w-4 shrink-0" strokeWidth={2.2} />}
        {status}
      </p>
    </section>
  );
}
