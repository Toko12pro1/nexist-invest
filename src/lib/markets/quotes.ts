/**
 * Market figures for /markets, read from free public sources with no API key:
 *  - Bitcoin: CoinGecko simple-price API (EUR), converted at the fixed CFA peg.
 *  - BRVM (Abidjan): the exchange's own public index page, brvm.org/fr/indices.
 *  - BVMAC (Douala): the JSON feed behind the exchange's home page (bosxch.bvm-ac.org/ws_api/).
 *    It publishes market capitalisation and share closes, but no composite index.
 *
 * Nothing is ever hardcoded or estimated: every number comes from the source and
 * is sanity-checked. Each fetch has an 8 s timeout and fails soft to `null`, so a
 * source that is down or changes its layout shows "temporarily unavailable".
 */

import { FCFA_PER_EUR, SOURCE_URLS } from "./constants";
import { decodeEntities } from "./news";

export const QUOTES_REVALIDATE_SECONDS = 1800;

const COINGECKO_URL =
  "https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=eur&include_24hr_change=true&include_last_updated_at=true";
const BVMAC_API_URL = "https://bosxch.bvm-ac.org/ws_api/";

export type BitcoinQuote = {
  priceFcfa: number;
  priceEur: number;
  /** Percent change over the last 24 h, or null when the source omits it. */
  change24hPct: number | null;
  /** ISO time the price was last updated at the source. */
  asOf: string | null;
};

export type IndexKey = "composite" | "brvm30" | "prestige";

export type IndexQuote = {
  key: IndexKey;
  close: number;
  previousClose: number;
  changePct: number;
};

export type BrvmSnapshot = {
  indices: IndexQuote[];
  /** ISO date of the last update the exchange shows (Abidjan time is UTC). */
  updatedAt: string | null;
};

export type ShareQuote = { name: string; close: number; changePct: number | null };

export type BvmacSnapshot = {
  marketCapFcfa: number | null;
  /** ISO date (UTC midnight) of the trading session. */
  sessionDate: string | null;
  shares: ShareQuote[];
  bulletinUrl: string | null;
};

function isPositive(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function plain(html: string): string {
  return decodeEntities(html.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

/** "1 749 494,29" / "-0,69" → number (French separators, any kind of space). */
function parseFrenchNumber(text: string): number | null {
  const cleaned = text.replace(/[\s  ]/g, "").replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

const FRENCH_MONTHS = [
  "janvier", "fevrier", "mars", "avril", "mai", "juin",
  "juillet", "aout", "septembre", "octobre", "novembre", "decembre",
];

/** Finds "24 décembre, 2026 - 22:45" (time optional) in French text; returns an ISO string in UTC. */
function parseFrenchDate(text: string): string | null {
  const normalized = text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const match = normalized.match(/(\d{1,2})\s+([a-z]+),?\s+(\d{4})(?:\s*-\s*(\d{1,2}):(\d{2}))?/);
  if (!match) return null;
  const month = FRENCH_MONTHS.indexOf(match[2]);
  const day = Number(match[1]);
  const year = Number(match[3]);
  if (month < 0 || day < 1 || day > 31 || year < 2000 || year > 2100) return null;
  const hours = match[4] ? Number(match[4]) : 0;
  const minutes = match[5] ? Number(match[5]) : 0;
  if (hours > 23 || minutes > 59) return null;
  return new Date(Date.UTC(year, month, day, hours, minutes)).toISOString();
}

async function fetchText(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; NexisInvestMarkets/1.0)" },
      signal: AbortSignal.timeout(8000),
      next: { revalidate: QUOTES_REVALIDATE_SECONDS },
    });
    if (!res.ok) return null;
    return (await res.text()).slice(0, 3_000_000);
  } catch {
    return null;
  }
}

/** Bitcoin in FCFA. Never throws. */
export async function getBitcoinQuote(): Promise<BitcoinQuote | null> {
  const body = await fetchText(COINGECKO_URL);
  if (!body) return null;
  try {
    const data = JSON.parse(body) as { bitcoin?: { eur?: unknown; eur_24h_change?: unknown; last_updated_at?: unknown } };
    const btc = data.bitcoin;
    if (!btc || !isPositive(btc.eur)) return null;
    const change = typeof btc.eur_24h_change === "number" && Number.isFinite(btc.eur_24h_change) ? btc.eur_24h_change : null;
    const updated = isPositive(btc.last_updated_at) ? new Date(btc.last_updated_at * 1000).toISOString() : null;
    return {
      priceEur: btc.eur,
      priceFcfa: Math.round(btc.eur * FCFA_PER_EUR),
      change24hPct: change,
      asOf: updated,
    };
  } catch {
    return null;
  }
}

