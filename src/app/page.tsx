import ClosingCta from "@/components/landing/ClosingCta";
import { getActiveMachines } from "@/components/landing/data";
import EarnMore from "@/components/landing/EarnMore";
import Faq from "@/components/landing/Faq";
import Footer from "@/components/landing/Footer";
import Header from "@/components/landing/Header";
import Hero from "@/components/landing/Hero";
import Machines from "@/components/landing/Machines";
import MoneyFlow from "@/components/landing/MoneyFlow";
import RenewableEnergy from "@/components/landing/RenewableEnergy";
import TrustStrip from "@/components/landing/TrustStrip";

export const revalidate = 300;

export default async function HomePage() {
  const machines = await getActiveMachines();

  return (
    <div className="theme-light min-h-screen overflow-x-clip">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-metal-900 focus:shadow-lg focus:ring-2 focus:ring-emerald-600"
      >
        Skip to content
      </a>
      <Header />
      <main id="main">
        <Hero />
        <TrustStrip />
        <MoneyFlow />
        <Machines machines={machines} />
        <RenewableEnergy example={machines[0]} />
        <EarnMore />
        <Faq />
        <ClosingCta />
      </main>
      <Footer />
    </div>
  );
}
