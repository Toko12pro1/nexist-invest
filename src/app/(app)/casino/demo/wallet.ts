/**
 * Demo wallet: play money kept in this browser only (localStorage, or memory
 * when storage is blocked). It never reaches the database, the real wallet,
 * the ledger or casino_rounds, and it can never be withdrawn or converted.
 *
 * Every operation re-reads storage, applies the change and writes it back, so
 * two tabs cannot both spend the same demo balance. A settled round is written
 * at once: reloading during an animation cannot undo a loss.
 *
 * Mines: the mine positions of an open demo round live only in this module's
 * memory (never in storage, never in React state) until the round ends. After
 * a full reload those positions are gone, so the round is cancelled and its
 * stake returned (no tile was decided by it; cashing out after any safe tile
 * always pays more than the stake, so this is never an advantage).
 */

import type { CasinoGame } from "../fairness";
import {
  DemoError,
  checkBet,
  drawMinePositions,
  minesPayout,
  cryptoUint32,
  type DemoDraw,
  type DemoGameConfig,
  type Uint32Source,
} from "./engine";

/** 100 000 demo FCFA. */
export const DEMO_START_CENTS = 10_000_000;
const HISTORY_LIMIT = 20;
const KEY_PREFIX = "nexis.casino.demo.v1.";

/** Same columns as the casino_rounds rows the game pages list. */
export type DemoRoundRow = {
  id: string;
  stake_cents: number;
  payout_cents: number;
  created_at: string;
  result: Record<string, unknown>;
};

type MinesOpen = { round_id: string; stake_cents: number; mine_count: number };

export type DemoState = {
  v: 1;
  balance: number;
  history: Partial<Record<CasinoGame, DemoRoundRow[]>>;
  minesOpen: MinesOpen | null;
};

type LiveMines = MinesOpen & { mines: number[]; revealed: number[]; house_edge_bps: number; created_at: string };

const live = new Map<string, LiveMines>();
const memory = new Map<string, string>();

function freshState(): DemoState {
  return { v: 1, balance: DEMO_START_CENTS, history: {}, minesOpen: null };
}

function isRow(value: unknown): value is DemoRoundRow {
  if (!value || typeof value !== "object") return false;
  const r = value as Record<string, unknown>;
  return typeof r.id === "string" && typeof r.stake_cents === "number" && typeof r.payout_cents === "number"
    && typeof r.created_at === "string" && !!r.result && typeof r.result === "object";
}

function parse(raw: string | null): DemoState {
  if (!raw) return freshState();
  try {
    const data = JSON.parse(raw) as Partial<DemoState>;
    if (data?.v !== 1 || typeof data.balance !== "number" || !Number.isSafeInteger(data.balance) || data.balance < 0) return freshState();
    const history: DemoState["history"] = {};
    for (const [game, rows] of Object.entries(data.history ?? {})) {
      if (Array.isArray(rows)) history[game as CasinoGame] = rows.filter(isRow).slice(0, HISTORY_LIMIT);
    }
    const open = data.minesOpen;
    const minesOpen = open && typeof open.round_id === "string" && typeof open.stake_cents === "number" && typeof open.mine_count === "number"
      ? { round_id: open.round_id, stake_cents: open.stake_cents, mine_count: open.mine_count }
      : null;
    return { v: 1, balance: data.balance, history, minesOpen };
  } catch {
    return freshState();
  }
}

function read(userId: string): DemoState {
  const key = KEY_PREFIX + userId;
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(key);
  } catch {
    // Storage blocked (private window, disabled site data): memory only.
  }
  return parse(raw ?? memory.get(key) ?? null);
}

function write(userId: string, state: DemoState): void {
  const key = KEY_PREFIX + userId;
  const raw = JSON.stringify(state);
  memory.set(key, raw);
  try {
    window.localStorage.setItem(key, raw);
  } catch {
    // Kept in memory for this visit.
  }
}

function newId(): string {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return `demo-${Array.from(bytes, (b: number) => b.toString(16).padStart(2, "0")).join("")}`;
}

function addHistory(state: DemoState, game: CasinoGame, row: DemoRoundRow): void {
  state.history[game] = [row, ...(state.history[game] ?? [])].slice(0, HISTORY_LIMIT);
}

/** Current state; cancels (and refunds) a Mines round whose positions this page no longer holds. */
export function loadDemo(userId: string): DemoState {
  const state = read(userId);
  if (state.minesOpen && !live.has(state.minesOpen.round_id)) {
    state.balance += state.minesOpen.stake_cents;
    state.minesOpen = null;
    write(userId, state);
  }
  return state;
}

