/**
 * Demo mode must never be more generous than real play. These checks compare the
 * demo engine with the SQL that settles real rounds (0003, 0014):
 *
 *   1. exact: every possible draw is enumerated (dice, coin flip, roulette, wheel)
 *      or the exact probability is used (mines); the demo return to player (RTP)
 *      may never exceed the SQL formula's, and only loses the cent rounding;
 *   2. simulated: 200 000 rounds per game with the real CSPRNG (400 000 for the
 *      wheel, whose 10x segment makes it noisier) land within ±1 point of the
 *      theoretical RTP;
 *   3. the demo wallet: stake, payout, limits and the Mines round flow.
 *
 * No test framework is installed; Node's built-in runner is used. To run
 * (compiles to a temp folder outside the repo, nothing is written in it):
 *
 *   npx tsc --outDir "$TEMP/nexis-demo-tests" --module commonjs --target es2020 --moduleResolution node \
 *     --esModuleInterop --skipLibCheck --types node "src/app/(app)/casino/demo/engine.test.ts"
 *   node --test "$TEMP/nexis-demo-tests/demo/engine.test.js"
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEMO_DEFAULTS,
  DemoError,
  checkBet,
  cryptoUint32,
  demoConfig,
  drawCoinflip,
  drawDice,
  drawMinePositions,
  drawRoulette,
  drawWheel,
  minesPayout,
  rouletteSettle,
  type RouletteBet,
} from "./engine";
import { wheelSegments } from "../fairness";
import {
  DEMO_START_CENTS,
  activeDemoMines,
  cashoutDemoMines,
  loadDemo,
  playDemoRound,
  resetDemo,
  revealDemoMine,
  startDemoMines,
} from "./wallet";

/** RTP of the SQL formulas with the live configuration. */
const THEORETICAL = {
  dice: 1 - DEMO_DEFAULTS.dice.house_edge_bps / 10000, // (100 / chance) x (1 - edge) x chance / 100
  coinflip: 1 - DEMO_DEFAULTS.coinflip.house_edge_bps / 10000, // 2 x (1 - edge) x 1/2
  mines: 1 - DEMO_DEFAULTS.mines.house_edge_bps / 10000, // (1 / P) x (1 - edge) x P
  roulette: 36 / 37, // fixed 2x / 36x table on 37 pockets
  wheel: 1 - DEMO_DEFAULTS.wheel.house_edge_bps / 10000, // casino_wheel_segments weights
};

const fixed = (u: number) => () => u;
const pct = (v: number) => `${(v * 100).toFixed(3)} %`;

// ---------------------------------------------------------------- 1. exact

test("dice, every target and direction: exact RTP never above the SQL formula", () => {
  const cfg = DEMO_DEFAULTS.dice;
  const stake = cfg.max_bet_cents;
  for (let target = 2; target <= 98; target++) {
    for (const over of [true, false]) {
      let paid = 0;
      for (let u = 0; u < 100; u++) paid += drawDice(cfg, stake, target, over, fixed(u)).payout;
      const rtp = paid / (100 * stake);
      assert.ok(rtp <= THEORETICAL.dice + 1e-12, `target ${target} over=${over}: ${rtp}`);
      assert.ok(rtp >= THEORETICAL.dice - 1e-5, `target ${target} over=${over}: ${rtp}`);
    }
  }
});

test("dice: roll and win rule match play_dice", () => {
  const cfg = DEMO_DEFAULTS.dice;
  assert.equal(drawDice(cfg, 10000, 50, true, fixed(0)).data.roll, 1);
  assert.equal(drawDice(cfg, 10000, 50, true, fixed(99)).data.roll, 100);
  assert.equal(drawDice(cfg, 10000, 50, true, fixed(49)).data.won, false); // roll 50 is not over 50
  assert.equal(drawDice(cfg, 10000, 50, true, fixed(50)).data.won, true); // roll 51
  assert.equal(drawDice(cfg, 10000, 50, false, fixed(49)).data.won, false); // roll 50 is not under 50
  // 49 % chance at 2 % edge pays 2.0 x: floor(10000 x 100 / 49 x 0.98) = 20000
  assert.equal(drawDice(cfg, 10000, 51, true, fixed(99)).data.payout, 20000);
  assert.throws(() => drawDice(cfg, 10000, 1, true, fixed(0)), DemoError);
  assert.throws(() => drawDice(cfg, 10000, 99, true, fixed(0)), DemoError);
});

