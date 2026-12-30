# Nexis Invest — project guide

Investment platform for the franc-CFA countries (Cameroon first). Users invest in **machines**: each is a stake in a company funding renewable-energy projects (solar, wind, hydro, biogas) that pays a return every cycle. Also: deposits, withdrawals, videos/tasks rewards, 4 provably-fair casino games, admin panel.

## Hard rules
- **Downloads budget: 500 MB** (owner, 2026-12-25). Local `npm install`, `npx tsc --noEmit` and `npx next build` are allowed for verification; no Docker, no Android SDK locally. `package-lock.json` stays uncommitted (gitignored). Code lives on GitHub (`Toko12pro1/nexist-invest`), deploys to Vercel on push to `main`, DB is hosted Supabase (`tkpbcssuhlpatzrlfzcw`). GitHub Actions run the type check + build, the Supabase DB tests and the APK build; failures appear as public check-run annotations. Verify UI with headless Chrome screenshots of the live site (`chrome.exe --headless=new --screenshot`).
- **Stay host-portable** (owner, 2026-12-25: hosting will move off Vercel eventually). Plain Next.js only: no Vercel KV/Blob/Edge Config/Cron, no `@vercel/*` packages, nothing that only works through `vercel.json`. Config comes from ordinary env vars; scheduled work piggybacks on the phone heartbeat or runs in Supabase (pg_cron). The app must run with `next build && next start` anywhere.
- Strict-build traps to watch: annotate callback params with no contextual type (`noImplicitAny`), no global `JSX` namespace (use `ReactNode`), Tailwind v4 forbids `@apply` of custom classes, hooks/handlers need `"use client"`.
- **Money:** bigint only. Columns named `*_cents` hold francs × 100. Display with `formatMoney` → `25 000 FCFA`; inputs are whole francs, saved with `* 100`. Every wallet change happens inside an RPC that locks the wallet row and writes `ledger_entries`.
- **RPC security:** every user RPC checks `p_user_id = auth.uid()`; admin RPCs check `is_admin()`; prices, rates and fees are read from the DB, never trusted from the client. Never update `wallets` from the frontend.
- Marketing copy: never "guaranteed", no invented statistics, projects, partners or testimonials.
- Risk wording placement (owner, 2026-12-25): the full disclosure lives on `/legal/risks` (and privacy on `/legal/privacy`). Login/register show a positive line plus a link there instead of the risk sentence. The register checkbox reads "I accept the terms of use and privacy policy" (links to both pages) and stays mandatory: it is the legal acceptance of the risk terms. The landing footer keeps a short risk box.
- **Multi-country** (0010): `countries` table (14 CFA countries, admin enables; sign-up refused for disabled ones in `handle_new_user`); `payment_methods` has `country_iso` + `operator`, codes `mtn_momo`/`orange_money` for CM and `<operator>_<iso>` elsewhere; `sms_*.provider` is a FK to `payment_methods(code)`. SMS formats live in `src/lib/sms/parsers/` (one module per country+operator, registry in `index.ts`); merchant numbers come from `payment_methods.account_number` (`MERCHANT_MSISDNS` env is an optional extra allowlist). The APK sends its SIM country (setting, default CM).

## Database
- `supabase/migrations/0001_init.sql` schema + RLS, `0002_rpc_functions.sql` money RPCs, `0003_casino_extra_games.sql` casino RPCs.
- `0004_sms_payments.sql` Mobile Money SMS verification, `0005_responsible_gambling.sql` casino daily loss limit + self-exclusion (enforced in `casino_preflight`, which every game calls; user page `/limits`, linked from the games lobby, not the main menu).
- `supabase/setup_all.sql` = 0001…0005 concatenated for one paste into the SQL Editor on an empty project. Regenerate it after adding a migration.
- `supabase/seed_demo.sql` = demo accounts, machines, games, tasks. **Gitignored (contains passwords).** Remove demo accounts before real-money launch.
- Later migrations: 0006 USSD, 0007 machine categories, 0008 site settings, 0009 API grants, 0010 countries, 0011 withdrawal country, 0012 payment security, 0013 video watch time, 0014 casino seed commitment + money wheel, 0015 announcement ticker, 0016 flyers (+ Storage bucket), 0017 payment hardening (daily auto-credit caps, SMS balance chain, withdrawal days/hours in Africa/Douala, forward-only money states), 0018 automatic daily payouts (pg_cron 05:05 UTC, admin switch in Admin → Payouts), 0019 referrals + ambassadors (role `ambassador`, fixed rewards per block of friends whose first real deposit qualifies, no percentage-of-gains commission by design; per-account withdrawal block/caps), 0020 forwarder pairing codes (Admin → Payments → "Connect a phone", `/api/sms/pair`), 0021 daily casino cashback (admin sets `casino_cashback_settings.house_keeps_bps`; `casino_cashback_run(date)` pays the rest of each Douala day's positive casino profit to that day's losing players in proportion to their net loss, one row per day in `casino_cashback_runs`, pg_cron 05:20 UTC; bets 100–50 000 FCFA on every game).
- Schema changes go in a new numbered migration, next `0022_*.sql` (never edit applied migrations), then regenerate `setup_all.sql`.
- pgTAP gotcha: a bare `select helper(...)` whose printed value starts with "ok" breaks pg_prove's numbering; end such lines with `\gset`.