export function resetDemo(userId: string): DemoState {
  live.clear();
  const state = freshState();
  write(userId, state);
  return state;
}

function assertCanBet(state: DemoState, cfg: DemoGameConfig, stakeCents: number): void {
  checkBet(cfg, stakeCents);
  if (state.balance < stakeCents) throw new DemoError("Insufficient balance.");
}

/** Dice, coin flip, roulette, wheel: debit, draw, credit and record in one step. */
export function playDemoRound<T>(
  userId: string,
  game: CasinoGame,
  cfg: DemoGameConfig,
  stakeCents: number,
  draw: () => DemoDraw<T>
): T {
  const state = read(userId);
  assertCanBet(state, cfg, stakeCents);
  const outcome = draw();
  state.balance = state.balance - stakeCents + outcome.payout;
  addHistory(state, game, {
    id: newId(),
    stake_cents: stakeCents,
    payout_cents: outcome.payout,
    created_at: new Date().toISOString(),
    result: outcome.result,
  });
  write(userId, state);
  return outcome.data;
}

// ---------------------------------------------------------------- mines

export function startDemoMines(
  userId: string,
  cfg: DemoGameConfig,
  stakeCents: number,
  mineCount: number,
  rng: Uint32Source = cryptoUint32
): { round_id: string } {
  const state = loadDemo(userId);
  assertCanBet(state, cfg, stakeCents);
  if (state.minesOpen) throw new DemoError("Finish your current Mines game first.");
  const mines = drawMinePositions(mineCount, rng);
  const round: LiveMines = {
    round_id: newId(),
    stake_cents: stakeCents,
    mine_count: mineCount,
    mines,
    revealed: [],
    house_edge_bps: cfg.house_edge_bps,
    created_at: new Date().toISOString(),
  };
  live.set(round.round_id, round);
  state.balance -= stakeCents;
  state.minesOpen = { round_id: round.round_id, stake_cents: stakeCents, mine_count: mineCount };
  write(userId, state);
  return { round_id: round.round_id };
}

/** The open round, if this page still holds it (same idea as get_active_mines_round). */
export function activeDemoMines(userId: string): { round_id: string; stake_cents: number; mine_count: number; revealed: number[] } | null {
  const state = loadDemo(userId);
  const round = state.minesOpen ? live.get(state.minesOpen.round_id) : undefined;
  if (!round) return null;
  return { round_id: round.round_id, stake_cents: round.stake_cents, mine_count: round.mine_count, revealed: [...round.revealed] };
}

function lockRound(userId: string, roundId: string): { state: DemoState; round: LiveMines } {
  const state = read(userId);
  const round = live.get(roundId);
  if (!round || state.minesOpen?.round_id !== roundId) {
    live.delete(roundId);
    throw new DemoError("Game already ended.");
  }
  return { state, round };
}

function closeRound(userId: string, state: DemoState, round: LiveMines, payout: number, extra: Record<string, unknown>): void {
  live.delete(round.round_id);
  state.minesOpen = null;
  state.balance += payout;
  addHistory(state, "mines", {
    id: round.round_id,
    stake_cents: round.stake_cents,
    payout_cents: payout,
    created_at: round.created_at,
    result: {
      game_type: "mines",
      mine_count: round.mine_count,
      mine_positions: [...round.mines],
      revealed: [...round.revealed],
      house_edge_bps: round.house_edge_bps,
      ...extra,
    },
  });
  write(userId, state);
}

export function revealDemoMine(userId: string, roundId: string, tile: number): { is_mine: boolean; mine_positions?: number[] } {
  const { state, round } = lockRound(userId, roundId);
  if (!Number.isInteger(tile) || tile < 0 || tile > 24) throw new DemoError("Invalid tile.");
  if (round.revealed.includes(tile)) throw new DemoError("Tile already revealed.");
  if (round.mines.includes(tile)) {
    closeRound(userId, state, round, 0, { status: "lost", hit: tile });
    return { is_mine: true, mine_positions: [...round.mines] };
  }
  round.revealed.push(tile);
  return { is_mine: false };
}

export function cashoutDemoMines(userId: string, roundId: string): { payout: number; multiplier: number; new_balance: number; mine_positions: number[] } {
  const { state, round } = lockRound(userId, roundId);
  if (round.revealed.length === 0) throw new DemoError("Reveal at least one tile first.");
  const { payout, multiplier } = minesPayout(round.stake_cents, round.mine_count, round.revealed.length, round.house_edge_bps);
  closeRound(userId, state, round, payout, { status: "won", multiplier });
  return { payout, multiplier, new_balance: state.balance, mine_positions: [...round.mines] };
}