test("coin flip: exact RTP never above the SQL formula", () => {
  const cfg = DEMO_DEFAULTS.coinflip;
  const stake = 12345 * 100;
  for (const choice of ["heads", "tails"] as const) {
    const paid = drawCoinflip(cfg, stake, choice, fixed(0)).payout + drawCoinflip(cfg, stake, choice, fixed(1)).payout;
    const rtp = paid / (2 * stake);
    assert.ok(rtp <= THEORETICAL.coinflip + 1e-12 && rtp >= THEORETICAL.coinflip - 1e-6, `${choice}: ${rtp}`);
  }
  assert.equal(drawCoinflip(cfg, 100, "heads", fixed(4)).data.side, "heads");
  assert.equal(drawCoinflip(cfg, 100, "heads", fixed(7)).data.side, "tails");
});

test("roulette, every bet: exact RTP is 36/37 like play_roulette", () => {
  const stake = 10000;
  const bets: [RouletteBet, number][] = [
    ["red", 0], ["black", 0], ["green", 0], ["odd", 0], ["even", 0], ["1-18", 0], ["19-36", 0],
    ...Array.from({ length: 37 }, (_: unknown, n: number): [RouletteBet, number] => ["number", n]),
  ];
  for (const [type, value] of bets) {
    let paid = 0;
    for (let u = 0; u < 37; u++) paid += drawRoulette(stake, type, value, fixed(u)).payout;
    const rtp = paid / (37 * stake);
    assert.ok(Math.abs(rtp - THEORETICAL.roulette) < 1e-12, `${type} ${value}: ${rtp}`);
  }
  // 0 loses every even-money bet.
  for (const type of ["red", "black", "odd", "even", "1-18", "19-36"] as RouletteBet[]) {
    assert.equal(rouletteSettle(type, 0, 0).won, false);
  }
  assert.throws(() => drawRoulette(stake, "number", 37, fixed(0)), DemoError);
});

test("wheel: segments are casino_wheel_segments, exact RTP is 1 - edge, cap applies", () => {
  for (let edge = 0; edge <= 1000; edge += 50) {
    const segments = wheelSegments(edge);
    assert.equal(segments.reduce((s: number, g: { weight: number }) => s + g.weight, 0), 10000);
    const rtp = segments.reduce((s: number, g: { weight: number; multiplier_bps: number }) => s + g.weight * g.multiplier_bps, 0) / 1e8;
    assert.ok(Math.abs(rtp - (1 - edge / 10000)) < 1e-12, `edge ${edge}: ${rtp}`);
  }
  const cfg = DEMO_DEFAULTS.wheel;
  const stake = cfg.max_bet_cents;
  let paid = 0;
  for (let u = 0; u < 10000; u++) paid += drawWheel(cfg, stake, fixed(u)).payout;
  const rtp = paid / (10000 * stake);
  assert.ok(rtp <= THEORETICAL.wheel + 1e-12 && rtp >= THEORETICAL.wheel - 1e-9, `wheel: ${rtp}`);
  // 10x on the max stake equals the 500 000 FCFA cap: paid in full, not "capped".
  const top = drawWheel(cfg, stake, fixed(9999)).data;
  assert.equal(top.multiplier_bps, 100000);
  assert.equal(top.payout, 50_000_000);
  assert.equal(top.capped, false);
  const small = drawWheel({ ...cfg, max_win_cents: 500_000 }, stake, fixed(9999)).data;
  assert.equal(small.payout, 500_000);
  assert.equal(small.capped, true);
  assert.throws(() => drawWheel({ ...cfg, house_edge_bps: 1500 }, stake, fixed(0)), DemoError);
});

