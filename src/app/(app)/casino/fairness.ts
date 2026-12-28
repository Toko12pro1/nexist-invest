/**
 * Provably fair, client side: the same recipe as the database
 * (supabase/migrations/0014_casino_seed_commitment.sql), so a player's browser
 * can check a revealed server seed against its commitment and recompute rounds.
 *
 *   n(message) = first 32 bits of HMAC-SHA256(key = server seed, message), big-endian
 *   dice       n("client:nonce") % 100 + 1
 *   coin flip  heads when n("client:nonce") is even
 *   roulette   n("client:nonce") % 37
 *   mines      Fisher-Yates over tiles 0..24 with n("client:nonce:i"), i = 1..mines
 *   wheel      roll = n("client:nonce") % 10000, walked through the segment weights
 */

export type CasinoGame = "dice" | "coinflip" | "mines" | "roulette" | "wheel";

export type WheelSegment = { segment: number; multiplier_bps: number; weight: number };

export type FairRound = {
  nonce: number;
  client_seed: string;
  server_seed: string | null;
  server_seed_hash: string;
  result: Record<string, unknown> | null;
};

const encoder = new TextEncoder();

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (b: number) => b.toString(16).padStart(2, "0")).join("");
}

export async function sha256Hex(text: string): Promise<string> {
  return toHex(await crypto.subtle.digest("SHA-256", encoder.encode(text)));
}

async function hmacKey(serverSeed: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", encoder.encode(serverSeed), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
}

async function fairN(key: CryptoKey, message: string): Promise<number> {
  const mac = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return new DataView(mac).getUint32(0, false);
}

/** Same weights as public.casino_wheel_segments(edge): RTP is exactly 1 - edge. */
export function wheelSegments(houseEdgeBps: number): WheelSegment[] {
  const e = Math.min(1000, Math.max(0, Math.round(houseEdgeBps)));
  return [
    { segment: 0, multiplier_bps: 0, weight: 4000 + 2 * e },
    { segment: 1, multiplier_bps: 5000, weight: 2000 - 2 * e },
    { segment: 2, multiplier_bps: 12000, weight: 1000 },
    { segment: 3, multiplier_bps: 15000, weight: 1000 },
    { segment: 4, multiplier_bps: 20000, weight: 1000 },
    { segment: 5, multiplier_bps: 30000, weight: 600 },
    { segment: 6, multiplier_bps: 50000, weight: 300 },
    { segment: 7, multiplier_bps: 100000, weight: 100 },
  ];
}

export function wheelSegmentOf(roll: number, segments: WheelSegment[]): number {
  let upto = 0;
  for (const s of [...segments].sort((a: WheelSegment, b: WheelSegment) => a.segment - b.segment)) {
    upto += s.weight;
    if (roll < upto) return s.segment;
  }
  return -1;
}

/**
 * Recomputes one revealed round. true = matches what was recorded, false = does
 * not, null = nothing to compare (no seed yet, or a round type it cannot check).
 */
export async function verifyRound(round: FairRound): Promise<boolean | null> {
  const r = round.result ?? {};
  if (!round.server_seed) return null;
  const key = await hmacKey(round.server_seed);
  const base = `${round.client_seed}:${round.nonce}`;
  switch (r.game_type) {
    case "dice":
      return Number(r.roll) === ((await fairN(key, base)) % 100) + 1;
    case "coinflip":
      return r.side === ((await fairN(key, base)) % 2 === 0 ? "heads" : "tails");
    case "roulette":
      return Number(r.number) === (await fairN(key, base)) % 37;
    case "wheel": {
      const roll = (await fairN(key, base)) % 10000;
      return Number(r.roll) === roll
        && Number(r.segment) === wheelSegmentOf(roll, wheelSegments(Number(r.house_edge_bps)));
    }
    case "mines": {
      const count = Number(r.mine_count);
      const tiles = Array.from({ length: 25 }, (_: unknown, i: number) => i);
      for (let i = 1; i <= count; i++) {
        const j = i + ((await fairN(key, `${base}:${i}`)) % (26 - i));
        [tiles[i - 1], tiles[j - 1]] = [tiles[j - 1], tiles[i - 1]];
      }
      const recorded = Array.isArray(r.mine_positions) ? (r.mine_positions as unknown[]).map(Number) : [];
      return recorded.length === count && recorded.every((v: number, i: number) => v === tiles[i]);
    }
    default:
      return null;
  }
}
