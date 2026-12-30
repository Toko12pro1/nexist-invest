/**
 * Demo (play-money) outcomes for the five casino games.
 *
 * Every function here is a line-by-line port of the SQL that decides a real
 * round, so demo odds are the real odds, never better:
 *
 *   dice      play_dice            (0014)  roll = u % 100 + 1
 *   coinflip  play_coinflip        (0014)  heads when u is even
 *   roulette  play_roulette        (0014)  number = u % 37, fixed 2× / 36× table
 *   wheel     play_wheel           (0014)  roll = u % 10000 through casino_wheel_segments
 *   mines     start_mines          (0014)  Fisher-Yates, j = i + u % (26 - i)
 *             mines_multiplier     (0003)  prod (25 - i) / (25 - m - i) x (1 - edge)
 *
 * The only difference is where u comes from: a fresh crypto.getRandomValues
 * word in the browser instead of HMAC(server seed, client seed:nonce). Payouts
 * use exact integer maths (BigInt), floored like the SQL `floor(numeric)`.
 *
 * Pure module: no React, no storage, no Supabase. demo/engine.test.ts checks the
 * RTP of each game against the SQL formulas.
 */

import { wheelSegmentOf, wheelSegments, type CasinoGame, type WheelSegment } from "../fairness";

/** A uniformly random unsigned 32-bit integer. */
export type Uint32Source = () => number;

/** Browser (and Node 20+) CSPRNG. */
export function cryptoUint32(): number {
  const word = new Uint32Array(1);
  globalThis.crypto.getRandomValues(word);
  return word[0];
}

/** The parts of a casino_games row the maths needs. */
export type DemoGameConfig = {
  house_edge_bps: number;
  min_bet_cents: number;
  max_bet_cents: number;
  max_win_cents: number | null;
};

/**
 * Used when the casino_games row cannot be read (RLS shows players enabled games
 * only). Same values as the live database: 2 % edge on dice, coin flip and mines,
 * 2.7 % on roulette (its payout table is fixed), 5 % on the wheel; bets
 * 100 to 50 000 FCFA; wheel win capped at 500 000 FCFA (0014, 0021).
 */
export const DEMO_DEFAULTS: Record<CasinoGame, DemoGameConfig> = {
  dice: { house_edge_bps: 200, min_bet_cents: 10_000, max_bet_cents: 5_000_000, max_win_cents: null },
  coinflip: { house_edge_bps: 200, min_bet_cents: 10_000, max_bet_cents: 5_000_000, max_win_cents: null },
  mines: { house_edge_bps: 200, min_bet_cents: 10_000, max_bet_cents: 5_000_000, max_win_cents: null },
  roulette: { house_edge_bps: 270, min_bet_cents: 10_000, max_bet_cents: 5_000_000, max_win_cents: null },
  wheel: { house_edge_bps: 500, min_bet_cents: 10_000, max_bet_cents: 5_000_000, max_win_cents: 50_000_000 },
};

/** A casino_games row (or any partial of it) merged over the defaults. */
export function demoConfig(
  game: CasinoGame,
  row?: { house_edge_bps?: number | null; min_bet_cents?: number | null; max_bet_cents?: number | null; max_win_cents?: number | null } | null
): DemoGameConfig {
  const base = DEMO_DEFAULTS[game];
  if (!row) return base;
  const num = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
  return {
    house_edge_bps: num(row.house_edge_bps, base.house_edge_bps),
    min_bet_cents: num(row.min_bet_cents, base.min_bet_cents),
    max_bet_cents: num(row.max_bet_cents, base.max_bet_cents),
    max_win_cents: row.max_win_cents === undefined ? base.max_win_cents : row.max_win_cents === null ? null : num(row.max_win_cents, 0),
  };
}

/** Raised with the same English sentence as the SQL, so casinoError() words it the same way. */
export class DemoError extends Error {}

/** floor(product(nums) / product(dens)), exact for any size. */
function mulDivFloor(nums: number[], dens: number[]): number {
  let n = BigInt(1);
  let d = BigInt(1);
  for (const v of nums) n *= BigInt(v);
  for (const v of dens) d *= BigInt(v);
  return Number(n / d);
}