test("mines, every mine count and cash-out point: exact RTP never above mines_multiplier", () => {
  const edge = DEMO_DEFAULTS.mines.house_edge_bps;
  const stake = DEMO_DEFAULTS.mines.max_bet_cents;
  for (let mines = 1; mines <= 24; mines++) {
    let survive = 1;
    for (let k = 1; k <= 25 - mines; k++) {
      survive *= (25 - mines - (k - 1)) / (25 - (k - 1));
      const rtp = (survive * minesPayout(stake, mines, k, edge).payout) / stake;
      assert.ok(rtp <= THEORETICAL.mines + 1e-9, `${mines} mines, ${k} gems: ${rtp}`);
      assert.ok(rtp >= THEORETICAL.mines - 1e-4, `${mines} mines, ${k} gems: ${rtp}`);
    }
  }
  // 3 mines, 1 gem: 25 / 22 x 0.98 = 1.1136x
  assert.equal(minesPayout(10000, 3, 1, edge).payout, 11136);
});

test("mines board: Fisher-Yates of start_mines gives distinct tiles", () => {
  for (let mines = 1; mines <= 24; mines++) {
    const board = drawMinePositions(mines);
    assert.equal(board.length, mines);
    assert.equal(new Set(board).size, mines);
    assert.ok(board.every((tile: number) => tile >= 0 && tile <= 24));
  }
  // Same swaps as the SQL with every n = 0: tiles keep their order.
  assert.deepEqual(drawMinePositions(3, fixed(0)), [0, 1, 2]);
  assert.throws(() => drawMinePositions(25), DemoError);
});

// ---------------------------------------------------------------- 2. simulated

function simulate(rounds: number, play: (i: number) => { stake: number; payout: number }): number {
  let staked = 0;
  let paid = 0;
  for (let i = 0; i < rounds; i++) {
    const r = play(i);
    staked += r.stake;
    paid += r.payout;
  }
  return paid / staked;
}

function within(game: keyof typeof THEORETICAL, rtp: number) {
  const target = THEORETICAL[game];
  console.log(`  ${game.padEnd(9)} demo RTP ${pct(rtp)}  theoretical ${pct(target)}  diff ${((rtp - target) * 100).toFixed(3)} pt`);
  assert.ok(Math.abs(rtp - target) <= 0.01, `${game}: demo ${pct(rtp)} vs theoretical ${pct(target)}`);
}

const N = 200_000;

test("simulated RTP of 200 000 demo rounds per game is within ±1 point of the real one", () => {
  const stake = 100_000; // 1 000 FCFA

  within("dice", simulate(N, () => ({ stake, payout: drawDice(DEMO_DEFAULTS.dice, stake, 50, true).payout })));

  within("coinflip", simulate(N, (i: number) => ({
    stake,
    payout: drawCoinflip(DEMO_DEFAULTS.coinflip, stake, i % 2 ? "tails" : "heads").payout,
  })));

  // Mixed 1/3/5 mines, cashing out after 1 to 3 gems, picking tiles at random.
  within("mines", simulate(N, (i: number) => {
    const mines = [1, 3, 5][i % 3];
    const gems = 1 + (Math.floor(i / 3) % 3);
    const board = new Set(drawMinePositions(mines));
    const open = new Set<number>();
    while (open.size < gems) {
      const tile = cryptoUint32() % 25;
      if (open.has(tile)) continue;
      if (board.has(tile)) return { stake, payout: 0 };
      open.add(tile);
    }
    return { stake, payout: minesPayout(stake, mines, gems, DEMO_DEFAULTS.mines.house_edge_bps).payout };
  }));

  const evenBets: RouletteBet[] = ["red", "black", "odd", "even", "1-18", "19-36"];
  within("roulette", simulate(N, (i: number) => ({ stake, payout: drawRoulette(stake, evenBets[i % evenBets.length], 0).payout })));

  within("wheel", simulate(2 * N, () => ({ stake, payout: drawWheel(DEMO_DEFAULTS.wheel, stake).payout })));
});

