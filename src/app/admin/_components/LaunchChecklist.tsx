import Link from "next/link";
import { AdminIcon, type IconName } from "./ui";
import { getLaunchChecks, type CheckItem, type CheckLink, type CheckStatus, type LaunchCheck } from "./launch-checks";

/* Server component: computed on every visit of Admin > Overview. */

const STATUS: Record<CheckStatus, { icon: IconName; iconClass: string; badge: string; word: string }> = {
  ok: { icon: "check-circle", iconClass: "text-emerald-600", badge: "badge-success", word: "Ready" },
  warn: { icon: "exclamation-circle", iconClass: "text-amber-600", badge: "badge-warning", word: "Check" },
  fail: { icon: "x-circle", iconClass: "text-red-600", badge: "badge-danger", word: "Blocking" },
};

const ITEM_TONE: Record<CheckItem["tone"], string> = {
  ok: "bg-emerald-50 text-emerald-800 ring-emerald-600/15",
  warn: "bg-amber-50 text-amber-800 ring-amber-600/20",
  fail: "bg-red-50 text-red-700 ring-red-600/15",
  neutral: "bg-white text-metal-600 ring-metal-500/15",
};

const LINK_CLASS =
  "inline-flex min-h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-metal-200 bg-white px-3.5 text-sm font-semibold text-metal-800 transition-colors hover:border-metal-300 hover:bg-metal-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-600/20 sm:min-h-9";

function CheckLinkButton({ link }: { link: CheckLink }) {
  if (link.external) {
    return (
      <a href={link.href} target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>
        {link.label}
        <AdminIcon name="external" className="h-4 w-4 text-metal-500" />
        <span className="sr-only">(opens in a new tab)</span>
      </a>
    );
  }
  return (
    <Link href={link.href} className={LINK_CLASS}>
      {link.label}
      <AdminIcon name="arrow-right" className="h-4 w-4 text-metal-500" />
    </Link>
  );
}

function CheckRow({ check, index }: { check: LaunchCheck; index: number }) {
  const s = STATUS[check.status];
  return (
    <li className="px-4 py-4 sm:px-6">
      <div className="flex items-start gap-3">
        <AdminIcon name={s.icon} className={`mt-px h-6 w-6 shrink-0 ${s.iconClass}`} />
        <div className="min-w-0 flex-1 sm:flex sm:items-start sm:gap-6">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h3 className="text-sm font-semibold text-metal-900">
                <span className="sr-only">{index + 1}. </span>
                {check.title}
              </h3>
              <span className={s.badge}>{s.word}</span>
            </div>
            <p className="mt-1 text-sm text-metal-600 wrap-break-word">{check.found}</p>
            {check.fix && (
              <p className="mt-1.5 text-sm text-metal-900 wrap-break-word">
                <span className="font-semibold">How to fix: </span>
                {check.fix}
              </p>
            )}
            {check.items && check.items.length > 0 && (
              <ul className="mt-3 max-w-2xl space-y-1.5">
                {check.items.map((item: CheckItem, i: number) => (
                  <li key={`${item.label}-${i}`} className="rounded-lg bg-metal-50 px-3 py-2 ring-1 ring-metal-100">
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                      <span className="min-w-0 text-sm font-medium text-metal-800">{item.label}</span>
                      <span
                        className={`max-w-full truncate rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums ring-1 ${ITEM_TONE[item.tone]}`}
                      >
                        {item.state}
                      </span>
                    </div>
                    {item.note && <p className="mt-0.5 text-xs text-metal-500">{item.note}</p>}
                  </li>
                ))}
              </ul>
            )}
          </div>
          {check.link && (
            <div className="mt-3 sm:mt-0 sm:shrink-0">
              <CheckLinkButton link={check.link} />
            </div>
          )}
        </div>
      </div>
    </li>
  );
}

export default async function LaunchChecklist() {
  const checks = await getLaunchChecks();
  if (!checks) return null;

  const total = checks.length;
  const ok = checks.filter((c: LaunchCheck) => c.status === "ok").length;
  const warn = checks.filter((c: LaunchCheck) => c.status === "warn").length;
  const fail = total - ok - warn;
  const pct = (n: number) => `${(n / Math.max(total, 1)) * 100}%`;

  return (
    <section aria-labelledby="launch-checklist-title" className="card mb-8 p-0! overflow-hidden">
      <div className="border-b border-metal-100 px-4 py-4 sm:px-6 sm:py-5">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="min-w-0 max-w-xl">
            <h2 id="launch-checklist-title" className="text-base font-semibold text-metal-900">
              Launch checklist
            </h2>
            <p className="mt-1 text-sm text-metal-500">
              What the site needs before customers pay real money. Checked again each time this page opens; server
              settings are read from this deployment.
            </p>
          </div>
          <div className="text-left sm:text-right">
            <div className="text-2xl font-semibold tracking-tight text-metal-900 tabular-nums">
              {ok}/{total} <span className="text-sm font-medium text-metal-500">ready</span>
            </div>
            <div className="mt-1 flex flex-wrap gap-1.5 sm:justify-end">
              {fail > 0 && <span className="badge-danger">{fail} blocking</span>}
              {warn > 0 && <span className="badge-warning">{warn} to check</span>}
              {fail === 0 && warn === 0 && <span className="badge-success">All ready</span>}
            </div>
          </div>
        </div>
        <div className="mt-4 flex h-1.5 overflow-hidden rounded-full bg-metal-100" aria-hidden="true">
          <div className="h-full bg-emerald-500" style={{ width: pct(ok) }} />
          <div className="h-full bg-amber-400" style={{ width: pct(warn) }} />
          <div className="h-full bg-red-500" style={{ width: pct(fail) }} />
        </div>
      </div>

      <ol className="divide-y divide-metal-100">
        {checks.map((check: LaunchCheck, i: number) => (
          <CheckRow key={check.id} check={check} index={i} />
        ))}
      </ol>
    </section>
  );
}

/** Shown while the checks run. */
export function LaunchChecklistSkeleton() {
  return (
    <section aria-label="Launch checklist" aria-busy="true" className="card mb-8 p-0! overflow-hidden">
      <div className="border-b border-metal-100 px-4 py-5 sm:px-6">
        <span className="nx-skeleton block h-5 w-40" />
        <span className="nx-skeleton mt-2 block h-4 w-full max-w-md" />
        <span className="nx-skeleton mt-4 block h-1.5 w-full rounded-full" />
      </div>
      <div className="divide-y divide-metal-100">
        {[0, 1, 2, 3].map((i: number) => (
          <div key={i} className="flex items-start gap-3 px-4 py-4 sm:px-6">
            <span className="nx-skeleton block h-6 w-6 shrink-0 rounded-full" />
            <div className="min-w-0 flex-1">
              <span className="nx-skeleton block h-4 w-48 max-w-full" />
              <span className="nx-skeleton mt-2 block h-4 w-full max-w-lg" />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
