# Nexis Invest: Claude Code Guidance

## Stack & Constraints
- **Next.js 15** (App Router), TypeScript, Tailwind CSS v4, Supabase (no local scaffolding; code on GitHub, DB hosted)
- **Money:** Always bigint, never floats. Stored as 1/100 of a franc internally (hence the `_cents` column names); the currency is **FCFA**, displayed as whole francs via `formatMoney` (e.g. `25 000 FCFA`, space-grouped). User/admin inputs are whole francs and converted with `* 100` on save. Every wallet change writes `ledger_entries` in the same transaction with `SELECT...FOR UPDATE` row locking.
- **Auth:** Supabase email+password, middleware at `/src/lib/supabase/middleware.ts`, admin role check
- **Database:** PostgreSQL, 20 tables + 14 RPC functions. Migrations: `0001` (schema), `0002` (9 core RPCs), `0003` (5 casino RPCs)

## Code Style
- No unnecessary comments; only WHY when non-obvious
- No error handling for impossible scenarios; validate at boundaries (user input, external APIs) only
- Prefer editing files to creating new ones; delete if unused, never create stubs
- No feature flags, backwards-compat shims, or premature abstractions (3-line rule)
- Use established patterns from `src/lib/utils.ts` (formatMoney, cn, statusColor), `src/lib/supabase/` clients

## Payments & Operations
- **Deposits:** Admin manually approves via `approve_deposit` RPC → ledger entry → wallet credit
- **Withdrawals:** `request_withdrawal` RPC with fee rules, promo code waiver, KYC checks; admin approves, marks paid
- **Payouts (machines):** Admin picks date → `preview_payouts` RPC → `confirm_payouts` RPC in one transaction (idempotent via unique(userMachineId, payoutDate))
- **Casino:** 4 games (Dice, Coin Flip, Mines, Roulette) with provably fair HMAC-SHA256 seeds; house edge set per game

## Colors & Design
- **Palette:** Navy #0B1B3F (backgrounds), Emerald #10B981 (primary), Gold #F5B93A (highlights)
- **UI:** Use `card`, `card-hover`, `btn-primary`, `btn-secondary`, `btn-gold`, `input-field`, `label`, `stat-value`, `badge-*` classes from `globals.css`
- **Charts:** See `dataviz` skill before writing any visualization; adjust palette colors if needed

## File Locations
- **Frontend pages:** `src/app/(app)/` for user routes, `src/app/admin/` for admin
- **Casino:** Game hub at `src/app/(app)/casino/page.tsx`; individual games at `src/app/(app)/casino/{dice,coinflip,mines,roulette}/page.tsx`
- **RPC functions:** Migrations `0002_rpc_functions.sql` (9 core functions) and `0003_casino_extra_games.sql` (Coin Flip, Mines, Roulette)
- **Utils:** `src/lib/utils.ts` (formatMoney, formatDate, formatDateTime, cn, statusColor), `src/lib/supabase/{client,server}.ts`, `src/lib/supabase/middleware.ts`

## Common Tasks
- **Add a user page:** Create `src/app/(app)/{name}/page.tsx`, use createClient, fetch from Supabase, call RPCs with `.rpc("name", {...})`
- **Add an admin feature:** Create `src/app/admin/{name}/page.tsx`, check is_admin() in RPC, write `audit_logs` entries
- **Add a casino game:** 
  1. Create game page at `src/app/(app)/casino/{slug}/page.tsx` (copy Dice as template)
  2. Create RPC function(s) in migration, return `{round_id, won, payout, ...}`
  3. Add game metadata to casino hub
  4. Admin creates game entry via `/admin/casino` form
- **Money operations:** Always call an RPC, never update `wallets` directly in frontend

## Testing
- Run app: `npm run dev` (or use `/run` skill)
- Check Supabase migrations in project console
- Test golden paths at desktop + mobile widths

## Commit Attribution
```
Co-Authored-By: Claude Haiku 4.5 <noreply@anthropic.com>
```

## Contacts & References
- **Repo:** https://github.com/Toko12pro1/nexist-invest.git
- **Status:** 1 core migration (init) + 2 casino migrations done; RPCs deployed; frontend pages written; admin panel ready
- **Next:** Configure games in admin, add remaining promo/announcement pages, deploy on Vercel