/** Bet range check of casino_preflight (0005). */
export function checkBet(cfg: DemoGameConfig, stakeCents: number): void {
  if (!Number.isSafeInteger(stakeCents) || stakeCents < cfg.min_bet_cents) throw new DemoError("Below minimum bet.");
  if (stakeCents > cfg.max_bet_cents) throw new DemoError("Above maximum bet.");
}

/** What a settled one-shot round adds to the demo history (shape of casino_rounds.result). */
export type DemoDraw<T> = { data: T; payout: number; result: Record<string, unknown> };

// ---------------------------------------------------------------- dice

export type DiceData = { roll: number; won: boolean; payout: number };

export function drawDice(
  cfg: DemoGameConfig,
  stakeCents: number,
  target: number,
  betOver: boolean,
  rng: Uint32Source = cryptoUint32
): DemoDraw<DiceData> {
  if (!Number.isInteger(target) || target < 2 || target > 98) throw new DemoError("Target must be between 2 and 98.");
  const roll = (rng() % 100) + 1;
  const won = betOver ? roll > target : roll < target;
  const winChance = betOver ? 100 - target : target - 1;
  const keep = 10000 - cfg.house_edge_bps;
  // (100 / win chance) x (1 - edge)
  const payout = won ? mulDivFloor([stakeCents, 100, keep], [winChance, 10000]) : 0;
  const multiplier = (100 / winChance) * (keep / 10000);
  return {
    data: { roll, won, payout },
    payout,
    result: { game_type: "dice", roll, target, bet_over: betOver, won, multiplier: round4(multiplier) },
  };
}

// ---------------------------------------------------------------- coin flip

export type CoinSide = "heads" | "tails";
export type CoinflipData = { side: CoinSide; won: boolean; payout: number };

export function drawCoinflip(
  cfg: DemoGameConfig,
  stakeCents: number,
  choice: CoinSide,
  rng: Uint32Source = cryptoUint32
): DemoDraw<CoinflipData> {
  if (choice !== "heads" && choice !== "tails") throw new DemoError("Invalid choice.");
  const side: CoinSide = rng() % 2 === 0 ? "heads" : "tails";
  const won = side === choice;
  const keep = 10000 - cfg.house_edge_bps;
  // 2 x (1 - edge)
  const payout = won ? mulDivFloor([stakeCents, 2, keep], [10000]) : 0;
  return {
    data: { side, won, payout },
    payout,
    result: { game_type: "coinflip", side, choice, won, multiplier: round4((2 * keep) / 10000) },
  };
}

// ---------------------------------------------------------------- roulette

export type RouletteBet = "red" | "black" | "green" | "odd" | "even" | "1-18" | "19-36" | "number";
export type RouletteColor = "red" | "black" | "green";
export type RouletteData = { number: number; color: RouletteColor; won: boolean; payout: number };

const RED = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36];
const ROULETTE_BETS: RouletteBet[] = ["red", "black", "green", "odd", "even", "1-18", "19-36", "number"];

export function rouletteColor(n: number): RouletteColor {
  if (n === 0) return "green";
  return RED.includes(n) ? "red" : "black";
}

/** Win test and multiplier of play_roulette's CASE table (single-zero wheel). */
export function rouletteSettle(betType: RouletteBet, betValue: number, n: number): { won: boolean; multiplier: number } {
  const color = rouletteColor(n);
  switch (betType) {
    case "red": return { won: color === "red", multiplier: 2 };
    case "black": return { won: color === "black", multiplier: 2 };
    case "green": return { won: n === 0, multiplier: 36 };
    case "odd": return { won: n > 0 && n % 2 === 1, multiplier: 2 };
    case "even": return { won: n > 0 && n % 2 === 0, multiplier: 2 };
    case "1-18": return { won: n >= 1 && n <= 18, multiplier: 2 };
    case "19-36": return { won: n >= 19 && n <= 36, multiplier: 2 };
    case "number": return { won: n === betValue, multiplier: 36 };
  }
}