const INDEX_ROWS: Record<string, IndexKey> = {
  BRVMCOMPOSITE: "composite",
  BRVM30: "brvm30",
  BRVMPRESTIGE: "prestige",
};

/** BRVM Composite, BRVM-30 and BRVM Prestige closes. Never throws. */
export async function getBrvmSnapshot(): Promise<BrvmSnapshot | null> {
  const html = await fetchText(SOURCE_URLS.brvm);
  if (!html) return null;

  const found = new Map<IndexKey, IndexQuote>();
  for (const row of html.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi) ?? []) {
    const cells = (row.match(/<td\b[^>]*>[\s\S]*?<\/td>/gi) ?? []).map((cell: string) => plain(cell));
    // Index table rows: name, previous close, close, change %, change since 31 Dec.
    if (cells.length < 4) continue;
    const key = INDEX_ROWS[cells[0].toUpperCase().replace(/[\s\-–—]+/g, "")];
    if (!key || found.has(key)) continue;

    const previousClose = parseFrenchNumber(cells[1]);
    const close = parseFrenchNumber(cells[2]);
    const changePct = parseFrenchNumber(cells[3]);
    if (!isPositive(previousClose) || !isPositive(close) || changePct === null) continue;
    // Guard against a changed column layout: the stated change must match the two closes.
    const computed = (close / previousClose - 1) * 100;
    if (Math.abs(computed - changePct) > 0.1) continue;

    found.set(key, { key, close, previousClose, changePct });
  }

  const order: IndexKey[] = ["composite", "brvm30", "prestige"];
  const indices = order.map((key: IndexKey) => found.get(key)).filter((q): q is IndexQuote => Boolean(q));
  if (!found.has("composite")) return null;

  // "Dernière mise à jour : Jeudi, 24 décembre, 2026 - 22:45"
  const updatedMatch = html.match(/mise\s+(?:à|&agrave;|a)\s+jour\s*:\s*([^<]{0,80})/i);
  return { indices, updatedAt: updatedMatch ? parseFrenchDate(updatedMatch[1]) : null };
}

/** BVMAC market capitalisation, session date and share closes. Never throws. */
export async function getBvmacSnapshot(): Promise<BvmacSnapshot | null> {
  const body = await fetchText(BVMAC_API_URL);
  if (!body) return null;

  let data: Record<string, unknown>;
  try {
    data = JSON.parse(body) as Record<string, unknown>;
  } catch {
    return null;
  }
  const field = (name: string): string => (typeof data[name] === "string" ? (data[name] as string) : "");

  const capHtml = field("capitalisation");
  const capMatch = capHtml.match(/id=["']cap-action["'][^>]*>([^<]*)</i);
  const capValue = capMatch ? parseFrenchNumber(capMatch[1].replace(/FCFA/i, "")) : null;
  const marketCapFcfa = isPositive(capValue) ? capValue : null;

  const sessionDate = parseFrenchDate(plain(field("datecapitalisation"))) ?? parseFrenchDate(plain(capHtml));

  let bulletinUrl: string | null = null;
  const pdf = capHtml.match(/href=["'](https:\/\/[^"'\s]+\.pdf)["']/i);
  if (pdf) {
    try {
      const url = new URL(decodeEntities(pdf[1]));
      if (url.protocol === "https:" && (url.hostname === "bvm-ac.org" || url.hostname.endsWith(".bvm-ac.org"))) {
        bulletinUrl = url.toString();
      }
    } catch {
      bulletinUrl = null;
    }
  }

  // Ticker items read "ACTION SEMC : 53 000 FCFA (0 %)"; bonds are quoted in % and skipped.
  const shares: ShareQuote[] = [];
  for (const li of field("stykerbar").match(/<li\b[^>]*>[\s\S]*?<\/li>/gi) ?? []) {
    const match = plain(li).match(/^(.{1,60}?)\s*:\s*([\d\s  .,]+?)\s*FCFA\s*\(\s*([-+]?[\d.,]+)\s*%\s*\)/i);
    if (!match) continue;
    const close = parseFrenchNumber(match[2]);
    if (!isPositive(close)) continue;
    const name = match[1].replace(/^ACTIONS?\s+/i, "").trim();
    if (!name || shares.some((s: ShareQuote) => s.name === name)) continue;
    shares.push({ name, close, changePct: parseFrenchNumber(match[3].replace("+", "")) });
    if (shares.length >= 12) break;
  }

  if (marketCapFcfa === null && shares.length === 0) return null;
  return { marketCapFcfa, sessionDate, shares, bulletinUrl };
}