// ---------------------------------------------------------------- 3. demo wallet

test("demo wallet: starts at 100 000 FCFA, settles stake and payout, refuses what the server refuses", () => {
  const user = "test-user-wallet";
  assert.equal(resetDemo(user).balance, DEMO_START_CENTS);
  const cfg = DEMO_DEFAULTS.coinflip;

  const before = loadDemo(user).balance;
  const data = playDemoRound(user, "coinflip", cfg, 100_000, () => drawCoinflip(cfg, 100_000, "heads", fixed(0)));
  assert.equal(data.won, true);
  assert.equal(loadDemo(user).balance, before - 100_000 + 196_000);
  assert.equal(loadDemo(user).history.coinflip?.length, 1);

  assert.throws(() => checkBet(cfg, cfg.min_bet_cents - 100), /Below minimum bet/);
  assert.throws(() => checkBet(cfg, cfg.max_bet_cents + 100), /Above maximum bet/);
  resetDemo(user);
  const rich = { ...cfg, max_bet_cents: 100_000_000 };
  assert.throws(
    () => playDemoRound(user, "coinflip", rich, DEMO_START_CENTS + 100, () => drawCoinflip(rich, DEMO_START_CENTS + 100, "heads")),
    /Insufficient balance/
  );
  assert.equal(loadDemo(user).balance, DEMO_START_CENTS);
});

test("demo wallet: a Mines round debits at start, pays at cash-out, ends on a mine", () => {
  const user = "test-user-mines";
  resetDemo(user);
  const cfg = DEMO_DEFAULTS.mines;

  const { round_id } = startDemoMines(user, cfg, 100_000, 3, fixed(0)); // mines on tiles 0, 1, 2
  assert.equal(loadDemo(user).balance, DEMO_START_CENTS - 100_000);
  assert.throws(() => startDemoMines(user, cfg, 100_000, 3), /Finish your current Mines game/);
  assert.throws(() => cashoutDemoMines(user, round_id), /Reveal at least one tile/);
  assert.deepEqual(revealDemoMine(user, round_id, 10), { is_mine: false });
  assert.throws(() => revealDemoMine(user, round_id, 10), /Tile already revealed/);
  assert.deepEqual(activeDemoMines(user)?.revealed, [10]);
  const cash = cashoutDemoMines(user, round_id);
  assert.equal(cash.payout, minesPayout(100_000, 3, 1, cfg.house_edge_bps).payout);
  assert.equal(cash.new_balance, DEMO_START_CENTS - 100_000 + cash.payout);
  assert.deepEqual(cash.mine_positions, [0, 1, 2]);
  assert.throws(() => cashoutDemoMines(user, round_id), /Game already ended/);
  assert.equal(activeDemoMines(user), null);

  const second = startDemoMines(user, cfg, 100_000, 3, fixed(0));
  const hit = revealDemoMine(user, second.round_id, 1);
  assert.equal(hit.is_mine, true);
  assert.deepEqual(hit.mine_positions, [0, 1, 2]);
  assert.equal(loadDemo(user).balance, cash.new_balance - 100_000);
  assert.equal(loadDemo(user).history.mines?.length, 2);
});

test("config: a readable casino_games row wins over the defaults", () => {
  assert.deepEqual(demoConfig("roulette", null), DEMO_DEFAULTS.roulette);
  const cfg = demoConfig("dice", { house_edge_bps: 300, min_bet_cents: 20_000, max_bet_cents: 500_000 });
  assert.equal(cfg.house_edge_bps, 300);
  assert.equal(cfg.min_bet_cents, 20_000);
  assert.equal(cfg.max_win_cents, null);
});
