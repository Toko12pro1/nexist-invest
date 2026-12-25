/**
 * Sector headlines from Google News RSS search, parsed with a small, defensive
 * XML reader (no dependency). Everything returned is plain text: titles, source
 * names and dates are entity-decoded and stripped of tags, and links are kept
 * only when they are absolute http(s) URLs. React escapes the text on render,
 * so nothing from the feed is ever injected as HTML.
 *
 * Every fetch has an 8 s timeout and fails soft: a sector that cannot be read
 * comes back as `null` and the page shows "temporarily unavailable" for it.
 */

import { NEWS_SECTORS, type NewsSector } from "./constants";

export const NEWS_REVALIDATE_SECONDS = 1800;

export type { NewsSector };
export type NewsLang = "fr" | "en";

export type NewsItem = {
  title: string;
  link: string;
  source: string;
  /** ISO 8601, or null when the feed date is missing or unreadable. */
  publishedAt: string | null;
};

/** `items` is null when the feed could not be fetched or held no usable headline. */
export type SectorNews = { sector: NewsSector; items: NewsItem[] | null };

export type NewsByLang = Record<NewsLang, SectorNews[]>;

const HEADLINES_PER_SECTOR = 6;
const MAX_FEED_BYTES = 2_000_000;
const MAX_ITEMS_SCANNED = 60;

// `when:30d` keeps results recent; Google ranks by relevance, so we re-sort by date.
const QUERIES: Record<NewsSector, Record<NewsLang, string>> = {
  solar: {
    fr: "énergie solaire OR renouvelable Afrique when:30d",
    en: "solar OR renewable energy Africa when:30d",
  },
  bitcoin: { fr: "bitcoin Afrique when:30d", en: "bitcoin Africa when:30d" },
  agriculture: { fr: "agriculture Afrique when:30d", en: "agriculture Africa when:30d" },
  realEstate: { fr: "immobilier Afrique when:30d", en: "real estate Africa when:30d" },
};

// Editions Google News serves directly: gl=CM/ceid=CM:fr redirects to the France
// edition, so French uses Senegal (a franc-CFA country) and English uses Nigeria.
const EDITIONS: Record<NewsLang, string> = {
  fr: "hl=fr&gl=SN&ceid=SN:fr",
  en: "hl=en-NG&gl=NG&ceid=NG:en",
};

export function newsFeedUrl(sector: NewsSector, lang: NewsLang): string {
  return `https://news.google.com/rss/search?q=${encodeURIComponent(QUERIES[sector][lang])}&${EDITIONS[lang]}`;
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

/** Decodes XML/HTML entities in a single pass, so "&amp;lt;" becomes "&lt;", never "<". */
export function decodeEntities(input: string): string {
  return input.replace(/&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|[a-z]{2,8});/gi, (match: string, body: string) => {
    if (body[0] === "#") {
      const code = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      const valid = Number.isFinite(code) && code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff);
      return valid ? String.fromCodePoint(code) : "";
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? match;
  });
}

/** Plain text of an element's content: CDATA unwrapped or entities decoded, tags removed, whitespace collapsed. */
function toPlainText(raw: string): string {
  const cdata = raw.match(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/);
  const text = cdata ? cdata[1] : decodeEntities(raw);
  return text
    .replace(/<[^>]*>/g, " ")
    .replace(/[\u0000-\u001f\u007f​]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function firstTag(block: string, tag: string): string | null {
  const match = block.match(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, "i"));
  return match ? match[1] : null;
}

function safeLink(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const url = new URL(toPlainText(raw));
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function clamp(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/** Parses an RSS 2.0 document into at most `limit` headlines, newest first. Never throws. */
export function parseRss(xml: string, limit = HEADLINES_PER_SECTOR): NewsItem[] {
  const doc = xml.slice(0, MAX_FEED_BYTES);
  const blocks = doc.match(/<item\b[^>]*>[\s\S]*?<\/item>/gi) ?? [];
  const seen = new Set<string>();
  const items: NewsItem[] = [];

  for (const block of blocks.slice(0, MAX_ITEMS_SCANNED)) {
    const link = safeLink(firstTag(block, "link"));
    let title = toPlainText(firstTag(block, "title") ?? "");
    if (!link || !title) continue;

    let source = toPlainText(firstTag(block, "source") ?? "");
    // Google appends " - Source" to every title; keep the source in its own field.
    if (source && title.endsWith(` - ${source}`)) {
      title = title.slice(0, -(source.length + 3)).trim();
    } else if (!source) {
      const cut = title.lastIndexOf(" - ");
      if (cut > 0) {
        source = title.slice(cut + 3).trim();
        title = title.slice(0, cut).trim();
      }
    }
    if (!title) continue;

    const key = title.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const time = Date.parse(toPlainText(firstTag(block, "pubDate") ?? ""));
    items.push({
      title: clamp(title, 240),
      link,
      source: clamp(source, 80),
      publishedAt: Number.isFinite(time) ? new Date(time).toISOString() : null,
    });
  }

  items.sort((a: NewsItem, b: NewsItem) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""));
  return items.slice(0, limit);
}

async function fetchSector(sector: NewsSector, lang: NewsLang): Promise<SectorNews> {
  try {
    const res = await fetch(newsFeedUrl(sector, lang), {
      headers: { Accept: "application/rss+xml, application/xml;q=0.9, */*;q=0.5" },
      signal: AbortSignal.timeout(8000),
      next: { revalidate: NEWS_REVALIDATE_SECONDS },
    });
    if (!res.ok) return { sector, items: null };
    const items = parseRss(await res.text());
    return { sector, items: items.length > 0 ? items : null };
  } catch {
    return { sector, items: null };
  }
}

/** French and English headlines for every sector. Never throws. */
export async function getSectorNews(): Promise<NewsByLang> {
  const [fr, en] = await Promise.all(
    (["fr", "en"] as NewsLang[]).map((lang: NewsLang) =>
      Promise.all(NEWS_SECTORS.map((sector: NewsSector) => fetchSector(sector, lang)))
    )
  );
  return { fr, en };
}