export function drawRoulette(
  stakeCents: number,
  betType: RouletteBet,
  betValue: number,
  rng: Uint32Source = cryptoUint32
): DemoDraw<RouletteData> {
  if (!ROULETTE_BETS.includes(betType)) throw new DemoError("Invalid bet type.");
  if (betType === "number" && (!Number.isInteger(betValue) || betValue < 0 || betValue > 36)) {
    throw new DemoError("Pick a number from 0 to 36.");
  }
  const number = rng() % 37;
  const color = rouletteColor(number);
  const { won, multiplier } = rouletteSettle(betType, betValue, number);
  const payout = won ? stakeCents * multiplier : 0;
  return {
    data: { number, color, won, payout },
    payout,
    result: { game_type: "roulette", number, color, bet_type: betType, bet_value: betValue, won, multiplier },
  };
}

// ---------------------------------------------------------------- money wheel

export type WheelData = { roll: number; segment: number; multiplier_bps: number; multiplier: number; won: boolean; payout: number; capped: boolean };

/** casino_wheel_segments(edge); play_wheel refuses an edge above 10 %. */
export function demoWheelSegments(houseEdgeBps: number): WheelSegment[] {
  return wheelSegments(houseEdgeBps);
}

export function drawWheel(cfg: DemoGameConfig, stakeCents: number, rng: Uint32Source = cryptoUint32): DemoDraw<WheelData> {
  if (cfg.house_edge_bps < 0 || cfg.house_edge_bps > 1000) throw new DemoError("Game not available.");
  const segments = demoWheelSegments(cfg.house_edge_bps);
  const roll = rng() % 10000;
  const segment = wheelSegmentOf(roll, segments);
  const multiplierBps = segments.find((s: WheelSegment) => s.segment === segment)?.multiplier_bps ?? 0;
  const raw = mulDivFloor([stakeCents, multiplierBps], [10000]);
  const capped = cfg.max_win_cents !== null && raw > cfg.max_win_cents;
  const payout = capped && cfg.max_win_cents !== null ? cfg.max_win_cents : raw;
  const multiplier = round4(multiplierBps / 10000);
  const won = payout > stakeCents;
  return {
    data: { roll, segment, multiplier_bps: multiplierBps, multiplier, won, payout, capped },
    payout,
    result: {
      game_type: "wheel", roll, segment, multiplier_bps: multiplierBps, multiplier, won, capped,
      max_win_cents: cfg.max_win_cents, house_edge_bps: cfg.house_edge_bps,
    },
  };
}

// ---------------------------------------------------------------- mines

export const MINES_TILES = 25;

/** start_mines: Fisher-Yates over 0..24 for the first `mineCount` slots; those tiles are the mines. */
export function drawMinePositions(mineCount: number, rng: Uint32Source = cryptoUint32): number[] {
  if (!Number.isInteger(mineCount) || mineCount < 1 || mineCount > 24) throw new DemoError("Mine count must be 1-24.");
  const tiles = Array.from({ length: MINES_TILES }, (_: unknown, i: number) => i);
  for (let i = 1; i <= mineCount; i++) {
    const j = i + (rng() % (26 - i));
    const tmp = tiles[i - 1];
    tiles[i - 1] = tiles[j - 1];
    tiles[j - 1] = tmp;
  }
  return tiles.slice(0, mineCount);
}

/** mines_multiplier + cashout_mines: floor(stake x prod (25 - i) / (25 - m - i) x (1 - edge)). */
export function minesPayout(stakeCents: number, mineCount: number, revealed: number, houseEdgeBps: number): { payout: number; multiplier: number } {
  const nums: number[] = [stakeCents, 10000 - houseEdgeBps];
  const dens: number[] = [10000];
  let multiplier = (10000 - houseEdgeBps) / 10000;
  for (let i = 0; i < revealed; i++) {
    nums.push(MINES_TILES - i);
    dens.push(MINES_TILES - mineCount - i);
    multiplier *= (MINES_TILES - i) / (MINES_TILES - mineCount - i);
  }
  return { payout: mulDivFloor(nums, dens), multiplier: round4(multiplier) };
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}
