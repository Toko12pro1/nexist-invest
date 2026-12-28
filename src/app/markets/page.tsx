import type { Metadata } from "next";
import SkipLink from "@/components/SkipLink";
import { getSupportContact } from "@/components/landing/data";
import Footer from "@/components/landing/Footer";
import Header from "@/components/landing/Header";
import MarketsHero from "@/components/markets/MarketsHero";
import QuoteBoard from "@/components/markets/QuoteBoard";
import ReadingGuide from "@/components/markets/ReadingGuide";
import SectorNews from "@/components/markets/SectorNews";
import { getSectorNews } from "@/lib/markets/news";
import { getBitcoinQuote, getBrvmSnapshot, getBvmacSnapshot } from "@/lib/markets/quotes";
import { PUBLIC_VIEWPORT } from "@/lib/theme-color";

export const viewport = PUBLIC_VIEWPORT;

/* Plain ISR (works with `next start` on any host): the page and every source fetch
   refresh at most every 30 minutes. Each source fails soft on its own. */
export const revalidate = 1800;

export const metadata: Metadata = {
  title: "Marchés africains",
  description:
    "Bitcoin en francs CFA, clôtures de la BRVM et de la BVMAC, actualités du solaire, du bitcoin, de l'agriculture et de l'immobilier en Afrique, et un guide pour lire le marché.",
};

export default async function MarketsPage() {
  const [bitcoin, brvm, bvmac, news, supportContact] = await Promise.all([
    getBitcoinQuote(),
    getBrvmSnapshot(),
    getBvmacSnapshot(),
    getSectorNews(),
    getSupportContact(),
  ]);

  return (
    <div className="theme-light theme-public min-h-screen overflow-x-clip">
      <SkipLink />
      <Header />
      <main id="main">
        <MarketsHero />
        <QuoteBoard bitcoin={bitcoin} brvm={brvm} bvmac={bvmac} />
        <SectorNews news={news} />
        <ReadingGuide />
      </main>
      <Footer supportContact={supportContact} />
    </div>
  );
}