## Payments (Mobile Money)
Deposits arrive by **MTN MoMo** and **Orange Money**. Two paths:
1. **Manual:** user pays the merchant number shown on the deposit page (`payment_methods` table, set in Admin → Settings), admin approves via `approve_deposit`.
2. **SMS auto-verification (primary):** the owner's phone receives the payment SMS; an Android app in `android/` forwards it (HMAC-SHA256 signed, ±5-min window) to `/api/sms`; the server parses it (`src/lib/sms/parse.ts`), stores it in `sms_payments` and credits the user. Automatic crediting needs BOTH an open deposit request (`sms_open_deposit_request`, 24 h, one per user) AND the payer's number equal to the account's registered `profiles.phone`. Otherwise (other number, or no request) the user types the **transaction ID** at `/api/claim`. Works in either order.
   - A transaction id credits **exactly once**: `unique (provider, transaction_id)` plus `select … for update` and a status re-check inside the lock.
   - The amount always comes from the SMS, never from the user.
   - Reject refunds, OTP codes, marketing and outgoing transfers; only credit incoming payments to a number in `MERCHANT_MSISDNS`.
   - Migration `0004_sms_payments.sql`; admin view at `/admin/payments`; phone heartbeat every 15 min.
   - The APK is **built by GitHub Actions** (`.github/workflows/android.yml`), never locally — download it from the Actions run artifacts.
- Secrets (Vercel env only, never `NEXT_PUBLIC_`): `SUPABASE_SERVICE_ROLE_KEY`, `SMS_FORWARDER_SECRET`, `MERCHANT_MSISDNS`.
- **No payment company** (owner decision, 2026-12-25): no CinetPay, Campay or operator API, so no PIN push prompts. Customers pay the merchant number themselves; the deposit page offers a "Tap to pay" `tel:` link built from `payment_methods.ussd_template` (owner enters the real operator code in Admin → Settings), and the SMS pipeline credits them. The old "deposit request + admin approval" form is gone from the user flow because it could double-credit a payment the SMS already credited.

## Auth
Phone number + country code + password. Supabase needs an email, so `phoneAuthEmail()` in `src/lib/phone.ts` maps `+237690000001` → `237690000001@phone.nexisinvest.app`. This requires **Confirm email = OFF** in Supabase Auth. `profiles.phone` stores E.164; show it with `formatPhone()`.

## Languages (i18n)
Five languages: **fr (default), en, es, de, it**. French first — the franc-CFA zone is mostly francophone.
- Custom, dependency-free: `src/i18n/config.ts`, `LanguageProvider.tsx` (mounted in the root layout), `dictionaries.ts` (merges namespaces).
- Dictionaries are **one file per section**, each holding all five locales: `src/i18n/dictionaries/*.ts`. One file per section keeps parallel agents from colliding.
- They are never imported at runtime: `scripts/build-i18n.mjs` writes `src/i18n/generated/<locale>.json` (English merged under each locale), committed, and runs before `next dev`/`next build`. French ships with the page; other languages load when chosen. After editing a dictionary with the dev server already running, run `npm run i18n`.
- Usage (client components only — `useT` is a hook): `const t = useT(); t("app.dashboard.title")`, interpolation `t("x.y", { amount })` against `{amount}` in the string.
- A missing key falls back to **English**, then to the key itself, so an untranslated string can never break a page or render blank.
- Locale is chosen on the client (localStorage → browser language → French) and sets `<html lang>`; dates follow it via `setDateLocale` in `src/lib/utils.ts`. Because it is client-side, server-rendered HTML starts in French — fine for an app behind a login, a limitation for landing-page SEO.
- `<LanguageSwitcher />` lives in the landing header/footer, the auth screens and the app sidebar.
- **The admin panel is intentionally English only** (single operator).
- Financial and risk wording must keep its full force in every language — never soften "capital is at risk" or "returns are not guaranteed".

## Design
- Brand comes from the logo: silver/graphite metal (`metal-50…900`) + emerald accent. Fonts: IBM Plex Sans (`font-sans`), Cinzel (`font-display`, logo-style serif).
- Public pages (landing, login, register) use the light theme: root `theme-light`, classes `l-btn-primary`, `l-btn-ink`, `l-btn-ghost`, `l-card`, `l-input`, `l-label`, `l-eyebrow`.
- Dark mode (`<html data-theme>`, `ThemeToggle`) covers public roots (`theme-public`) and the logged-in app and admin panel (root `theme-light theme-app`) by remapping the Tailwind palette in `globals.css` (metal scale inverts, `bg-white` = card surface). `.nx-ink` and `[data-game]` keep the light palette for surfaces that are dark in both themes. The app classes (`card`, `btn-primary`, `input-field`, `label`, `badge-*`) are re-skinned under `.theme-light` with dark rules.
- Casino: every game sits in the always-dark console of `src/app/(app)/casino/stage.module.css` (`data-game` sets the accent), with `GameHeader.tsx` and the animated SVG art of `GameArt.tsx`. Machine sectors: colours in `src/lib/machine-visuals.ts`, art in `src/components/machines/`. Dashboard carousel: `src/components/home/PromoCarousel.tsx` (admin flyers first, then `HomeSlides.tsx`, max 5).
- `src/components/brand/NexisLogo.tsx`: vector logo, `animate` plays the intro. `src/components/motion/Reveal.tsx`: scroll reveal. Motion utilities `animate-nx-*` in `globals.css`; reduced motion handled globally.
- Design research: the `ui-ux-pro-max` skill in `C:\Users\User\Desktop\school start\.claude\skills\ui-ux-pro-max` (`python scripts/search.py "<query>" --design-system`).
- Photos live in `public/images/` (free-licence sources only); credits in `src/lib/photo-credits.ts`.

## Where things are
- User routes `src/app/(app)/`, admin `src/app/admin/`, auth `src/app/(auth)/`, landing `src/app/page.tsx` + `src/components/landing/`.
- Helpers: `src/lib/utils.ts` (formatMoney, bpsToPercent, formatDate, statusColor, cn), `src/lib/phone.ts`, `src/lib/supabase/{client,server,middleware}.ts`.
